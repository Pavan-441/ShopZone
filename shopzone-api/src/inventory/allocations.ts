/** Units of one product taken from one batch. */
export interface BatchAllocation {
  readonly batchId: bigint;
  readonly quantity: number;
  readonly unitCost: number;
}

/**
 * Takes `quantity` units off the front of `pool`, returning what was taken and what is left. Used to share a product's
 * FEFO allocation between several lines of the same bill, in line order.
 */
export function takeFrom(
  pool: readonly BatchAllocation[],
  quantity: number,
): { taken: BatchAllocation[]; rest: BatchAllocation[] } {
  let needed = quantity;
  const taken: BatchAllocation[] = [];
  const rest: BatchAllocation[] = [];
  for (const part of pool) {
    const take = Math.min(needed, part.quantity);
    if (take > 0) taken.push({ ...part, quantity: take });
    if (part.quantity > take)
      rest.push({ ...part, quantity: part.quantity - take });
    needed -= take;
  }
  return { taken, rest };
}

/** Units coming back: the last batch used is refilled first, so what stays sold is still first-expiry-first-out. */
export function takeBack(
  sold: readonly BatchAllocation[],
  quantity: number,
): { returned: BatchAllocation[]; kept: BatchAllocation[] } {
  const { taken, rest } = takeFrom([...sold].reverse(), quantity);
  return { returned: taken, kept: rest.reverse() };
}

/** Removes units already returned earlier, batch by batch. */
export function withoutReturned(
  sold: readonly BatchAllocation[],
  returnedByBatch: ReadonlyMap<bigint, number>,
): BatchAllocation[] {
  return sold
    .map((part) => ({
      ...part,
      quantity: part.quantity - (returnedByBatch.get(part.batchId) ?? 0),
    }))
    .filter((part) => part.quantity > 0);
}

export const allocationCost = (parts: readonly BatchAllocation[]): number =>
  parts.reduce((sum, part) => sum + part.quantity * part.unitCost, 0);
