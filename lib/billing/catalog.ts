export type CreditPack = {
  code: "starter" | "growth" | "scale";
  name: string;
  description: string;
  productId: string;
  amountMinor: number;
  credits: number;
  currency: "USD";
};

function positiveInteger(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function getCreditPacks(): CreditPack[] {
  const definitions = [
    {
      code: "starter" as const,
      name: "Starter",
      description: "For occasional document batches.",
      productId: process.env.WAFFO_PRODUCT_STARTER_ID,
      amountMinor: positiveInteger(process.env.WAFFO_PRODUCT_STARTER_PRICE_CENTS),
      credits: positiveInteger(process.env.WAFFO_PRODUCT_STARTER_CREDITS),
    },
    {
      code: "growth" as const,
      name: "Growth",
      description: "For recurring invoice and contract work.",
      productId: process.env.WAFFO_PRODUCT_GROWTH_ID,
      amountMinor: positiveInteger(process.env.WAFFO_PRODUCT_GROWTH_PRICE_CENTS),
      credits: positiveInteger(process.env.WAFFO_PRODUCT_GROWTH_CREDITS),
    },
    {
      code: "scale" as const,
      name: "Scale",
      description: "For larger document batches.",
      productId: process.env.WAFFO_PRODUCT_SCALE_ID,
      amountMinor: positiveInteger(process.env.WAFFO_PRODUCT_SCALE_PRICE_CENTS),
      credits: positiveInteger(process.env.WAFFO_PRODUCT_SCALE_CREDITS),
    },
  ];

  return definitions.flatMap(item => {
    if (
      typeof item.productId !== "string" ||
      !item.productId.startsWith("PROD_") ||
      item.amountMinor === null ||
      item.credits === null
    ) return [];

    return [{
      code: item.code,
      name: item.name,
      description: item.description,
      productId: item.productId,
      amountMinor: item.amountMinor,
      credits: item.credits,
      currency: "USD" as const,
    }];
  });
}

export function formatCreditPackPrice(amountMinor: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amountMinor / 100);
}

export function isPancakeConfigured(): boolean {
  return Boolean(
    process.env.WAFFO_MERCHANT_ID &&
    process.env.WAFFO_PRIVATE_KEY &&
    process.env.SUPABASE_SECRET_KEY,
  );
}
