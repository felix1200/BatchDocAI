import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { verifyWebhook } from "@waffo/pancake-ts";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PancakeEvent = {
  eventType: string;
  data?: Record<string, unknown>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  if (!signature || !rawBody) {
    return NextResponse.json({ error: "Missing webhook signature or body." }, { status: 400 });
  }

  let event: PancakeEvent;
  let payload: Record<string, unknown>;
  try {
    event = verifyWebhook(rawBody, signature) as unknown as PancakeEvent;
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid Waffo webhook signature or payload." }, { status: 401 });
  }

  if (event.eventType !== "order.completed") {
    return NextResponse.json({ received: true, ignored: true });
  }

  const data = event.data;
  const externalOrderId = data?.orderMerchantExternalId;
  if (typeof externalOrderId !== "string" || !UUID_PATTERN.test(externalOrderId)) {
    return NextResponse.json({ error: "Missing valid merchant order reference." }, { status: 400 });
  }

  const providerOrderId = typeof data?.orderId === "string" ? data.orderId : null;
  const eventId = createHash("sha256").update(rawBody).digest("hex");
  const safePayload = {
    eventType: event.eventType,
    orderMerchantExternalId: externalOrderId,
    orderId: providerOrderId,
    total: data?.total ?? null,
    currency: data?.currency ?? null,
    product: data?.product ?? null,
  };

  try {
    const admin = createAdminClient();
    const { data: fulfilled, error } = await admin.rpc("fulfill_pancake_order", {
      p_order_external_id: externalOrderId,
      p_provider_order_id: providerOrderId,
      p_provider_event_id: eventId,
      p_payload: safePayload,
    });

    if (error) {
      return NextResponse.json({ error: "Payment notification could not be processed." }, { status: 500 });
    }

    return NextResponse.json({ received: true, credited: fulfilled === true });
  } catch {
    return NextResponse.json({ error: "Payment notification could not be processed." }, { status: 500 });
  }
}
