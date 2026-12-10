import { NotFoundException } from '@nestjs/common';

/**
 * Checks that every id in `ids` is a record of the current store, for ids that arrive in a request body and are about
 * to be stored on another record (a customer on a POS bill, a product on a purchase order, ...).
 *
 * `countInStore` must be a count made with the scoped database client, which only counts the current store's rows, so
 * an id that belongs to another store counts as missing. Throws 404 naming `label` without saying whether the id exists
 * in another store.
 */
export async function assertRecordsInStore(
  label: string,
  ids: readonly (number | bigint)[],
  countInStore: (ids: bigint[]) => Promise<number>,
): Promise<void> {
  const unique = [...new Set(ids.map((id) => BigInt(id)))];
  if (unique.length === 0) return;
  const found = await countInStore(unique);
  if (found !== unique.length)
    throw new NotFoundException(`${label} not found`);
}
