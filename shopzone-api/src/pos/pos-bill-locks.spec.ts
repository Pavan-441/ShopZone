import { Test } from '@nestjs/testing';
import { runInStore } from '../common/store-context';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { PromosService } from '../promos/promos.service';
import { CreatePosBillDto } from './dto/pos.dto';
import { PosBillLinesService } from './pos-bill-lines.service';
import { PosBillMoneyService } from './pos-bill-money.service';
import { PosCustomersService } from './pos-customers.service';
import { PosPricingService } from './pos-pricing.service';
import { PosService } from './pos.service';

/**
 * Which rows a bill's statements name, and in which order, decides what MySQL locks. These tests keep out the statements
 * that made two tills deadlock: an UPDATE or DELETE that matches nothing, and deleting old lines before new ones exist.
 */
describe('What a POS bill writes, in order', () => {
  const tax = {
    discountAmount: 0,
    taxableAmount: 100,
    taxAmount: 0,
    lineTotal: 100,
  };
  const priced = {
    store: { id: 1n, posPrefix: 'POS' },
    interState: false,
    posState: '36',
    couponCode: null,
    lines: [
      {
        product: { id: 5n, name: 'Coffee' },
        quantity: 1,
        unitPrice: 100,
        manualDiscount: 0,
        tax,
      },
    ],
  };
  const sale: CreatePosBillDto = {
    items: [{ productId: 5, qty: 1 }],
    payments: [{ method: 'CASH', amount: 100 }],
  };

  /** A till with one stored bill, and the payments of it that have no shift. `written` lists every change it makes. */
  async function makeTill(
    bill: object = {},
    withoutShift: Array<{ id: bigint }> = [],
  ): Promise<{ pos: PosService; written: string[] }> {
    const written: string[] = [];
    const change =
      (name: string, answer: object = {}) =>
      (args: { where?: object }): Promise<object> => {
        const ids = args.where
          ? JSON.stringify(args.where, (_key, value: unknown) =>
              typeof value === 'bigint' ? Number(value) : value,
            )
          : '';
        written.push(`${name} ${ids}`.trim());
        return Promise.resolve(answer);
      };
    const answer = (value: unknown) => (): Promise<unknown> =>
      Promise.resolve(value);
    const stored = {
      id: 9n,
      shiftId: 2n,
      shift: { status: 'OPEN' },
      customerId: null,
      couponCode: null,
      items: [],
      payments: [],
      ...bill,
    };
    const prisma = {
      $transaction: (
        work: (tx: object) => Promise<unknown>,
      ): Promise<unknown> => work(prisma),
      // The row lock on the bill, and its document counter: both exist.
      $queryRaw: answer([{ id: 9n, last_number: 1 }]),
      $executeRaw: answer(1),
      posShift: { findFirst: answer({ id: 2n }) },
      posBill: {
        create: answer({ id: 9n, billNumber: 'HOLD-A', status: 'HELD' }),
        findUnique: answer(stored),
        findUniqueOrThrow: answer(stored),
        update: answer({ id: 9n, status: 'COMPLETED' }),
      },
      posBillItem: {
        create: change('save a line', { id: 80n }),
        deleteMany: change('delete lines'),
      },
      posBillItemAllocation: { createMany: change('save its allocations') },
      posPayment: {
        findMany: answer(withoutShift),
        updateMany: change('update payments'),
        deleteMany: change('delete payments'),
        createMany: change('save payments'),
      },
    };
    const allocated = new Map([
      [5, { allocations: [{ batchId: 3n, quantity: 1, unitCost: 60 }] }],
    ]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        PosService,
        PosBillLinesService,
        PosBillMoneyService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: InventoryService,
          useValue: { allocateFefo: answer(allocated), moveStock: answer(0) },
        },
        {
          provide: PosPricingService,
          useValue: {
            priceBill: answer(priced),
            pricedFigures: () => ({ ...tax, cost: 0 }),
          },
        },
        {
          provide: PosCustomersService,
          useValue: { assertCustomer: answer(undefined) },
        },
        { provide: PromosService, useValue: {} },
      ],
    }).compile();
    return { pos: moduleRef.get(PosService), written };
  }

  it('a new bill updates and deletes nothing', async () => {
    const { pos, written } = await makeTill();
    await runInStore(1, () => pos.createBill(10, sale));
    expect(written).toEqual([
      'save a line',
      'save its allocations',
      'save payments',
    ]);
  });

  it('completing a held bill deletes its old lines by id, after the new ones are saved', async () => {
    const { pos, written } = await makeTill({
      billNumber: 'HOLD-A',
      status: 'HELD',
      items: [{ id: 70n }, { id: 71n }],
    });
    await runInStore(1, () => pos.completeHeldBill(9, 10, sale));
    expect(written).toEqual([
      'save a line',
      'save its allocations',
      'delete lines {"id":{"in":[70,71]}}',
      'save payments',
    ]);
  });

  it('correcting a completed bill replaces its payments by id too', async () => {
    const { pos, written } = await makeTill({
      billNumber: 'POS/26-27/00001',
      status: 'COMPLETED',
      items: [{ id: 70n, allocations: [] }],
      payments: [{ id: 40n, method: 'CASH', amount: 100, shiftId: 2n }],
    });
    await runInStore(1, () => pos.updateBill(9, 10, sale));
    expect(written).toEqual([
      'save a line',
      'save its allocations',
      'delete lines {"id":{"in":[70]}}',
      'delete payments {"id":{"in":[40]}}',
      'save payments',
    ]);
  });

  it('gives only older payments, by id, the shift of their bill', async () => {
    const completed = {
      billNumber: 'POS/26-27/00001',
      status: 'COMPLETED',
      payments: [{ id: 40n, method: 'CASH', amount: 100, shiftId: null }],
    };
    const { pos, written } = await makeTill(completed, [{ id: 40n }]);
    await runInStore(1, () => pos.voidBill(9, 10));
    expect(written).toEqual([
      'update payments {"id":{"in":[40]}}',
      'save payments',
    ]);
  });
});
