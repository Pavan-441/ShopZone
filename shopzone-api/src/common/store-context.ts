import { AsyncLocalStorage } from 'async_hooks';

/**
 * Which store the current request is working in.
 *
 * Every store's data lives in one database and each row carries a `store_id`. The request's store is held here, for
 * the whole async call chain of the request, and the scoped database client (`prisma/store-scope.ts`) uses it to
 * add that store to every query. Code never has to remember to filter by store: a query made with no store set
 * is refused instead of silently reading every store's data.
 */
export const DEFAULT_STORE_ID = 1;

interface StoreScope {
  readonly storeId: number;
}

const storage = new AsyncLocalStorage<StoreScope>();

/** Runs `work` (and everything it awaits) inside the given store. */
export function runInStore<T>(storeId: number, work: () => T): T {
  return storage.run({ storeId }, work);
}

/** The store of the current request, or `undefined` outside a request. */
export function currentStoreId(): number | undefined {
  return storage.getStore()?.storeId;
}

/** Raised when a store-scoped database call is made with no store set. This is a programming error, never user input. */
export class StoreContextMissingError extends Error {
  constructor(detail: string) {
    super(
      `No store is set for ${detail}. Use the platform database client for work that is deliberately not tied to one store.`,
    );
    this.name = 'StoreContextMissingError';
  }
}

export function requireStoreId(detail: string): number {
  const storeId = currentStoreId();
  if (storeId === undefined) throw new StoreContextMissingError(detail);
  return storeId;
}
