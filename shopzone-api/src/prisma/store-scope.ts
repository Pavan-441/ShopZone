import { ForbiddenException } from '@nestjs/common';

/**
 * How each table is tied to a store, and the pure function that rewrites a database call so it can only touch the
 * current store's rows.
 *
 * Every table must appear in `SCOPE_RULES`. A table that is missing makes every call to it fail, so adding a table
 * without deciding how it is isolated cannot silently open a hole.
 */
export type ScopeRule =
  /** The table has its own `store_id` column. */
  | { readonly kind: 'column' }
  /** The table has no store column; it belongs to a store through this chain of relations (e.g. cart -> user). */
  | { readonly kind: 'via'; readonly path: readonly string[] }
  /** The table is the store itself: its `id` is the store id (store settings). */
  | { readonly kind: 'self' }
  /** Not store data at all (sign-in throttling); only the platform client may touch it, the scoped client refuses. */
  | { readonly kind: 'platformOnly' };

const column: ScopeRule = { kind: 'column' };
const via = (...path: string[]): ScopeRule => ({ kind: 'via', path });

export const SCOPE_RULES: Readonly<Record<string, ScopeRule>> = {
  // Own store_id column
  User: column,
  CustomRole: column,
  Product: column,
  ProductBatch: column,
  StockMovement: column,
  Order: column,
  Contact: column,
  Supplier: column,
  PurchaseOrder: column,
  PurchaseBill: column,
  PartyLedger: column,
  Coupon: column,
  SchemeRule: column,
  PosShift: column,
  PosBill: column,
  ReturnRequest: column,
  AuditLog: column,
  // Reached through the row that owns them
  Cart: via('user'),
  CartItem: via('cart', 'user'),
  Address: via('user'),
  WishlistItem: via('user'),
  OrderItem: via('order'),
  OrderItemBatchAllocation: via('orderItem', 'order'),
  PurchaseOrderItem: via('purchaseOrder'),
  PurchaseBillItem: via('purchaseBill'),
  PosBillItem: via('posBill'),
  PosBillItemAllocation: via('posBillItem', 'posBill'),
  PosPayment: via('posBill'),
  ProductImage: via('product'),
  ReturnItem: via('returnRequest'),
  // The store itself
  StoreSettings: { kind: 'self' },
  // Per-store document counters, used through raw SQL that names the store explicitly
  DocumentCounter: column,
  // Sign-in lockouts and reset codes: platform client only
  AuthLockout: { kind: 'platformOnly' },
  PasswordResetCode: { kind: 'platformOnly' },
};

/**
 * Fails when any table in the schema has no store rule. Called at start-up, so adding a table to the schema without
 * deciding how it is isolated stops the app instead of leaving the table readable across stores.
 */
export function assertEveryModelHasRule(modelNames: readonly string[]): void {
  const missing = modelNames.filter((name) => !(name in SCOPE_RULES));
  if (missing.length > 0) {
    throw new Error(
      `Store isolation: no rule for ${missing.join(', ')}. Add it to SCOPE_RULES in prisma/store-scope.ts.`,
    );
  }
}

/** Raised when a call names a different store than the one the request works in. */
export class CrossStoreAccessError extends ForbiddenException {
  constructor(detail: string) {
    super(`Access denied: ${detail} belongs to another store`);
  }
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPrimitiveId = (value: unknown): value is string | number | bigint =>
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'bigint';

const sameId = (value: string | number | bigint, storeId: bigint): boolean => {
  try {
    return BigInt(value) === storeId;
  } catch {
    return false;
  }
};

/** Adds `filter` to `where` with AND, which is accepted by both list queries and single-row (unique) queries. */
function andWith(where: unknown, filter: Json): Json {
  const base = isRecord(where) ? where : {};
  const prior = base.AND;
  const list: readonly unknown[] = Array.isArray(prior)
    ? prior
    : prior === undefined
      ? []
      : [prior];
  return { ...base, AND: [...list, filter] };
}

/** `{ cart: { user: { storeId } } }` for the path ['cart', 'user']. */
function nested(path: readonly string[], leaf: Json): Json {
  return path.reduceRight<Json>((inner, key) => ({ [key]: inner }), leaf);
}

/** A condition the caller wrote on the store column must agree with the request's store. */
function assertStoreField(
  value: unknown,
  storeId: bigint,
  field: string,
  model: string,
): void {
  if (value === undefined) return;
  if (isPrimitiveId(value) && sameId(value, storeId)) return;
  throw new CrossStoreAccessError(`${model} (${field})`);
}

function scopeWhere(
  model: string,
  rule: ScopeRule,
  where: unknown,
  storeId: bigint,
): Json {
  switch (rule.kind) {
    case 'column':
      if (isRecord(where))
        assertStoreField(where.storeId, storeId, 'storeId', model);
      return andWith(where, { storeId });
    case 'self':
      if (isRecord(where)) assertStoreField(where.id, storeId, 'id', model);
      return andWith(where, { id: storeId });
    case 'via':
      return andWith(where, nested(rule.path, { storeId }));
    case 'platformOnly':
      throw new CrossStoreAccessError(
        `${model} (it is only reachable through the platform client)`,
      );
  }
}

/** Data written to a store-scoped table: fill in the store, and refuse a different one. */
function scopeData(
  model: string,
  rule: ScopeRule,
  data: unknown,
  storeId: bigint,
  creating: boolean,
): unknown {
  if (rule.kind === 'self') {
    if (creating)
      throw new CrossStoreAccessError(
        `${model} (a new store can only be created by the platform)`,
      );
    return data;
  }
  if (rule.kind === 'via' || !isRecord(data)) return data;
  assertStoreField(data.storeId, storeId, 'storeId', model);
  return creating ? { ...data, storeId } : data;
}

const FILTERED = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
]);

/**
 * Rewrites one database call so it can only reach `storeId`'s rows. Returns the arguments to run instead.
 * Throws if the call names another store, if the table has no rule, or if the operation is not one we know how to scope.
 */
export function scopeOperation(
  model: string,
  operation: string,
  args: unknown,
  storeId: number,
): Json {
  const rule = SCOPE_RULES[model];
  if (!rule)
    throw new CrossStoreAccessError(
      `${model} (no store rule is defined for it)`,
    );
  if (rule.kind === 'platformOnly')
    throw new CrossStoreAccessError(
      `${model} (it is only reachable through the platform client)`,
    );

  const id = BigInt(storeId);
  const input: Json = isRecord(args) ? args : {};

  if (FILTERED.has(operation)) {
    const scoped: Json = {
      ...input,
      where: scopeWhere(model, rule, input.where, id),
    };
    return 'data' in input
      ? { ...scoped, data: scopeData(model, rule, input.data, id, false) }
      : scoped;
  }

  switch (operation) {
    case 'create':
      return { ...input, data: scopeData(model, rule, input.data, id, true) };
    case 'createMany':
    case 'createManyAndReturn': {
      const rows = Array.isArray(input.data) ? input.data : [input.data];
      return {
        ...input,
        data: rows.map((row) => scopeData(model, rule, row, id, true)),
      };
    }
    case 'upsert':
      return {
        ...input,
        where: scopeWhere(model, rule, input.where, id),
        create: scopeData(model, rule, input.create, id, true),
        update: scopeData(model, rule, input.update, id, false),
      };
    default:
      throw new CrossStoreAccessError(
        `${model}.${operation} (this operation cannot be scoped to a store)`,
      );
  }
}
