jest.mock('@nestjs/jwt', () => ({ JwtService: class {} }));

import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthThrottleService } from './auth-throttle.service';
import { AuthService } from './auth.service';
import type { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { Role } from '../common/enums/role.enum';
import type { MailService } from '../mail/mail.service';

type Row = Record<string, unknown>;

const has = (value: unknown, key: string): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && key in value;

/** Prisma's `{ gt, lt, lte }` conditions on numbers and dates; anything else must be equal. */
function meets(actual: unknown, wanted: unknown): boolean {
  if (typeof wanted !== 'object' || wanted === null || wanted instanceof Date)
    return actual === wanted;
  const value = Number(actual);
  return Object.entries(wanted).every(([op, limit]) =>
    op === 'gt'
      ? value > Number(limit)
      : op === 'lt'
        ? value < Number(limit)
        : op === 'lte' && value <= Number(limit),
  );
}

/** An in-memory stand-in for one keyed table, enough for AuthThrottleService. */
function fakeKeyedTable() {
  const rows = new Map<string, Row>();
  const matching = (where: Row): Row[] =>
    [...rows.values()].filter((row) =>
      Object.entries(where).every(([k, wanted]) => meets(row[k], wanted)),
    );
  const apply = (row: Row, data: Row): void => {
    for (const [k, v] of Object.entries(data))
      row[k] = has(v, 'increment') ? Number(row[k]) + Number(v.increment) : v;
    row.updatedAt = new Date();
  };
  const updateMany = jest.fn(({ where, data }: { where: Row; data: Row }) => {
    const found = matching(where);
    found.forEach((row) => apply(row, data));
    return Promise.resolve({ count: found.length });
  });
  return {
    rows,
    update: updateMany,
    updateMany,
    findUnique: jest.fn(({ where }: { where: { key: string } }) =>
      Promise.resolve(rows.get(where.key) ?? null),
    ),
    createMany: jest.fn(({ data }: { data: Array<Row & { key: string }> }) => {
      const fresh = data.filter((row) => !rows.has(row.key));
      fresh.forEach((row) => rows.set(row.key, { ...row }));
      return Promise.resolve({ count: fresh.length });
    }),
    deleteMany: jest.fn(({ where }: { where: Row }) => {
      const found = matching(where);
      found.forEach((row) => rows.delete(String(row.key)));
      return Promise.resolve({ count: found.length });
    }),
  };
}

/** The two raw statements AuthThrottleService uses on `auth_lockouts`, on top of the fake table. */
function fakeThrottleDb() {
  const authLockout = fakeKeyedTable();
  const db = {
    authLockout,
    passwordResetCode: fakeKeyedTable(),
    $executeRaw: jest.fn((_sql: unknown, key: string, now: Date) => {
      if (!authLockout.rows.has(key))
        authLockout.rows.set(key, {
          key,
          failures: 0,
          lockedUntil: null,
          updatedAt: now,
        });
      return Promise.resolve(1);
    }),
    $queryRaw: jest.fn((_sql: unknown, key: string) => {
      const row = authLockout.rows.get(key);
      return Promise.resolve(
        row
          ? [
              {
                failures: row.failures,
                locked_until: row.lockedUntil,
                updated_at: row.updatedAt,
              },
            ]
          : [],
      );
    }),
    $transaction: jest.fn((work: (tx: unknown) => unknown): unknown => work(db)),
  };
  return db;
}

describe('AuthService (Rate Limit & OTP Reset)', () => {
  let service: AuthService;
  let resetCodes: Map<string, Record<string, unknown>>;
  let mail: { sendForStore: jest.Mock };
  let prisma: {
    user: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    storeSettings: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
      findUnique: jest.Mock;
    };
    auditLog: { create: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      user: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
      storeSettings: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    // Signs to a readable string and only verifies tokens signed with the same secret, like the real JwtService.
    const jwt = {
      sign: jest.fn((payload: object, opts?: { secret?: string }) =>
        opts?.secret ? `${opts.secret}|${JSON.stringify(payload)}` : 'mock-jwt',
      ),
      verify: jest.fn((token: string, opts?: { secret?: string }) => {
        const [secret, body] = token.split('|');
        if (!opts?.secret || secret !== opts.secret || !body)
          throw new Error('invalid signature');
        return JSON.parse(body) as object;
      }),
    } as unknown as JwtService;
    const config = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const throttleDb = fakeThrottleDb();
    resetCodes = throttleDb.passwordResetCode.rows;
    const throttle = new AuthThrottleService(
      throttleDb as unknown as PlatformPrismaService,
      config,
    );
    mail = { sendForStore: jest.fn().mockResolvedValue('not-configured') };
    service = new AuthService(
      prisma as never,
      jwt,
      config,
      throttle,
      mail as unknown as MailService,
    );
  });

  it('rate-limits loginAdmin after 5 consecutive failed attempts', async () => {
    for (let i = 0; i < 5; i++) {
      await expect(
        service.loginAdmin({ email: 'owner@store.in', password: 'wrong' }),
      ).rejects.toThrow(UnauthorizedException);
    }
    await expect(
      service.loginAdmin({ email: 'owner@store.in', password: 'wrong' }),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
  });

  it('generates and verifies OTP for location password reset', async () => {
    prisma.storeSettings.findFirst.mockResolvedValue({
      id: BigInt(3),
      storeName: 'Banu',
    });
    const forgot = await service.forgotAdminPassword({
      email: 'pos.banu@store.in',
    });
    expect(forgot.devOtp).toMatch(/^\d{6}$/);

    const reset = await service.resetAdminPassword({
      email: 'pos.banu@store.in',
      otp: forgot.devOtp!,
      newPassword: 'newlocpass',
    });
    expect(reset.message).toMatch(/Location password updated/i);
    expect(prisma.storeSettings.update).toHaveBeenCalledTimes(1);
  });

  it('asks which store to reset when the email has an account in several, keeping the code', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 5n, storeId: 2n, role: Role.ADMIN },
      { id: 6n, storeId: 3n, role: Role.MANAGER },
    ]);
    prisma.storeSettings.findMany.mockResolvedValue([
      { id: 2n, storeName: 'Ramesh' },
      { id: 3n, storeName: 'Banu' },
    ]);
    const { devOtp } = await service.forgotAdminPassword({
      email: 'both@store.in',
    });
    const reset = {
      email: 'both@store.in',
      otp: devOtp!,
      newPassword: 'newpass123',
    };
    const asked = await service.resetAdminPassword(reset);
    expect(asked.chooseStore).toEqual([
      { storeId: 2, storeName: 'Ramesh' },
      { storeId: 3, storeName: 'Banu' },
    ]);
    expect(prisma.user.update).not.toHaveBeenCalled();

    await service.resetAdminPassword({ ...reset, storeId: 3 });
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 6n } }),
    );
  });

  it('generates and verifies OTP for customer password reset', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: BigInt(99),
      active: true,
      role: Role.CUSTOMER,
    });
    const forgot = await service.forgotCustomerPassword(
      { email: 'cust@example.com' },
      3,
    );
    expect(forgot.devOtp).toMatch(/^\d{6}$/);

    const reset = await service.resetCustomerPassword(
      {
        email: 'cust@example.com',
        otp: forgot.devOtp!,
        newPassword: 'newcustpass',
      },
      3,
    );
    expect(reset.message).toMatch(/Password updated/i);
    // Raising the token version signs out every session opened with the old password.
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tokenVersion: { increment: 1 } }),
      }),
    );
  });

  it('invalidates OTP after 5 failed verification attempts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: BigInt(99),
      active: true,
      role: Role.CUSTOMER,
    });
    const forgot = await service.forgotCustomerPassword(
      { email: 'cust@example.com' },
      3,
    );
    const wrongOtp = forgot.devOtp === '000000' ? '111111' : '000000';

    for (let i = 0; i < 5; i++) {
      await expect(
        service.resetCustomerPassword(
          {
            email: 'cust@example.com',
            otp: wrongOtp,
            newPassword: 'newcustpass',
          },
          3,
        ),
      ).rejects.toThrow();
    }

    await expect(
      service.resetCustomerPassword(
        {
          email: 'cust@example.com',
          otp: forgot.devOtp!,
          newPassword: 'newcustpass',
        },
        3,
      ),
    ).rejects.toThrow('Invalid or expired OTP');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('refuses customer OTP generation for ADMIN accounts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: BigInt(10),
      active: true,
      role: Role.ADMIN,
    });
    const res = await service.forgotCustomerPassword(
      { email: 'storeadmin@example.com' },
      3,
    );
    expect((res as { devOtp?: string }).devOtp).toBeUndefined();
  });

  describe('counter PIN unlock', () => {
    async function activateStore(storeId: number): Promise<string> {
      prisma.storeSettings.findFirst.mockResolvedValue({
        id: BigInt(storeId),
        storeName: 'Banu',
        locationName: 'Banu Counter',
        locationEmail: 'pos.banu@store.in',
        locationPasswordHash: await bcrypt.hash('locpass', 4),
      });
      const loc = await service.loginLocation({
        email: 'pos.banu@store.in',
        password: 'locpass',
      });
      return loc.locationToken;
    }

    it('refuses a PIN from a counter that was never activated', async () => {
      await expect(
        service.loginStaffByPasscode({
          passcode: '1234',
          locationToken: 'forged',
        }),
      ).rejects.toThrow(/not activated/);
      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it('only checks PINs of the store named in the location token', async () => {
      const token = await activateStore(3);
      await expect(
        service.loginStaffByPasscode({
          passcode: '1234',
          locationToken: token,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ storeId: BigInt(3) }),
        }),
      );
    });

    it('locks the counter for a while after 6 wrong PINs', async () => {
      const token = await activateStore(3);
      for (let i = 0; i < 6; i++) {
        await expect(
          service.loginStaffByPasscode({
            passcode: '1234',
            locationToken: token,
          }),
        ).rejects.toThrow(UnauthorizedException);
      }
      await expect(
        service.loginStaffByPasscode({
          passcode: '1234',
          locationToken: token,
        }),
      ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    });

    it('locks the whole store after 12 wrong PINs spread over its counters', async () => {
      const counters = [
        await activateStore(3),
        await activateStore(3),
        await activateStore(3),
      ];
      for (let i = 0; i < 12; i++) {
        await expect(
          service.loginStaffByPasscode({
            passcode: '1234',
            locationToken: counters[i % 3],
          }),
        ).rejects.toThrow(UnauthorizedException);
      }
      await expect(
        service.loginStaffByPasscode({
          passcode: '1234',
          locationToken: counters[0],
        }),
      ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    });
  });

  describe('password reset codes', () => {
    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({
        id: BigInt(99),
        active: true,
        role: Role.CUSTOMER,
      });
    });

    it('stores only a hash of the code', async () => {
      const forgot = await service.forgotCustomerPassword(
        { email: 'cust@example.com' },
        3,
      );
      const row = resetCodes.get('cust:3:cust@example.com')!;
      expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(row)).not.toContain(forgot.devOtp!);
    });

    it('keeps the wrong-guess count when a new code is requested', async () => {
      await service.forgotCustomerPassword({ email: 'cust@example.com' }, 3);
      for (let i = 0; i < 3; i++) {
        await expect(
          service.resetCustomerPassword(
            {
              email: 'cust@example.com',
              otp: '000000',
              newPassword: 'x123456',
            },
            3,
          ),
        ).rejects.toThrow();
      }
      await service.forgotCustomerPassword({ email: 'cust@example.com' }, 3);
      expect(resetCodes.get('cust:3:cust@example.com')!.attempts).toBe(3);
    });

    it('stops issuing codes after 3 requests in the window', async () => {
      for (let i = 0; i < 3; i++) {
        expect(
          (
            await service.forgotCustomerPassword(
              { email: 'cust@example.com' },
              3,
            )
          ).devOtp,
        ).toBeDefined();
      }
      expect(
        (await service.forgotCustomerPassword({ email: 'cust@example.com' }, 3))
          .devOtp,
      ).toBeUndefined();
    });

    it('never returns the code when NODE_ENV is not development or test', async () => {
      const previous = process.env.NODE_ENV;
      delete process.env.NODE_ENV;
      try {
        const res = await service.forgotCustomerPassword(
          { email: 'cust@example.com' },
          3,
        );
        expect(res).not.toHaveProperty('devOtp');
        expect(resetCodes.has('cust:3:cust@example.com')).toBe(true);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });
  });

  describe('reset code delivery', () => {
    it("emails a customer's code from the customer's store", async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: BigInt(99),
        active: true,
        role: Role.CUSTOMER,
      });
      mail.sendForStore.mockResolvedValue('store-mailbox');
      const res = await service.forgotCustomerPassword(
        { email: 'cust@example.com' },
        3,
      );
      expect(mail.sendForStore).toHaveBeenCalledWith(
        3,
        expect.objectContaining({
          to: 'cust@example.com',
          subject: `Your verification code: ${res.devOtp}`,
        }),
      );
    });

    it("emails a location's code from that location's store", async () => {
      prisma.storeSettings.findFirst.mockResolvedValue({
        id: BigInt(6),
        storeName: 'Banu',
      });
      await service.forgotAdminPassword({ email: 'pos.banu@store.in' });
      expect(mail.sendForStore).toHaveBeenCalledWith(
        6,
        expect.objectContaining({ to: 'pos.banu@store.in' }),
      );
    });
  });
});
