import type { StoreTransaction } from '../prisma/prisma.service';
import {
  financialYear,
  formatFyNumber,
  nextFyDocumentNumber,
} from './document-numbers';

describe('GST document numbers', () => {
  it('uses the Indian financial year (April to March, in IST)', () => {
    expect(financialYear(new Date('2026-04-01T00:00:00+05:30'))).toBe('26-27');
    expect(financialYear(new Date('2027-03-31T23:59:00+05:30'))).toBe('26-27');
    // 31 March 2027, 19:00 UTC is already 1 April in India.
    expect(financialYear(new Date('2027-03-31T19:00:00Z'))).toBe('27-28');
    expect(financialYear(new Date('2099-12-18T10:00:00+05:30'))).toBe('99-00');
  });

  it('stays within the 16 characters GST allows with a 4-letter prefix', () => {
    const number = formatFyNumber('SHOP', '26-27', 42);
    expect(number).toBe('SHOP/26-27/00042');
    expect(number.length).toBeLessThanOrEqual(16);
  });
});

describe('taking the next number', () => {
  const SERIES = 'ONLINE_INVOICE:26-27';
  const december = new Date('2026-12-25T10:00:00+05:30');

  const isTransaction = (value: object): value is StoreTransaction =>
    '$queryRaw' in value && '$executeRaw' in value;

  /**
   * One store's counters, and the highest number its documents have. `sent` lists the statements in order, because the
   * order decides what MySQL locks. `beforeInsert` stands for what another request commits in the meantime.
   */
  function fakeStore(
    counters: Map<string, number>,
    highest: number,
    beforeInsert: () => void = () => undefined,
  ): { tx: StoreTransaction; sent: string[] } {
    const sent: string[] = [];
    const tx = {
      $queryRaw: (
        sql: TemplateStringsArray,
        _store: unknown,
        series: string,
      ): Promise<object[]> => {
        const readsDocuments = sql.join('').includes('MAX(');
        sent.push(readsDocuments ? 'SELECT highest' : 'SELECT counter');
        if (readsDocuments) return Promise.resolve([{ highest }]);
        const last = counters.get(series);
        return Promise.resolve(
          last === undefined ? [] : [{ last_number: last }],
        );
      },
      $executeRaw: (
        sql: TemplateStringsArray,
        _store: unknown,
        series: string,
        first?: number,
      ): Promise<number> => {
        const inserts = sql.join('').includes('INSERT');
        sent.push(inserts ? 'INSERT' : 'UPDATE');
        if (inserts) beforeInsert();
        const last = counters.get(series);
        const next = last === undefined ? first : last + 1;
        if (next === undefined) return Promise.resolve(0);
        counters.set(series, next);
        return Promise.resolve(1);
      },
    };
    if (!isTransaction(tx))
      throw new Error('The fake is missing a method of the transaction');
    return { tx, sent };
  }

  it('creates a missing counter after the highest number, without an UPDATE first (that deadlocks)', async () => {
    const { tx, sent } = fakeStore(new Map(), 41);
    await expect(
      nextFyDocumentNumber(tx, 7, 'ONLINE_INVOICE', 'ORD', december),
    ).resolves.toBe('ORD/26-27/00042');
    expect(sent).toEqual([
      'SELECT counter',
      'SELECT highest',
      'INSERT',
      'SELECT counter',
    ]);
  });

  it('increments a counter that exists', async () => {
    const { tx, sent } = fakeStore(new Map([[SERIES, 8]]), 0);
    await expect(
      nextFyDocumentNumber(tx, 7, 'ONLINE_INVOICE', 'ORD', december),
    ).resolves.toBe('ORD/26-27/00009');
    expect(sent).toEqual(['SELECT counter', 'UPDATE', 'SELECT counter']);
  });

  it('counts on when another request creates the counter in the meantime', async () => {
    const counters = new Map<string, number>();
    const { tx } = fakeStore(counters, 0, () => counters.set(SERIES, 1));
    await expect(
      nextFyDocumentNumber(tx, 7, 'ONLINE_INVOICE', 'ORD', december),
    ).resolves.toBe('ORD/26-27/00002');
  });
});
