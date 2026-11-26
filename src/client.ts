import type { BetterAuthClientPlugin } from "better-auth/client";
import type { rainmanAccess } from "./index.ts";

export function rainmanClient() {
  return {
    id: "rainman",
    $InferServerPlugin: {} as ReturnType<typeof rainmanAccess>,
  } satisfies BetterAuthClientPlugin;
}
