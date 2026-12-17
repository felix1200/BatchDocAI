import { NextResponse } from "next/server";
import { verifyWebhook } from "@waffo/pancake-ts";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseUsdAmountToMinor } from "@/lib/waffo/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PancakeEvent = {
  eventType: string;
  eventId?: string;
  data?: Record<string, unknown>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validCurrency(value: unknown): value is string {
  return typeof value === "string" && value.toUpperCase() === "USD";
}

function providerOrderId(data: Record<string, unknown>): string | null {
  return typeof data.orderId === "string" && data.orderId.length > 0 ? data.orderId : null;
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  if (!signature || !rawBody) {
    return NextResponse.json({ error: "Missing webhook signature or body." }, { status: 400 });
  }

  let event: PancakeEvent;
  try {
    event = verifyWebhook(rawBody, signature) as unknown as PancakeEvent;
  } catch {
    return NextResponse.json({ error: "Invalid Waffo webhook signature or payload." }, { status: 401 });
  }

  if (event.eventType !== "order.completed" && event.eventType !== "refund.succeeded") {
    return NextResponse.json({ received: true, ignored: true });
  }

  const data = event.data;
  const externalOrderId = data?.orderMerchantExternalId;
  if (!data || typeof externalOrderId !== "string" || !UUID_PATTERN.test(externalOrderId)) {
    return NextResponse.json({ error: "Missing valid merchant order reference." }, { status: 400 });
  }

  const currency = data.currency;
  if (!validCurrency(currency)) {
    return NextResponse.json({ error: "Unsupported or missing payment currency." }, { status: 422 });
  }

  if (typeof event.eventId !== "string" || !event.eventId) {
    return NextResponse.json({ error: "Missing Waffo event identifier." }, { status: 400 });
  }
  const eventId = event.eventType + ":" + event.eventId;
  const orderId = providerOrderId(data);
  const admin = createAdminClient();

  if (event.eventType === "order.completed") {
    const chargedAmountMinor = parseUsdAmountToMinor(data.chargedAmount);
    const orderMetadata = data.orderMetadata && typeof data.orderMetadata === "object"
      ? data.orderMetadata as Record<string, unknown>
      : null;
    const productId = orderMetadata?.batchdocProductId;
    const productCode = orderMetadata?.batchdocProductCode;
    if (chargedAmountMinor === null || !orderId || typeof productId !== "string" || typeof productCode !== "string") {
      return NextResponse.json({ error: "Missing valid charged amount or provider order ID." }, { status: 422 });
    }

    const safePayload = {
      eventType: event.eventType,
      orderMerchantExternalId: externalOrderId,
      orderId,
      chargedAmount: data.chargedAmount,
      chargedAmountMinor,
      currency,
      productName: data.productName ?? null,
      productId,
      productCode,
    };

    try {
      const { data: fulfilled, error } = await admin.rpc("fulfill_pancake_order", {
        p_order_external_id: externalOrderId,
        p_provider_order_id: orderId,
        p_provider_event_id: eventId,
        p_charged_amount_minor: chargedAmountMinor,
        p_currency: currency,
        p_product_id: productId,
        p_product_code: productCode,
        p_payload: safePayload,
      });
      if (error) {
        const status = error.code === "22023" || error.code === "P0002" ? 422 : 500;
        return NextResponse.json({ error: "Payment notification could not be processed." }, { status });
      }
      return NextResponse.json({ received: true, credited: fulfilled === true });
    } catch {
      return NextResponse.json({ error: "Payment notification could not be processed." }, { status: 500 });
    }
  }

  const refundedAmountMinor = parseUsdAmountToMinor(data.refundedAmount);
  const originalChargedAmountMinor = parseUsdAmountToMinor(data.originalChargedAmount);
  if (refundedAmountMinor === null || originalChargedAmountMinor === null) {
    return NextResponse.json({ error: "Missing valid refund amount details." }, { status: 422 });
  }

  const safePayload = {
    eventType: event.eventType,
    orderMerchantExternalId: externalOrderId,
    refundTicketMerchantExternalId:
      typeof data.refundTicketMerchantExternalId === "string" ? data.refundTicketMerchantExternalId : null,
    orderId,
    refundedAmount: data.refundedAmount,
    refundedAmountMinor,
    originalChargedAmount: data.originalChargedAmount,
    originalChargedAmountMinor,
    currency,
  };

  try {
    const { data: refunded, error } = await admin.rpc("refund_pancake_order", {
      p_order_external_id: externalOrderId,
      p_provider_order_id: orderId,
      p_provider_event_id: eventId,
      p_refunded_amount_minor: refundedAmountMinor,
      p_original_charged_amount_minor: originalChargedAmountMinor,
      p_currency: currency,
      p_payload: safePayload,
    });
    if (error) {
      const status = error.code === "22023" || error.code === "P0002" ? 422 : 500;
      return NextResponse.json({ error: "Refund notification could not be processed." }, { status });
    }
    return NextResponse.json({ received: true, refundApplied: refunded === true });
  } catch {
    return NextResponse.json({ error: "Refund notification could not be processed." }, { status: 500 });
  }
}
