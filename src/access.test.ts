import assert from "node:assert/strict";
import test from "node:test";
import { readCustomerAccess } from "./access.ts";

test("readCustomerAccess sends the signed-in user and the requested keys", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const access = await readCustomerAccess({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "rm_secret_dev_caffeine",
    userId: "ada",
    entitlementIds: ["seats", "support"],
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(
        JSON.stringify({
          customerId: "ada",
          organizationId: null,
          entitlements: ["seats", "support"],
          access: [
            { id: "seats", type: "number", value: 8, expiresAt: null },
            { id: "support", type: "enum", value: "email", expiresAt: null },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch,
  });

  assert.equal(calls[0]?.url, "http://localhost:9000/api/access");
  assert.equal(calls[0]?.init?.method, "POST");
  const headers = new Headers(calls[0]?.init?.headers);
  assert.equal(headers.get("authorization"), "Bearer rm_secret_dev_caffeine");
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    customerId: "ada",
    entitlementIds: ["seats", "support"],
  });
  assert.equal(access.customerId, "ada");
  assert.equal(access.access.find((item) => item.id === "seats")?.value, 8);
  assert.equal(access.access.find((item) => item.id === "support")?.value, "email");
});

test("a member read sends the person and the organization", async () => {
  const calls: { init?: RequestInit }[] = [];
  await readCustomerAccess({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "rm_secret_dev",
    userId: "liam",
    organizationId: "acme",
    fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
      calls.push({ init });
      return new Response(
        JSON.stringify({
          customerId: "acme",
          userId: "liam",
          organizationId: "acme",
          role: "member",
          seated: true,
          entitlements: [],
          access: [],
        }),
        { status: 200 },
      );
    }) as typeof fetch,
  });
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    userId: "liam",
    organizationId: "acme",
  });
});

test("readCustomerAccess surfaces a Rainman error", async () => {
  await assert.rejects(
    () =>
      readCustomerAccess({
        endpoint: "http://localhost:9000/api/access",
        secretKey: "rm_secret_dev_caffeine",
        userId: "ada",
        fetch: (async () =>
          new Response(JSON.stringify({ error: "Unknown project key." }), { status: 401 })) as typeof fetch,
      }),
    /Unknown project key/,
  );
});
