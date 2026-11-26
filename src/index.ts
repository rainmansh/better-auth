import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth";
import * as z from "zod";
import { readCustomerAccess } from "./access.ts";

export type { RainmanAccess, RainmanEntitlement } from "./access.ts";
export { rainmanOrganizationHooks } from "./organization.ts";

export type RainmanOptions = {
  /** Full URL of POST /access, such as https://example.com/api/rainman/access. */
  endpoint: string;
  secretKey: string;
};

export function rainmanAccess(options: RainmanOptions) {
  if (!options.endpoint.trim() || !options.secretKey.trim()) {
    throw new Error("Rainman needs an access endpoint and a secret key.");
  }

  return {
    id: "rainman",
    endpoints: {
      access: createAuthEndpoint(
        "/rainman/access",
        {
          method: "GET",
          use: [sessionMiddleware],
          query: z.object({
            entitlementId: z.union([z.string(), z.array(z.string())]).optional(),
            organizationId: z.string().optional(),
          }),
        },
        async (ctx) => {
          const raw = ctx.query?.entitlementId;
          const entitlementIds = (Array.isArray(raw) ? raw : raw ? [raw] : [])
            .map((id) => id.trim())
            .filter(Boolean);
          const session = ctx.context.session.session as { activeOrganizationId?: string | null };
          const requested = ctx.query?.organizationId?.trim() ?? "";
          const organizationId = requested || session.activeOrganizationId?.trim() || "";
          try {
            const access = await readCustomerAccess({
              endpoint: options.endpoint,
              secretKey: options.secretKey,
              userId: ctx.context.session.user.id,
              ...(organizationId ? { organizationId } : {}),
              ...(entitlementIds.length ? { entitlementIds } : {}),
            });
            return ctx.json(access);
          } catch (error) {
            const message = error instanceof Error ? error.message : "Could not read entitlements.";
            throw new APIError("BAD_GATEWAY", { message });
          }
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
