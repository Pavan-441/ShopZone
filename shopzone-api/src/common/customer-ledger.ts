import { NotFoundException } from '@nestjs/common';
import type { StoreTransaction } from '../prisma/prisma.service';
import { r2 } from './money';

export interface CustomerLedgerEntry {
  readonly customerId: bigint;
  /** DEBIT: the customer owes more. CREDIT: the customer owes less. */
  readonly entryType: 'DEBIT' | 'CREDIT';
  readonly amount: number;
  readonly paymentMode: string;
  readonly referenceType: string;
  readonly referenceId?: bigint | null;
  readonly notes: string;
  readonly createdBy: number;
  readonly shiftId?: bigint | null;
}

const NOTES_MAX = 300;

/**
 * The only way a customer's khata balance changes: the balance moves by the amount in one atomic update and the matching
 * ledger line is written in the same transaction, so the two can never disagree and simultaneous changes all count.
 */
export async function postCustomerLedger(
  tx: StoreTransaction,
  entry: CustomerLedgerEntry,
) {
  const amount = r2(entry.amount);
  const delta = entry.entryType === 'DEBIT' ? amount : -amount;
  const { count } = await tx.user.updateMany({
    where: { id: entry.customerId },
    data: { currentBalance: { increment: delta } },
  });
  if (count !== 1)
    throw new NotFoundException(`Customer #${entry.customerId} not found`);
  const customer = await tx.user.findUniqueOrThrow({
    where: { id: entry.customerId },
    select: { currentBalance: true },
  });
  const balanceAfter = r2(customer.currentBalance);
  const ledgerEntry = await tx.partyLedger.create({
    data: {
      partyType: 'CUSTOMER',
      partyId: entry.customerId,
      entryType: entry.entryType,
      amount,
      balanceAfter,
      paymentMode: entry.paymentMode,
      referenceType: entry.referenceType,
      referenceId: entry.referenceId ?? null,
      notes: entry.notes.slice(0, NOTES_MAX),
      shiftId: entry.shiftId ?? null,
      createdBy: BigInt(entry.createdBy),
    },
  });
  return { balanceAfter, ledgerEntry };
}
