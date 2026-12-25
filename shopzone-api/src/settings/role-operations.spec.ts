import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import {
  AnalyticsController,
  DealsController,
} from '../analytics/analytics.controller';
import {
  REQUIRE_MODULE_KEY,
  REQUIRE_OPERATION_KEY,
  type ModuleKey,
} from '../common/decorators/require-module.decorator';
import { InventoryController } from '../inventory/inventory.controller';
import { KhataController } from '../khata/khata.controller';
import { OrdersController } from '../orders/orders.controller';
import { PosController } from '../pos/pos.controller';
import { ProductsController } from '../products/products.controller';
import { PromosController } from '../promos/promos.controller';
import { PurchasesController } from '../purchases/purchases.controller';
import { ReturnsController } from '../returns/returns.controller';
import { SuppliersController } from '../suppliers/suppliers.controller';
import { parseCustomRole } from './module-flags';
import { ALL_OPERATIONS, type RoleOperation } from './role-operations';

// Only the routes' metadata is read here; the real guard pulls in a library Jest cannot load.
jest.mock('../auth/jwt-auth.guard', () => ({ JwtAuthGuard: class {} }));

const CONTROLLERS: ReadonlyArray<Type<unknown>> = [
  AnalyticsController,
  DealsController,
  InventoryController,
  KhataController,
  OrdersController,
  PosController,
  ProductsController,
  PromosController,
  PurchasesController,
  ReturnsController,
  SuppliersController,
];

/** Every route of the staff modules, with the module and the operations it asks for. */
const routes = CONTROLLERS.flatMap((controller) =>
  Object.getOwnPropertyNames(controller.prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => ({
      name: `${controller.name}.${name}`,
      handler: (controller.prototype as Record<string, unknown>)[name],
    }))
    .filter(
      (route): route is { name: string; handler: () => unknown } =>
        typeof route.handler === 'function' &&
        Reflect.hasMetadata(PATH_METADATA, route.handler),
    )
    .map(({ name, handler }) => ({
      name,
      reads:
        Reflect.getMetadata(METHOD_METADATA, handler) === RequestMethod.GET,
      module: (Reflect.getMetadata(REQUIRE_MODULE_KEY, handler) ??
        Reflect.getMetadata(REQUIRE_MODULE_KEY, controller)) as
        ModuleKey | undefined,
      operations: (Reflect.getMetadata(REQUIRE_OPERATION_KEY, handler) ??
        []) as RoleOperation[],
    })),
);

describe('role operations', () => {
  it('every staff route that changes something asks for an operation', () => {
    const open = routes.filter(
      (r) => r.module && !r.reads && r.operations.length === 0,
    );
    expect(open.map((r) => r.name)).toEqual([]);
  });

  it('every operation the owner can tick is enforced somewhere', () => {
    // PUT /settings has no module of its own; its handler checks this one (settings.controller.ts).
    const checked = new Set<RoleOperation>([
      ...routes.flatMap((r) => r.operations),
      'gstDetails.update',
    ]);
    expect(ALL_OPERATIONS.filter((o) => !checked.has(o))).toEqual([]);
  });

  it('the staff app lists exactly the same operations', () => {
    const file = join(
      __dirname,
      '../../../shopzone-web/src/core/roleOperations.ts',
    );
    if (!existsSync(file)) return;
    const ids =
      readFileSync(file, 'utf8').match(
        /'[a-zA-Z0-9]+\.(view|create|update|delete|authorize)'/g,
      ) ?? [];
    expect([...new Set(ids.map((id) => id.slice(1, -1)))].sort()).toEqual(
      [...ALL_OPERATIONS].sort(),
    );
  });

  describe('a saved role', () => {
    const role = (permissions: unknown, active = true) =>
      parseCustomRole({ permissionsJson: JSON.stringify(permissions), active });

    it('from before operations existed keeps everything its modules allowed', () => {
      expect(role({ returns: true, promos: false })?.operations).toEqual([
        'returnRequest.authorize',
      ]);
    });

    it('allows only what is listed, and only in modules it opens', () => {
      const saved = role({
        products: true,
        operations: ['product.create', 'coupon.delete', 'nonsense'],
      });
      expect(saved?.operations).toEqual(['product.create']);
      expect(role({ products: true, operations: [] })?.operations).toEqual([]);
      expect(role({ products: true, operations: 'all' })?.operations).toEqual(
        [],
      );
    });

    it('opens nothing while it is switched off or unreadable, instead of falling back to the standard role', () => {
      const off = role({ products: true }, false);
      expect(off).not.toBeNull();
      expect(off?.products).toBe(false);
      expect(off?.operations).toEqual([]);
      const broken = parseCustomRole({ permissionsJson: '{', active: true });
      expect(broken?.pos).toBe(false);
      expect(parseCustomRole(null)).toBeNull();
    });
  });
});
