import { WaffoPancake } from "@waffo/pancake-ts";

export function getPancakeClient() {
  const merchantId = process.env.WAFFO_MERCHANT_ID;
  const privateKey = process.env.WAFFO_PRIVATE_KEY;
  if (!merchantId || !privateKey) {
    throw new Error("WAFFO_PANCAKE_NOT_CONFIGURED");
  }

  return new WaffoPancake({ merchantId, privateKey });
}
