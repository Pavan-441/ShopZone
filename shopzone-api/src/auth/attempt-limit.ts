/** How many tries a key (an account, a counter device, a store's PINs) gets before it is locked for a while. */
export interface AttemptLimit {
  readonly max: number;
  /** Tries older than this no longer count. */
  readonly windowMs: number;
  readonly lockMs: number;
}

export interface AttemptState {
  readonly failures: number;
  readonly lockedUntil: Date | null;
  readonly updatedAt: Date;
}

export type AttemptDecision =
  | { readonly allowed: false; readonly retryAfterMs: number }
  | {
      readonly allowed: true;
      readonly failures: number;
      readonly lockedUntil: Date | null;
    };

/**
 * Counts a try BEFORE the password or PIN is checked, so simultaneous requests cannot all read the same low count. The
 * try that reaches `max` is still checked but locks the key for the ones after it; a correct answer gives its own try
 * back (`afterSuccess`).
 */
export function takeAttempt(
  state: AttemptState,
  limit: AttemptLimit,
  now: Date,
): AttemptDecision {
  const lockLeft = (state.lockedUntil?.getTime() ?? 0) - now.getTime();
  if (lockLeft > 0) return { allowed: false, retryAfterMs: lockLeft };
  const stale =
    state.lockedUntil !== null ||
    now.getTime() - state.updatedAt.getTime() > limit.windowMs;
  const failures = (stale ? 0 : state.failures) + 1;
  return {
    allowed: true,
    failures,
    lockedUntil:
      failures >= limit.max ? new Date(now.getTime() + limit.lockMs) : null,
  };
}

/**
 * A correct answer gives back only its own try. It never clears the count: otherwise someone who knows one valid answer
 * (their own PIN, or an account they made with the same email) could keep resetting it while guessing another's.
 */
export function afterSuccess(
  state: Pick<AttemptState, 'failures' | 'lockedUntil'>,
  limit: AttemptLimit,
): Pick<AttemptState, 'failures' | 'lockedUntil'> {
  const failures = Math.max(0, state.failures - 1);
  return {
    failures,
    lockedUntil: failures < limit.max ? null : state.lockedUntil,
  };
}
