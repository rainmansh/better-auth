export type RainmanEntitlement = {
  id: string;
  type: "boolean" | "number" | "enum";
  value: number | string | null;
  expiresAt: string | null;
};

export type RainmanAccess = {
  customerId: string;
  userId?: string;
  organizationId: string | null;
  role: string | null;
  seated: boolean | null;
  entitlements: string[];
  access: RainmanEntitlement[];
};

export async function readCustomerAccess(options: {
  endpoint: string;
  secretKey: string;
  userId: string;
  organizationId?: string | null;
  entitlementIds?: string[];
  fetch?: typeof fetch;
}): Promise<RainmanAccess> {
  const request = options.fetch ?? fetch;
  const response = await request(options.endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${options.secretKey}`,
    },
    body: JSON.stringify({
      ...(options.organizationId
        ? { userId: options.userId, organizationId: options.organizationId }
        : { customerId: options.userId }),
      ...(options.entitlementIds ? { entitlementIds: options.entitlementIds } : {}),
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | (RainmanAccess & { error?: string })
    | null;
  if (!response.ok) {
    throw new Error(payload?.error ?? `Rainman access failed (${response.status}).`);
  }
  if (!payload || !Array.isArray(payload.access) || !Array.isArray(payload.entitlements)) {
    throw new Error("Rainman returned an unreadable access response.");
  }
  return {
    customerId: payload.customerId,
    ...(payload.userId ? { userId: payload.userId } : {}),
    organizationId: payload.organizationId ?? null,
    role: payload.role ?? null,
    seated: payload.seated ?? null,
    entitlements: payload.entitlements,
    access: payload.access,
  };
}
