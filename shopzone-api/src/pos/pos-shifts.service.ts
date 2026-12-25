import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { r2, sumBy } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { CloseShiftDto, OpenShiftDto } from './dto/pos.dto';

/** Cash drawer shifts: opening, closing and the cash that should be in the drawer. */
@Injectable()
export class PosShiftsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async getCurrentShift(cashierId: number) {
    const shift = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
        _count: { select: { bills: true } },
      },
      orderBy: { openedAt: 'desc' },
    });
    if (!shift) return null;

    const cashSum = await this.computeShiftCashTotal(shift.id);
    return {
      ...shift,
      expectedCash: r2(shift.openingCash + cashSum),
    };
  }

  async openShift(cashierId: number, dto: OpenShiftDto, storeId = 1) {
    const existing = await this.prisma.posShift.findFirst({
      where: { cashierId: BigInt(cashierId), status: 'OPEN' },
    });
    if (existing) {
      throw new ConflictException(
        'You already have an open POS shift. Close it before opening a new one.',
      );
    }

    return this.prisma.posShift.create({
      data: {
        storeId: BigInt(storeId),
        cashierId: BigInt(cashierId),
        openingCash: r2(dto.openingCash),
        expectedCash: r2(dto.openingCash),
        status: 'OPEN',
        notes: dto.notes?.trim() || null,
      },
      include: {
        cashier: { select: { id: true, name: true, email: true } },
      },
    });
  }

  async closeShift(shiftId: number, cashierId: number, dto: CloseShiftDto) {
    const shift = await this.prisma.posShift.findUnique({
      where: { id: BigInt(shiftId) },
    });
    if (!shift) throw new NotFoundException(`Shift #${shiftId} not found`);
    if (Number(shift.cashierId) !== cashierId) {
      throw new BadRequestException(
        'Only the cashier who opened this shift can close it',
      );
    }
    if (shift.status !== 'OPEN') {
      throw new ConflictException('Shift is already closed');
    }

    const cashSales = await this.computeShiftCashTotal(shift.id);
    const expectedCash = r2(shift.openingCash + cashSales);
    const actualCash = r2(dto.actualCash);
    const variance = r2(actualCash - expectedCash);

    const { count } = await this.prisma.posShift.updateMany({
      where: { id: shift.id, status: 'OPEN' },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        expectedCash,
        actualCash,
        variance,
        notes: dto.notes?.trim() || shift.notes,
      },
    });
    if (count !== 1) throw new ConflictException('Shift is already closed');
    return this.prisma.posShift.findUniqueOrThrow({
      where: { id: shift.id },
      include: { cashier: { select: { id: true, name: true, email: true } } },
    });
  }

  /**
   * Cash that should be in the drawer besides the opening amount: cash applied to bills (change is not counted), less cash
   * given back, plus khata collected in cash during the shift.
   */
  private async computeShiftCashTotal(shiftId: bigint): Promise<number> {
    const [payments, receipts] = await Promise.all([
      this.prisma.posPayment.findMany({
        where: {
          method: 'CASH',
          OR: [
            { shiftId },
            { shiftId: null, posBill: { shiftId, status: 'COMPLETED' } },
          ],
        },
        select: { amount: true },
      }),
      this.prisma.partyLedger.findMany({
        where: {
          shiftId,
          partyType: 'CUSTOMER',
          entryType: 'CREDIT',
          paymentMode: 'CASH',
        },
        select: { amount: true },
      }),
    ]);
    return sumBy([...payments, ...receipts], (row) => row.amount);
  }
}
