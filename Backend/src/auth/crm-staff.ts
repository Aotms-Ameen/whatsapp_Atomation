/**
 * Who a CRM account is, in this platform's terms.
 *
 * AOTMS staff sign in with their CRM email and password. The CRM is the only
 * judge of that password; what comes back here is its profile of the person,
 * and this file decides whether that profile may open AOTMS's workspace and
 * with which role. Kept free of Nest and of the network so it can be tested
 * on its own.
 */

/** The fields of the CRM's `GET /api/auth/me` profile that this file reads. */
export interface CrmProfile {
  email?: unknown;
  name?: unknown;
  displayName?: unknown;
  role?: unknown;
  accessProfile?: unknown;
  department?: unknown;
  designation?: unknown;
  isActive?: unknown;
  approvalStatus?: unknown;
  /** Set on a client business's people. AOTMS's own staff have none. */
  clientAccount?: unknown;
  /** Which AOTMS products the CRM lets this person open (My Team → Module Permissions). */
  productAccess?: { whatsapp?: unknown } | null;
}

export type StaffRole = "ADMIN" | "MANAGER" | "AGENT";

export type StaffVerdict =
  | {
      ok: true;
      email: string;
      fullName: string | null;
      designation: string | null;
      role: StaffRole;
    }
  | { ok: false; reason: "no-email" | "inactive" | "client-account" | "no-access" };

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

/**
 * CRM role to workspace role. A CRM admin administers the workspace, a CRM
 * manager manages it, everyone else works the inbox. Never OWNER: ownership is
 * granted on the Team screen by a person, not by a sign-in.
 */
export function workspaceRoleFor(crmRole: unknown): StaffRole {
  switch (text(crmRole)?.toLowerCase()) {
    case "admin":
      return "ADMIN";
    case "manager":
      return "MANAGER";
    default:
      return "AGENT";
  }
}

/**
 * Mirrors the CRM's own sign-in rule (an admin always; anyone else once
 * approved and active), then adds the one this platform needs: a client
 * business's CRM user is not AOTMS staff and does not get AOTMS's workspace.
 */
export function judgeCrmProfile(profile: CrmProfile | null | undefined): StaffVerdict {
  const email = text(profile?.email)?.toLowerCase();
  if (!profile || !email) return { ok: false, reason: "no-email" };

  const isAdmin = text(profile.role)?.toLowerCase() === "admin";
  const status = text(profile.approvalStatus)?.toLowerCase();
  if (!isAdmin && (profile.isActive === false || status === "pending" || status === "rejected")) {
    return { ok: false, reason: "inactive" };
  }

  if (profile.clientAccount !== null && profile.clientAccount !== undefined && profile.clientAccount !== "") {
    return { ok: false, reason: "client-account" };
  }

  // Admin and Managers, or staff with WhatsApp ticked in the CRM. A CRM that does
  // not send the answer yet is read strictly: by role alone.
  const role = text(profile.role)?.toLowerCase();
  const allowed = profile.productAccess
    ? profile.productAccess.whatsapp === true
    : role === "admin" || role === "manager" || text(profile.accessProfile) === "admin";
  if (!allowed) return { ok: false, reason: "no-access" };

  return {
    ok: true,
    email,
    fullName: text(profile.displayName) ?? text(profile.name),
    designation: text(profile.designation) ?? text(profile.department),
    role: workspaceRoleFor(profile.role),
  };
}
