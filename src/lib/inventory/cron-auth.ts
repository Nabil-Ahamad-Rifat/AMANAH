import { timingSafeEqual } from "node:crypto";

export function isAuthorizedInventoryCronRequest(
  authorizationHeader: string | null,
  secret: string | undefined,
): boolean {
  if (!authorizationHeader || !secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(authorizationHeader);
  return (
    expected.length === supplied.length && timingSafeEqual(expected, supplied)
  );
}
