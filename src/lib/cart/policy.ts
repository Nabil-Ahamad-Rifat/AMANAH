export type CartMoneyLine = {
  variantId: string;
  quantity: number;
  unitPrice: number;
};

export function calculateSubtotal(lines: CartMoneyLine[]): number {
  const subtotal = lines.reduce((total, line) => {
    const lineTotal = line.unitPrice * line.quantity;
    if (!Number.isSafeInteger(lineTotal))
      throw new Error("Cart total overflow");
    const next = total + lineTotal;
    if (!Number.isSafeInteger(next)) throw new Error("Cart total overflow");
    return next;
  }, 0);
  return subtotal;
}

export function calculateCouponDiscount(input: {
  subtotal: number;
  type: "fixed" | "percentage";
  amount: number;
  maximumDiscount?: number;
  eligibleSubtotal: number;
}): number {
  const gross =
    input.type === "fixed"
      ? input.amount
      : Math.floor((input.eligibleSubtotal * input.amount) / 10_000);
  const maximum = input.maximumDiscount ?? gross;
  return Math.max(
    0,
    Math.min(gross, maximum, input.eligibleSubtotal, input.subtotal),
  );
}
