/** Rounds rupees to the paisa. The one rounding rule for every amount in the app. */
export const r2 = (n: number): number =>
  Math.round((n + Number.EPSILON) * 100) / 100;

/** The paisa-exact total of a list. */
export const sumBy = <T>(
  items: readonly T[],
  amount: (item: T) => number,
): number => r2(items.reduce((sum, item) => sum + amount(item), 0));
