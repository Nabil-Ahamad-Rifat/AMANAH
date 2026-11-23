import "server-only";

import {
  parseServerEnvironment,
  type ServerEnvironment,
} from "@/lib/config/environment";

let serverEnvironment: ServerEnvironment | undefined;

export function getServerEnvironment(): ServerEnvironment {
  if (!serverEnvironment) {
    serverEnvironment = parseServerEnvironment(process.env);
  }

  return serverEnvironment;
}
