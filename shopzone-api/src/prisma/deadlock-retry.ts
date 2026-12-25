import { setTimeout as wait } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** How often one transaction may run in all, the first time included. */
export const MAX_RUNS = 5;
const MAX_WAIT_MS = 50;

const logger = new Logger('Database');

/** MySQL gave this transaction up because it and another one were waiting for each other (error 1213). It saved nothing. */
export function isDeadlock(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  // Prisma's own queries report P2034; raw SQL reports P2010 with MySQL's error number.
  return (
    error.code === 'P2034' ||
    (error.code === 'P2010' && error.meta?.code === '1213')
  );
}

/**
 * Runs a whole transaction, and runs it again when MySQL aborts it in a deadlock. The random wait keeps two transactions
 * that collided from meeting again. Any other error goes straight to the caller, and so does the deadlock of the last run.
 */
export async function retryOnDeadlock<T>(run: () => Promise<T>): Promise<T> {
  for (let done = 1; done < MAX_RUNS; done++) {
    try {
      return await run();
    } catch (error) {
      if (!isDeadlock(error)) throw error;
      logger.warn(
        `MySQL deadlock: running the transaction again (${done + 1} of ${MAX_RUNS})`,
      );
      await wait(Math.random() * MAX_WAIT_MS * done);
    }
  }
  return run();
}
