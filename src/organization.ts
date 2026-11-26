import { APIError } from "better-auth/api";

/**
 * Copies a Better Auth organization into Rainman when that company is the customer.
 * The app chooses the members. These hooks do not store any other relationship.
 */

export type RainmanOrganizationHooksOptions = {
  /** The same access URL passed to `rainmanAccess()`, such as https://example.com/api/rainman/access. */
  endpoint: string;
  secretKey: string;
  fetch?: typeof fetch;
};

type OrganizationRecord = { id: string; name: string };
type MemberRecord = { userId: string; organizationId: string; role: string };
type UserRecord = { id: string };

export function rainmanOrganizationHooks(options: RainmanOrganizationHooksOptions) {
  if (!options.endpoint.trim() || !options.secretKey.trim()) {
    throw new Error("Rainman organization sync needs the access endpoint and a secret key.");
  }
  const request = options.fetch ?? fetch;
  const base = options.endpoint.replace(/\/access\/?$/, "");

  async function post(path: string, body: unknown) {
    const response = await request(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${options.secretKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new APIError("BAD_REQUEST", {
        message: payload?.error ?? "Rainman could not update the organization.",
      });
    }
  }

  // Better Auth adds the creator in beforeAddMember, before afterCreateOrganization.
  // An owner can open the organization. Anyone else only joins one that already exists.
  async function syncMember(organization: OrganizationRecord, member: MemberRecord) {
    const role = rainmanRole(member.role);
    if (role === "owner") {
      await post("/organizations", {
        id: organization.id,
        name: organization.name,
        ownerId: member.userId,
      });
    }
    await post("/organizations/members", {
      organizationId: member.organizationId,
      userId: member.userId,
      role,
    });
  }

  return {
    afterCreateOrganization: async ({
      organization,
      user,
    }: {
      organization: OrganizationRecord;
      user: UserRecord;
    }) => {
      await post("/organizations", {
        id: organization.id,
        name: organization.name,
        ownerId: user.id,
      });
    },
    beforeAddMember: async ({ member, organization }: { member: MemberRecord; organization: OrganizationRecord }) => {
      await syncMember(organization, member);
    },
    afterAcceptInvitation: async ({
      member,
      organization,
    }: {
      member: MemberRecord;
      organization: OrganizationRecord;
    }) => {
      await syncMember(organization, member);
    },
    beforeUpdateMemberRole: async ({ member, newRole }: { member: MemberRecord; newRole: string }) => {
      await post("/organizations/members", {
        organizationId: member.organizationId,
        userId: member.userId,
        role: rainmanRole(newRole),
      });
    },
    beforeRemoveMember: async ({ member }: { member: MemberRecord }) => {
      await post("/organizations/members/remove", {
        organizationId: member.organizationId,
        userId: member.userId,
      });
    },
    afterUpdateOrganization: async ({
      organization,
      user,
      member,
    }: {
      organization: OrganizationRecord | null;
      user: UserRecord;
      member?: MemberRecord;
    }) => {
      if (!organization) return;
      if (member && rainmanRole(member.role) === "owner") {
        await post("/organizations", {
          id: organization.id,
          name: organization.name,
          ownerId: member.userId || user.id,
        });
        return;
      }
      await post("/organizations", {
        id: organization.id,
        name: organization.name,
      });
    },
    afterDeleteOrganization: async ({ organization }: { organization: OrganizationRecord }) => {
      await post("/organizations/members/clear", { organizationId: organization.id });
    },
  };
}

export function rainmanRole(role: string) {
  const parts = role
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (parts.includes("owner")) return "owner";
  if (parts.includes("admin")) return "admin";
  const only = parts[0];
  if (parts.length === 1 && only) return only;
  return "member";
}
