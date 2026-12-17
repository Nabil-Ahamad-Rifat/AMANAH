import { describe, expect, it } from "vitest";
import {
  getNextLoginFailureState,
  isLoginFailureLocked,
  loginFailureLockoutMs,
  loginFailureMaxAttempts,
  loginFailureWindowMs,
} from "./login-abuse-policy";

describe("login abuse policy", () => {
  it("locks at the configured attempt threshold", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    let state = getNextLoginFailureState(null, now);

    for (let attempt = 2; attempt <= loginFailureMaxAttempts; attempt++) {
      state = getNextLoginFailureState(
        state,
        new Date(now.getTime() + attempt),
      );
    }

    expect(state.failedAttempts).toBe(loginFailureMaxAttempts);
    expect(state.lockedUntil?.getTime()).toBe(
      now.getTime() + loginFailureMaxAttempts + loginFailureLockoutMs,
    );
  });

  it("starts a fresh window after expiration and unlocks after lock expiry", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    const locked = getNextLoginFailureState(
      {
        failedAttempts: loginFailureMaxAttempts - 1,
        windowStartedAt: now,
        lockedUntil: null,
      },
      now,
    );
    expect(isLoginFailureLocked(locked, now)).toBe(true);

    const afterLock = new Date(locked.lockedUntil!.getTime() + 1);
    expect(isLoginFailureLocked(locked, afterLock)).toBe(false);

    const fresh = getNextLoginFailureState(
      locked,
      new Date(now.getTime() + loginFailureWindowMs + 1),
    );
    expect(fresh.failedAttempts).toBe(1);
    expect(fresh.lockedUntil).toBeNull();
  });
});
