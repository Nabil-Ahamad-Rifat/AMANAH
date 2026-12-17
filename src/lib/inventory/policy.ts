export type InventoryBalanceState = {
  onHand: number;
  reserved: number;
  damaged: number;
};

export type InventoryBalanceDelta = InventoryBalanceState;

export type ReservationState =
  | "pending"
  | "committed"
  | "released"
  | "expired";

export class InventoryInvariantError extends Error {
  constructor(message = "Inventory balance invariant failed") {
    super(message);
    this.name = "InventoryInvariantError";
  }
}

export function getAvailableQuantity(balance: InventoryBalanceState): number {
  return balance.onHand - balance.reserved - balance.damaged;
}

export function applyBalanceDelta(
  balance: InventoryBalanceState,
  delta: InventoryBalanceDelta,
): InventoryBalanceState {
  const updated = {
    onHand: balance.onHand + delta.onHand,
    reserved: balance.reserved + delta.reserved,
    damaged: balance.damaged + delta.damaged,
  };
  if (
    Object.values(updated).some(
      (quantity) => !Number.isSafeInteger(quantity) || quantity < 0,
    ) ||
    updated.reserved + updated.damaged > updated.onHand
  ) {
    throw new InventoryInvariantError();
  }
  return updated;
}

export function canTransitionReservation(
  from: ReservationState,
  to: ReservationState,
): boolean {
  return (
    from === "pending" &&
    (to === "committed" || to === "released" || to === "expired")
  );
}
