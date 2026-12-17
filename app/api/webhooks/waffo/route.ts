import { createHash } from "node:crypto";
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

function auditPayload(event: PancakeEvent, eventId: string, data: Record<string, unknown>) {
  const orderMetadata = data.orderMetadata && typeof data.orderMetadata === "object"
    ? data.orderMetadata as Record<string, unknown>
    : null;
  return {
    eventType: event.eventType,
    eventId,
    orderMerchantExternalId: typeof data.orderMerchantExternalId === "string" ? data.orderMerchantExternalId : null,
    orderId: providerOrderId(data),
    currency: typeof data.currency === "string" ? data.currency : null,
    chargedAmount: typeof data.chargedAmount === "string" ? data.chargedAmount : null,
    refundedAmount: typeof data.refundedAmount === "string" ? data.refundedAmount : null,
    originalChargedAmount: typeof data.originalChargedAmount === "string" ? data.originalChargedAmount : null,
    productName: typeof data.productName === "string" ? data.productName : null,
    batchdocProductId: typeof orderMetadata?.batchdocProductId === "string" ? orderMetadata.batchdocProductId : null,
    batchdocProductCode: typeof orderMetadata?.batchdocProductCode === "string" ? orderMetadata.batchdocProductCode : null,
  };
}

async function recordReconciliationIssue(
  admin: ReturnType<typeof createAdminClient>,
  event: PancakeEvent,
  eventId: string,
  data: Record<string, unknown>,
  issueCode: string,
) {
  const externalOrderId = data.orderMerchantExternalId;
  const orderId = typeof externalOrderId === "string" && UUID_PATTERN.test(externalOrderId)
    ? externalOrderId
    : null;
  const { error } = await admin.from("payment_reconciliation_issues").upsert({
    provider: "waffo_pancake",
    provider_event_id: eventId,
    event_type: event.eventType,
    order_id: orderId,
    issue_code: issueCode.slice(0, 120),
    payload: auditPayload(event, eventId, data),
  }, { onConflict: "provider,provider_event_id" });
  return !error;
}

function manualReviewResponse() {
  return NextResponse.json({ received: true, manualReviewRequired: true });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  if (!signature || !rawBody) {
    return NextResponse.json({ error: "Missing webhook signature or body." }, { status: 400 });
  }

  let event: PancakeEvent;
  try {
    event = verifyWebhook(rawBody, signature, {
      // Waffo retries retain the original timestamp; eventType + eventId provides replay idempotency.
      toleranceMs: 7 * 24 * 60 * 60 * 1000,
    }) as unknown as PancakeEvent;
  } catch {
    return NextResponse.json({ error: "Invalid Waffo webhook signature or payload." }, { status: 401 });
  }

  if (event.eventType !== "order.completed" && event.eventType !== "refund.succeeded") {
    return NextResponse.json({ received: true, ignored: true });
  }

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Payment reconciliation storage is unavailable." }, { status: 503 });
  }

  const data = event.data || {};
  const eventId = typeof event.eventId === "string" && event.eventId
    ? event.eventType + ":" + event.eventId
    : "missing-event-id:" + createHash("sha256").update(rawBody).digest("hex");

  if (eventId.startsWith("missing-event-id:")) {
    const saved = await recordReconciliationIssue(admin, event, eventId, data, "MISSING_WAFFO_EVENT_ID");
    return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record payment reconciliation issue." }, { status: 500 });
  }

  const externalOrderId = data.orderMerchantExternalId;
  if (typeof externalOrderId !== "string" || !UUID_PATTERN.test(externalOrderId)) {
    const saved = await recordReconciliationIssue(admin, event, eventId, data, "MISSING_OR_INVALID_MERCHANT_ORDER_REFERENCE");
    return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record payment reconciliation issue." }, { status: 500 });
  }

  const currency = data.currency;
  if (!validCurrency(currency)) {
    const saved = await recordReconciliationIssue(admin, event, eventId, data, "MISSING_OR_UNSUPPORTED_CURRENCY");
    return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record payment reconciliation issue." }, { status: 500 });
  }

  const orderId = providerOrderId(data);
  if (event.eventType === "order.completed") {
    const chargedAmountMinor = parseUsdAmountToMinor(data.chargedAmount);
    const orderMetadata = data.orderMetadata && typeof data.orderMetadata === "object"
      ? data.orderMetadata as Record<string, unknown>
      : null;
    const productId = orderMetadata?.batchdocProductId;
    const productCode = orderMetadata?.batchdocProductCode;
    if (chargedAmountMinor === null || !orderId || typeof productId !== "string" || typeof productCode !== "string") {
      const issue = chargedAmountMinor === null ? "MISSING_OR_INVALID_CHARGED_AMOUNT"
        : !orderId ? "MISSING_PROVIDER_ORDER_ID" : "MISSING_BATCHDOC_PRODUCT_METADATA";
      const saved = await recordReconciliationIssue(admin, event, eventId, data, issue);
      return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record payment reconciliation issue." }, { status: 500 });
    }

    const safePayload = auditPayload(event, eventId, data);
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
      if (error.code === "22023" || error.code === "P0002") {
        const saved = await recordReconciliationIssue(admin, event, eventId, data, "PAYMENT_VALIDATION_" + (error.message || error.code));
        return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record payment reconciliation issue." }, { status: 500 });
      }
      return NextResponse.json({ error: "Payment notification could not be processed." }, { status: 500 });
    }
    return NextResponse.json({ received: true, credited: fulfilled === true });
  }

  const refundedAmountMinor = parseUsdAmountToMinor(data.refundedAmount);
  const originalChargedAmountMinor = parseUsdAmountToMinor(data.originalChargedAmount);
  if (refundedAmountMinor === null || originalChargedAmountMinor === null || !orderId) {
    const issue = !orderId ? "MISSING_PROVIDER_ORDER_ID"
      : refundedAmountMinor === null ? "MISSING_OR_INVALID_REFUNDED_AMOUNT" : "MISSING_OR_INVALID_ORIGINAL_CHARGED_AMOUNT";
    const saved = await recordReconciliationIssue(admin, event, eventId, data, issue);
    return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record refund reconciliation issue." }, { status: 500 });
  }

  const safePayload = auditPayload(event, eventId, data);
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
    if (error.code === "22023" || error.code === "P0002") {
      const saved = await recordReconciliationIssue(admin, event, eventId, data, "REFUND_VALIDATION_" + (error.message || error.code));
      return saved ? manualReviewResponse() : NextResponse.json({ error: "Could not record refund reconciliation issue." }, { status: 500 });
    }
    return NextResponse.json({ error: "Refund notification could not be processed." }, { status: 500 });
  }
  return NextResponse.json({ received: true, refundApplied: refunded === true });
}
