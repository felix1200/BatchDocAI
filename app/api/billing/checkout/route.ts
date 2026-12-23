import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCreditPacks, isPancakeConfigured } from "@/lib/billing/catalog";
import { getPancakeClient } from "@/lib/waffo/pancake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (process.env.BATCHDOC_PAID_LAUNCH_ENABLED !== "true") {
    return NextResponse.json({ error: "Payments are disabled during the free beta." }, { status: 410 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  if (!isPancakeConfigured()) {
    return NextResponse.json({ error: "Credit checkout is not configured yet." }, { status: 503 });
  }

  let body: { packCode?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid checkout request." }, { status: 400 });
  }

  const pack = getCreditPacks().find(item => item.code === body.packCode);
  if (!pack) return NextResponse.json({ error: "This credit package is not available." }, { status: 404 });

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Billing database access is not configured." }, { status: 503 });
  }

  const { data: order, error: orderError } = await admin
    .from("payment_orders")
    .insert({
      user_id: user.id,
      provider: "waffo_pancake",
      product_code: pack.code,
      amount_minor: pack.amountMinor,
      currency: pack.currency,
      credits: pack.credits,
      provider_product_id: pack.productId,
      status: "pending",
    })
    .select("id")
    .single();

  if (orderError || !order) {
    return NextResponse.json({ error: "Could not create your payment order. Please try again." }, { status: 500 });
  }

  try {
    const pancake = getPancakeClient();
    const session = await pancake.checkout.authenticated.create({
      productId: pack.productId,
      currency: pack.currency,
      buyerIdentity: user.id,
      buyerEmail: user.email ?? undefined,
      orderMerchantExternalId: order.id,
      metadata: {
        batchdocProductId: pack.productId,
        batchdocProductCode: pack.code,
      },
      successUrl: new URL("/billing/success", process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).toString(),
    });

    const checkoutUrl = new URL(session.checkoutUrl);
    if (checkoutUrl.protocol !== "https:") throw new Error("INVALID_CHECKOUT_URL");

    const { error: updateError } = await admin
      .from("payment_orders")
      .update({ checkout_url: session.checkoutUrl, updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("user_id", user.id);

    if (updateError) throw new Error("PAYMENT_ORDER_UPDATE_FAILED");

    return NextResponse.json({ checkoutUrl: session.checkoutUrl });
  } catch {
    await admin.from("payment_orders")
      .update({ status: "failed", updated_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("user_id", user.id);
    return NextResponse.json({ error: "Could not start checkout. No payment has been taken. Please try again later." }, { status: 502 });
  }
}
