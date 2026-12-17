import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  calculateContactRetention,
  isContactRetentionDue,
} from "./contact-retention";

describe("order contact retention", () => {
  it("uses one year for ordinary closure", () => {
    const schedule = calculateContactRetention(
      "ordinary",
      new Date("2026-01-01T00:00:00.000Z"),
    );
    expect(schedule.retentionClass).toBe("ordinary");
    expect(schedule.retentionUntil.toISOString()).toBe(
      "2027-01-01T00:00:00.000Z",
    );
  });

  it("uses five years for returned or rejected closure", () => {
    const returned = calculateContactRetention(
      "returned",
      new Date("2026-01-01T00:00:00.000Z"),
    );
    const rejected = calculateContactRetention(
      "rejected",
      new Date("2026-01-01T00:00:00.000Z"),
    );
    expect(returned.retentionUntil.toISOString()).toBe(
      "2031-01-01T00:00:00.000Z",
    );
    expect(rejected.retentionUntil).toEqual(returned.retentionUntil);
  });

  it("rejects invalid dates and determines due records", () => {
    expect(() =>
      calculateContactRetention("ordinary", new Date(Number.NaN)),
    ).toThrow();
    expect(
      isContactRetentionDue(
        new Date("2026-01-01T00:00:00.000Z"),
        new Date("2026-01-02T00:00:00.000Z"),
      ),
    ).toBe(true);
  });
});
