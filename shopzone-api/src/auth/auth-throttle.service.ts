import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { jwtSecret } from '../common/security/jwt-secret';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import {
  AttemptLimit,
  AttemptState,
  afterSuccess,
  takeAttempt,
} from './attempt-limit';

/** A code lives 10 minutes; 5 wrong guesses or 3 codes per 30 minutes per account, whichever comes first. */
const CODE_TTL_MS = 10 * 60_000;
const CODE_WINDOW_MS = 30 * 60_000;
const MAX_CODE_GUESSES = 5;
const MAX_CODES_PER_WINDOW = 3;

interface LockoutRow {
  failures: number;
  locked_until: Date | null;
  updated_at: Date;
}

/**
 * Sign-in lockouts and password-reset codes, kept in the database so they survive a restart and are shared by every
 * API instance. Every limit is reserved with a row lock or a conditional update before the answer is checked, so
 * parallel requests cannot get extra guesses. Reset codes are stored only as an HMAC and compared in constant time.
 */
@Injectable()
export class AuthThrottleService {
  constructor(
    private readonly prisma: PlatformPrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Counts a try against `key`; throws 429 while it is locked. Call before checking the password or PIN. */
  async takeAttempt(
    key: string,
    limit: AttemptLimit,
    message: string,
  ): Promise<void> {
    const decision = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // Creates the row or locks the existing one, so the read below always sees the latest count.
      await tx.$executeRaw`
        INSERT INTO auth_lockouts (\`key\`, failures, updated_at) VALUES (${key}, 0, ${now})
        ON DUPLICATE KEY UPDATE failures = failures`;
      const next = takeAttempt(
        await this.lockedState(tx, key, now),
        limit,
        now,
      );
      if (next.allowed) {
        await tx.authLockout.update({
          where: { key },
          data: { failures: next.failures, lockedUntil: next.lockedUntil },
        });
      }
      return next;
    });
    if (!decision.allowed) {
      throw new HttpException(
        `${message} Try again in ${Math.ceil(decision.retryAfterMs / 1000)}s.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** The answer was right: gives back the try taken for it (and only that one, see `afterSuccess`). */
  async releaseAttempt(key: string, limit: AttemptLimit): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const state = await this.lockedState(tx, key, new Date());
      await tx.authLockout.updateMany({
        where: { key },
        data: afterSuccess(state, limit),
      });
    });
  }

  private async lockedState(
    tx: Pick<PlatformPrismaService, '$queryRaw'>,
    key: string,
    now: Date,
  ): Promise<AttemptState> {
    const rows = await tx.$queryRaw<LockoutRow[]>`
      SELECT failures, locked_until, updated_at FROM auth_lockouts WHERE \`key\` = ${key} FOR UPDATE`;
    const row = rows.at(0);
    return {
      failures: Number(row?.failures ?? 0),
      lockedUntil: row?.locked_until ?? null,
      updatedAt: row?.updated_at ?? now,
    };
  }

  /**
   * A new 6-digit code for `key`, or `null` when the account has had too many codes or wrong guesses recently.
   * Asking for a new code never resets the wrong-guess count.
   */
  async issueResetCode(key: string): Promise<string | null> {
    const now = Date.now();
    const code = String(randomInt(100000, 1000000));
    const codeHash = this.hash(key, code);
    const expiresAt = new Date(now + CODE_TTL_MS);
    const windowFloor = new Date(now - CODE_WINDOW_MS);

    const renewed = await this.prisma.passwordResetCode.updateMany({
      where: {
        key,
        windowStart: { gt: windowFloor },
        issuedCount: { lt: MAX_CODES_PER_WINDOW },
        attempts: { lt: MAX_CODE_GUESSES },
      },
      data: { codeHash, expiresAt, issuedCount: { increment: 1 } },
    });
    if (renewed.count === 1) return code;

    const fresh = {
      codeHash,
      expiresAt,
      attempts: 0,
      issuedCount: 1,
      windowStart: new Date(now),
    };
    const restarted = await this.prisma.passwordResetCode.updateMany({
      where: { key, windowStart: { lte: windowFloor } },
      data: fresh,
    });
    if (restarted.count === 1) return code;

    // No row yet, or a row that has used up its window. `skipDuplicates` makes a simultaneous first request lose quietly.
    const created = await this.prisma.passwordResetCode.createMany({
      data: [{ key, ...fresh }],
      skipDuplicates: true,
    });
    return created.count === 1 ? code : null;
  }

  /**
   * Checks a code without using it up. The guess is counted first, in one conditional update, so at most
   * `MAX_CODE_GUESSES` codes are ever compared. A wrong, expired or exhausted code throws the same message.
   */
  async verifyResetCode(key: string, submitted: string): Promise<void> {
    const reserved = await this.prisma.passwordResetCode.updateMany({
      where: {
        key,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_CODE_GUESSES },
      },
      data: { attempts: { increment: 1 } },
    });
    const row =
      reserved.count === 1
        ? await this.prisma.passwordResetCode.findUnique({ where: { key } })
        : null;
    if (!row || !this.matches(row.codeHash, this.hash(key, submitted.trim())))
      throw this.invalidCode();
  }

  /** Checks the code and uses it up; of two simultaneous requests with the right code only one succeeds. */
  async consumeResetCode(key: string, submitted: string): Promise<void> {
    await this.verifyResetCode(key, submitted);
    const used = await this.prisma.passwordResetCode.deleteMany({
      where: { key, codeHash: this.hash(key, submitted.trim()) },
    });
    if (used.count !== 1) throw this.invalidCode();
  }

  private invalidCode(): BadRequestException {
    return new BadRequestException('Invalid or expired OTP');
  }

  private matches(expectedHex: string, givenHex: string): boolean {
    const expected = Buffer.from(expectedHex, 'hex');
    const given = Buffer.from(givenHex, 'hex');
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private hash(key: string, code: string): string {
    return createHmac('sha256', `${jwtSecret(this.config)}:reset-codes`)
      .update(`${key}:${code}`)
      .digest('hex');
  }
}
