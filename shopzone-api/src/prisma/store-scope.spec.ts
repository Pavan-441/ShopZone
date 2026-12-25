import { Prisma } from '@prisma/client';
import {
  CrossStoreAccessError,
  assertEveryModelHasRule,
  scopeOperation,
} from './store-scope';

describe('store isolation rules', () => {
  it('covers every table in the schema (the API refuses to start otherwise)', () => {
    expect(() =>
      assertEveryModelHasRule(Prisma.dmmf.datamodel.models.map((m) => m.name)),
    ).not.toThrow();
  });

  it('keeps sign-in throttling tables out of the store-scoped client', () => {
    expect(() =>
      scopeOperation('AuthLockout', 'findUnique', { where: { key: 'x' } }, 2),
    ).toThrow(CrossStoreAccessError);
    expect(() =>
      scopeOperation('PasswordResetCode', 'findMany', {}, 2),
    ).toThrow(CrossStoreAccessError);
  });
});
