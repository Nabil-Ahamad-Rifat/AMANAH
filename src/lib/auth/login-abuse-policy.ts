export const loginFailureWindowMs = 15 * 60 * 1000;
export const loginFailureLockoutMs = 15 * 60 * 1000;
export const loginFailureMaxAttempts = 5;

export type LoginFailureState = {
  failedAttempts: number;
  windowStartedAt: Date | null;
  lockedUntil: Date | null;
};

export function getNextLoginFailureState(
  state: LoginFailureState | null,
  now: Date,
): LoginFailureState {
  const windowStartedAt =
    state?.windowStartedAt &&
    now.getTime() - state.windowStartedAt.getTime() < loginFailureWindowMs
      ? state.windowStartedAt
      : now;
  const failedAttempts =
    state?.windowStartedAt &&
    now.getTime() - state.windowStartedAt.getTime() < loginFailureWindowMs
      ? state.failedAttempts + 1
      : 1;

  return {
    failedAttempts,
    windowStartedAt,
    lockedUntil:
      failedAttempts >= loginFailureMaxAttempts
        ? new Date(now.getTime() + loginFailureLockoutMs)
        : null,
  };
}

export function isLoginFailureLocked(
  state: LoginFailureState | null,
  now: Date,
): boolean {
  return (
    state?.lockedUntil instanceof Date &&
    state.lockedUntil.getTime() > now.getTime()
  );
}
