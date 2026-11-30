export async function validSignature(value: string, signature: unknown, secret: string) {
  if (typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(signature.match(/.{2}/g) ?? [], part => parseInt(part, 16));
  return crypto.subtle.verify("HMAC", key, bytes, encoder.encode(value));
}

export function isCapturedPayment(payment: unknown): payment is {
  id: string; order_id: string; amount: number; currency: "INR"; status: "captured";
} {
  if (typeof payment !== "object" || payment === null) return false;
  const value = payment as Record<string, unknown>;
  return typeof value.id === "string" && /^pay_[A-Za-z0-9]+$/.test(value.id)
    && typeof value.order_id === "string" && /^order_[A-Za-z0-9]+$/.test(value.order_id)
    && typeof value.amount === "number" && Number.isSafeInteger(value.amount) && value.amount > 0
    && value.status === "captured" && value.currency === "INR";
}
