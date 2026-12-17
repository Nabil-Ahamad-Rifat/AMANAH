export const MAX_MUTATION_BODY_BYTES = 1_048_576;

export type MutationRequestPolicyResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: "method" | "origin" | "content_type" | "body_size";
    };

export function evaluateMutationRequestPolicy(input: {
  method: string;
  origin: string | null;
  appOrigin: string | undefined;
  contentType: string | null;
  contentLength: number | null;
  maxBodyBytes?: number;
}): MutationRequestPolicyResult {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(input.method)) {
    return { allowed: false, reason: "method" };
  }

  if (input.origin) {
    let allowedOrigin: string | undefined;
    let requestOrigin: string | undefined;
    try {
      allowedOrigin = input.appOrigin
        ? new URL(input.appOrigin).origin
        : undefined;
      requestOrigin = new URL(input.origin).origin;
    } catch {
      allowedOrigin = undefined;
      requestOrigin = undefined;
    }
    if (!allowedOrigin || requestOrigin !== allowedOrigin) {
      return { allowed: false, reason: "origin" };
    }
  }

  if (input.contentType) {
    const contentType = input.contentType.toLowerCase();
    if (
      !contentType.startsWith("application/json") &&
      !contentType.startsWith("application/x-www-form-urlencoded") &&
      !contentType.startsWith("multipart/form-data")
    ) {
      return { allowed: false, reason: "content_type" };
    }
  }

  if (
    input.contentLength !== null &&
    input.contentLength > (input.maxBodyBytes ?? MAX_MUTATION_BODY_BYTES)
  ) {
    return { allowed: false, reason: "body_size" };
  }

  return { allowed: true };
}
