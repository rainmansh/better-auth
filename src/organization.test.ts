import assert from "node:assert/strict";
import test from "node:test";
import { rainmanOrganizationHooks, rainmanRole } from "./organization.ts";

test("organization hooks create the company and then add the member", async () => {
  const calls: { url: string; body: unknown; authorization: string | null }[] = [];
  const hooks = rainmanOrganizationHooks({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "rm_secret_dev_caffeine",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(url),
        body: JSON.parse(String(init?.body)),
        authorization: headers.get("authorization"),
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  await hooks.beforeAddMember({
    member: { userId: "ada", organizationId: "acme", role: "owner" },
    organization: { id: "acme", name: "Acme" },
  });

  assert.equal(calls[0]?.url, "http://localhost:9000/api/organizations");
  assert.equal(calls[0]?.authorization, "Bearer rm_secret_dev_caffeine");
  assert.deepEqual(calls[0]?.body, { id: "acme", name: "Acme", ownerId: "ada" });
  assert.equal(calls[1]?.url, "http://localhost:9000/api/organizations/members");
  assert.deepEqual(calls[1]?.body, { organizationId: "acme", userId: "ada", role: "owner" });
});

test("a seat rejection from Rainman stops the auth membership", async () => {
  const hooks = rainmanOrganizationHooks({
    endpoint: "http://localhost:9002/api/access",
    secretKey: "secret",
    fetch: (async (url: string | URL | Request) => {
      if (String(url).endsWith("/members")) {
        return new Response(JSON.stringify({ error: "This organization has no seats left." }), { status: 400 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  await assert.rejects(
    () =>
      hooks.beforeAddMember({
        member: { userId: "liam", organizationId: "acme", role: "member" },
        organization: { id: "acme", name: "Acme" },
      }),
    /no seats left/,
  );
});

test("a member joins an organization and does not become its owner", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const hooks = rainmanOrganizationHooks({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "secret",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  await hooks.beforeAddMember({
    member: { userId: "liam", organizationId: "acme", role: "member" },
    organization: { id: "acme", name: "Acme" },
  });
  await hooks.afterAcceptInvitation({
    member: { userId: "mia", organizationId: "acme", role: "admin" },
    organization: { id: "acme", name: "Acme" },
  });

  assert.deepEqual(
    calls.map((call) => call.body),
    [
      { organizationId: "acme", userId: "liam", role: "member" },
      { organizationId: "acme", userId: "mia", role: "admin" },
    ],
  );
});

test("creating an organization seats the creator", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const hooks = rainmanOrganizationHooks({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "secret",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  await hooks.afterCreateOrganization({
    organization: { id: "acme", name: "Acme" },
    user: { id: "ada" },
  });

  assert.deepEqual(calls, [
    {
      url: "http://localhost:9000/api/organizations",
      body: { id: "acme", name: "Acme", ownerId: "ada" },
    },
  ]);
});

test("renaming keeps the owner unless the editor is an owner", async () => {
  const calls: { url: string; body: unknown }[] = [];
  const hooks = rainmanOrganizationHooks({
    endpoint: "http://localhost:9000/api/access",
    secretKey: "secret",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch,
  });

  await hooks.afterUpdateOrganization({
    organization: { id: "acme", name: "Acme Inc" },
    user: { id: "liam" },
    member: { userId: "liam", organizationId: "acme", role: "admin" },
  });
  await hooks.afterUpdateOrganization({
    organization: { id: "acme", name: "Acme" },
    user: { id: "ada" },
    member: { userId: "ada", organizationId: "acme", role: "owner" },
  });

  assert.deepEqual(
    calls.map((call) => call.body),
    [
      { id: "acme", name: "Acme Inc" },
      { id: "acme", name: "Acme", ownerId: "ada" },
    ],
  );
});

test("known auth roles map onto Rainman roles", () => {
  assert.equal(rainmanRole("owner"), "owner");
  assert.equal(rainmanRole("admin,member"), "admin");
  assert.equal(rainmanRole("viewer"), "viewer");
  assert.equal(rainmanRole("billing"), "billing");
  assert.equal(rainmanRole("guest,billing"), "member");
});
