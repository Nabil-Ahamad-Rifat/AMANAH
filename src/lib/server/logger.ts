import "server-only";

import { randomUUID } from "node:crypto";
import { EnvironmentConfigurationError } from "@/lib/config/environment";

export function createRequestId(): string {
  return randomUUID();
}

export function logError(
  event: string,
  requestId: string,
  error: unknown,
): void {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  const invalidVariables =
    error instanceof EnvironmentConfigurationError
      ? error.invalidVariables
      : undefined;

  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      event,
      requestId,
      errorName,
      ...(invalidVariables ? { invalidVariables } : {}),
    }),
  );
}
