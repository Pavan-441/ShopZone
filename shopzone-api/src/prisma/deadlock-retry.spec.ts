import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MAX_RUNS, retryOnDeadlock } from './deadlock-retry';

describe('retryOnDeadlock', () => {
  const prismaError = (
    code: string,
    meta?: Record<string, unknown>,
  ): Prisma.PrismaClientKnownRequestError =>
    new Prisma.PrismaClientKnownRequestError('test', {
      code,
      clientVersion: 'test',
      meta,
    });

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['one of Prisma’s own queries', prismaError('P2034')],
    ['raw SQL', prismaError('P2010', { code: '1213' })],
  ])('runs the transaction again after a deadlock in %s', async (_, error) => {
    const run = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(error)
      .mockResolvedValue('saved');
    await expect(retryOnDeadlock(run)).resolves.toBe('saved');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a duplicate', prismaError('P2002')],
    ['another raw SQL error', prismaError('P2010', { code: '1205' })],
    ['an error of our own', new Error('Out of stock')],
  ])('does not repeat a transaction that failed for %s', async (_, error) => {
    const run = jest.fn<Promise<string>, []>().mockRejectedValue(error);
    await expect(retryOnDeadlock(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('gives up in the end and passes the deadlock on', async () => {
    const error = prismaError('P2034');
    const run = jest.fn<Promise<string>, []>().mockRejectedValue(error);
    await expect(retryOnDeadlock(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(MAX_RUNS);
  });
});
