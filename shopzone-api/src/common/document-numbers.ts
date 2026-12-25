import { Prisma } from '@prisma/client';
import type { StoreTransaction } from '../prisma/prisma.service';

/**
 * Hands out document numbers that can never repeat within a store.
 *
 * GST invoices and credit notes (POS bills, online invoices, credit notes) follow the GST invoice rules: one series per
 * kind of document, restarting every financial year (April to March), at most 16 characters, for example
 * `POS/26-27/00042`. POS and online sales are separate series, so the two never share a number. Return requests are
 * not GST documents and keep their `RMA-2026-00042` form.
 *
 * Each store has one counter row per series in `document_counters`. Taking a number increments that row inside the
 * caller's transaction, which locks it until the document is saved, so two documents created at the same moment wait
 * for each other instead of getting the same number. A new counter starts after the highest number the store already
 * has in that series, so numbering carries on from existing documents.
 */
export type DocumentKind = 'POS_BILL' | 'ONLINE_INVOICE' | 'CREDIT_NOTE' | 'RETURN';

/** Longest allowed bill prefix: prefix + `/26-27/` + 5 digits stays within GST's 16 characters. */
export const MAX_DOCUMENT_PREFIX = 4;

/** Where each kind's existing numbers live, for seeding a new counter. Fixed strings, never user input. */
const EXISTING_NUMBERS: Record<DocumentKind, { table: string; column: string }> = {
  POS_BILL: { table: 'pos_bills', column: 'bill_number' },
  ONLINE_INVOICE: { table: 'orders', column: 'order_number' },
  CREDIT_NOTE: { table: 'return_requests', column: 'credit_note_no' },
  RETURN: { table: 'return_requests', column: 'return_number' },
};

/** The Indian financial year a date falls in, as `26-27` for April 2026 to March 2027 (dates read in IST). */
export function financialYear(date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? year : year - 1;
  const two = (y: number) => String(y % 100).padStart(2, '0');
  return `${two(start)}-${two(start + 1)}`;
}

const IST_OFFSET_MS = 330 * 60_000;

/** The month a moment falls in, in India, as `2026-12`. */
export const istMonth = (date = new Date()): string =>
  new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 7);

/**
 * The start (included) and end (excluded) of a `YYYY-MM` month in Indian time, or `null` when it is not a month. GST
 * reports use this so a sale made at 2 am on 1 April counts in April, in the same financial year as its invoice number.
 */
export function istMonthRange(month: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const index = Number(match[2]) - 1;
  return {
    start: new Date(Date.UTC(year, index, 1) - IST_OFFSET_MS),
    end: new Date(Date.UTC(year, index + 1, 1) - IST_OFFSET_MS),
  };
}

/** `POS/26-27/00042`: a GST document number in its financial-year series. */
export const formatFyNumber = (prefix: string, fy: string, value: number): string =>
  `${prefix}/${fy}/${String(value).padStart(5, '0')}`;

/** `RMA-2026-00042`: an internal (non-GST) document number. */
export const formatDocumentNumber = (prefix: string, year: number, value: number): string =>
  `${prefix}-${year}-${String(value).padStart(5, '0')}`;

/**
 * Takes the next number of a GST series (`kind` in financial year `fy`) and returns it formatted.
 * Must run inside the transaction that saves the document.
 */
export async function nextFyDocumentNumber(
  tx: StoreTransaction,
  storeId: number,
  kind: Exclude<DocumentKind, 'RETURN'>,
  prefix: string,
  date = new Date(),
): Promise<string> {
  const fy = financialYear(date);
  const { table, column } = EXISTING_NUMBERS[kind];
  const value = await takeNumber(tx, storeId, `${kind}:${fy}`, async (store) => {
    const rows = await tx.$queryRaw<Array<{ highest: bigint | number | null }>>`
      SELECT MAX(CAST(SUBSTRING_INDEX(${Prisma.raw(column)}, '/', -1) AS UNSIGNED)) AS highest
      FROM ${Prisma.raw(table)}
      WHERE store_id = ${store} AND ${Prisma.raw(column)} LIKE ${`%/${fy}/%`}`;
    return Number(rows[0]?.highest ?? 0);
  });
  return formatFyNumber(prefix, fy, value);
}

/** Takes the store's next return-request number (`RMA-2026-00042` form). Must run inside the saving transaction. */
export async function nextDocumentNumber(tx: StoreTransaction, storeId: number, kind: 'RETURN'): Promise<number> {
  const { table, column } = EXISTING_NUMBERS[kind];
  return takeNumber(tx, storeId, kind, async (store) => {
    const rows = await tx.$queryRaw<Array<{ highest: bigint | number | null }>>`
      SELECT MAX(CAST(SUBSTRING_INDEX(${Prisma.raw(column)}, '-', -1) AS UNSIGNED)) AS highest
      FROM ${Prisma.raw(table)}
      WHERE store_id = ${store} AND ${Prisma.raw(column)} IS NOT NULL`;
    return Number(rows[0]?.highest ?? 0);
  });
}

/**
 * Increments the counter `key`, creating it from `highestExisting` the first time.
 *
 * A plain SELECT, which takes no lock, first asks whether the counter exists. An UPDATE that matches no row still locks
 * the gap where the row would go, so two first documents (of one store or of two) would each hold the gap the other's
 * INSERT needs, and MySQL would abort one of them (deadlock, error 1213). INSERTs of different counters do not block
 * each other, and first documents of the same series wait for one another and count on.
 *
 * One deadlock is left: when the first document of a series is rolled back while two or more others wait for its
 * counter, MySQL lets one of them through and aborts the rest. `PrismaService` then runs their transactions again.
 */
async function takeNumber(
  tx: StoreTransaction,
  storeId: number,
  key: string,
  highestExisting: (store: bigint) => Promise<number>,
): Promise<number> {
  const store = BigInt(storeId);
  const readCounter = (): Promise<Array<{ last_number: number }>> =>
    tx.$queryRaw`SELECT last_number FROM document_counters WHERE store_id = ${store} AND kind = ${key}`;

  const exists = (await readCounter()).length > 0;
  const bumped = exists
    ? await tx.$executeRaw`
        UPDATE document_counters SET last_number = last_number + 1 WHERE store_id = ${store} AND kind = ${key}`
    : 0;
  if (bumped === 0) {
    const highest = await highestExisting(store);
    // Another request may create the row between the SELECT and here; it then simply counts on from that row.
    await tx.$executeRaw`
      INSERT INTO document_counters (store_id, kind, last_number) VALUES (${store}, ${key}, ${highest + 1})
      ON DUPLICATE KEY UPDATE last_number = last_number + 1`;
  }
  const rows = await readCounter();
  return Number(rows[0].last_number);
}
