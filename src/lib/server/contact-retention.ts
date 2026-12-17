import "server-only";

export type OrderClosureClass = "ordinary" | "returned" | "rejected";

export interface RetentionSchedule {
  retentionClass: "ordinary" | "returned-or-rejected";
  retentionUntil: Date;
}

export function addUtcCalendarYears(date: Date, years: number): Date {
  if (!Number.isInteger(years) || years < 0) {
    throw new Error("Retention year count is invalid");
  }

  const result = new Date(date.getTime());
  const month = result.getUTCMonth();
  const day = result.getUTCDate();
  result.setUTCFullYear(result.getUTCFullYear() + years);
  if (result.getUTCMonth() !== month) {
    result.setUTCDate(0);
  } else if (result.getUTCDate() !== day) {
    result.setUTCDate(day);
  }
  return result;
}

export function calculateContactRetention(
  closureClass: OrderClosureClass,
  terminalClosureTimestamp: Date,
): RetentionSchedule {
  if (Number.isNaN(terminalClosureTimestamp.getTime())) {
    throw new Error("Terminal closure timestamp is invalid");
  }

  const returnedOrRejected =
    closureClass === "returned" || closureClass === "rejected";
  const retentionUntil = addUtcCalendarYears(
    terminalClosureTimestamp,
    returnedOrRejected ? 5 : 1,
  );
  return {
    retentionClass: returnedOrRejected ? "returned-or-rejected" : "ordinary",
    retentionUntil,
  };
}

export function isContactRetentionDue(
  retentionUntil: Date,
  now: Date = new Date(),
): boolean {
  if (Number.isNaN(retentionUntil.getTime()) || Number.isNaN(now.getTime())) {
    throw new Error("Retention dates are invalid");
  }
  return retentionUntil.getTime() <= now.getTime();
}
