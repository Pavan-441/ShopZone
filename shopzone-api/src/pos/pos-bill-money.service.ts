import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { postCustomerLedger } from '../common/customer-ledger';
import { StoreTransaction } from '../prisma/prisma.service';
import { CreatePosBillDto, ExchangePosBillDto } from './dto/pos.dto';
import type { LockedBill } from './pos-bill-lines.service';
import { AppliedPayment, Tender, netByMethod, settle, splitRefund } from './pos-money';

/** A bill's payments: which drawer they belong to, what is on khata, and how an exchange is settled. */
@Injectable()
export class PosBillMoneyService {
  tenders(dto: { payments?: CreatePosBillDto['payments'] }): Tender[] {
    return (dto.payments ?? []).map((p) => ({
      method: p.method,
      amount: p.amount,
      referenceNo: p.referenceNo,
    }));
  }

  khataOn(bill: {
    payments: ReadonlyArray<{ method: string; amount: number }>;
  }): number {
    return netByMethod(bill.payments).get('KHATA_CREDIT') ?? 0;
  }

  /** The payment rows an exchange adds: money collected, or (as negative amounts) money given back. */
  exchangeMoney(
    netDifference: number,
    bill: LockedBill,
    dto: ExchangePosBillDto,
  ): {
    payments: ReadonlyArray<
      Pick<AppliedPayment, 'method' | 'amount'> & Partial<AppliedPayment>
    >;
    change: number;
  } {
    const hasCustomer = bill.customerId !== null;
    if (netDifference > 0) {
      const settled = settle(netDifference, this.tenders(dto), hasCustomer);
      if (!settled.ok) throw new BadRequestException(settled.reason);
      return { payments: settled.payments, change: settled.change };
    }
    const method = dto.refundMethod ?? 'CASH';
    if (netDifference < 0 && method === 'KHATA_CREDIT' && !hasCustomer) {
      throw new BadRequestException(
        'Only a saved customer can be refunded to khata',
      );
    }
    const parts =
      netDifference < 0
        ? splitRefund(-netDifference, this.khataOn(bill), method)
        : [];
    return {
      payments: parts.map((p) => ({ method: p.method, amount: -p.amount })),
      change: 0,
    };
  }

  /** The shift whose drawer pays out or takes in this money: the bill's own while it is open, else the caller's. */
  async moneyShift(
    tx: StoreTransaction,
    bill: LockedBill,
    cashierId: number,
    payments: ReadonlyArray<{ method: string }>,
  ): Promise<bigint | null> {
    if (bill.shift.status === 'OPEN') return bill.shiftId;
    const own = await tx.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    });
    if (!own && payments.some((p) => p.method === 'CASH')) {
      throw new ConflictException(
        'Open a POS shift first: cash for this bill has to come from or go into a drawer.',
      );
    }
    return own?.id ?? null;
  }

  async savePayments(
    tx: StoreTransaction,
    billId: bigint,
    shiftId: bigint | null,
    payments: ReadonlyArray<{
      method: string;
      amount: number;
      tendered?: number | null;
      referenceNo?: string | null;
    }>,
    defaultReference: string | null,
  ): Promise<void> {
    if (payments.length === 0) return;
    // Older payments have no shift of their own; fix them to their bill's shift before adding money from another one.
    // They are looked up first: an UPDATE that matches no payment locks the end of the table, where the payments of
    // every other till go too, so two bills paid at the same moment would deadlock.
    const older = await tx.posPayment.findMany({
      where: { posBillId: billId, shiftId: null },
      select: { id: true },
    });
    if (older.length > 0) {
      const bill = await tx.posBill.findUniqueOrThrow({
        where: { id: billId },
        select: { shiftId: true },
      });
      await tx.posPayment.updateMany({
        where: { id: { in: older.map((payment) => payment.id) } },
        data: { shiftId: bill.shiftId },
      });
    }
    await tx.posPayment.createMany({
      data: payments.map((p) => ({
        posBillId: billId,
        method: p.method,
        amount: p.amount,
        tenderedAmount: p.tendered ?? null,
        referenceNo: p.referenceNo ?? defaultReference,
        shiftId,
      })),
    });
  }

  async reverseKhata(
    tx: StoreTransaction,
    bill: LockedBill,
    notes: string,
    cashierId: number,
  ): Promise<void> {
    const onKhata = this.khataOn(bill);
    if (onKhata === 0 || !bill.customerId) return;
    await postCustomerLedger(tx, {
      customerId: bill.customerId,
      entryType: onKhata > 0 ? 'CREDIT' : 'DEBIT',
      amount: Math.abs(onKhata),
      paymentMode: 'KHATA_CREDIT',
      referenceType: 'POS_BILL',
      referenceId: bill.id,
      notes,
      createdBy: cashierId,
    });
  }
}
