import type { PortalUser } from "@/app/(portal)/context";

export function getRoleRank(
  roleName?: string | null,
  permissions?: Record<string, boolean> | null
): number {
  const perms = permissions || {};
  const name = (roleName || "").trim().toLowerCase();

  if (
    perms.admin_manager ||
    ["super admin", "superadmin", "admin", "administrator"].includes(name)
  ) {
    return 100;
  }
  if (/\b(ceo|md|chief executive|managing director)\b/.test(name)) {
    return 90;
  }
  if (perms.director || /\b(ed|executive director|director)\b/.test(name)) {
    return 80;
  }
  if (
    perms.human_resources ||
    perms.head_of_department ||
    perms.can_manage_accounts
  ) {
    return 60;
  }
  if (
    perms.approve_payments ||
    perms.payment_authorization ||
    perms.can_manage_estates ||
    perms.can_manage_cms
  ) {
    return 40;
  }
  return roleName ? 20 : 0;
}

export function getRankLabel(rank: number): string {
  if (rank >= 100) return "Rank 100 · Super Admin";
  if (rank >= 90) return "Rank 90 · CEO / MD";
  if (rank >= 80) return "Rank 80 · Executive / ED";
  if (rank >= 60) return "Rank 60 · HR / Dept Head";
  if (rank >= 40) return "Rank 40 · Operations";
  return "Rank 20 · Staff";
}

export function hasUserPermission(
  user: PortalUser | null | undefined,
  ...requiredKeys: string[]
): boolean {
  if (!user) return false;
  const perms = user.permissions || {};
  const rank = getRoleRank(user.role_name, perms);
  if (rank >= 100) return true;
  if (
    rank >= 80 &&
    requiredKeys.some((k) => k === "director" || k === "can_manage_accounts")
  ) {
    return true;
  }
  if (requiredKeys.length === 0) return true;
  return requiredKeys.some((k) => Boolean(perms[k]));
}

export function canManageAccount(
  actor: PortalUser | null | undefined,
  targetRoleName?: string | null,
  targetPerms?: Record<string, boolean> | null,
  targetUserId?: string
): boolean {
  if (!actor) return false;
  if (
    !hasUserPermission(
      actor,
      "admin_manager",
      "director",
      "human_resources",
      "can_manage_accounts"
    )
  ) {
    return false;
  }
  if (targetUserId && targetUserId === actor.id) {
    return false;
  }
  const actorRank = getRoleRank(actor.role_name, actor.permissions);
  const targetRank = getRoleRank(targetRoleName, targetPerms);
  if (targetRank >= 100 && actorRank < 100) return false;
  return actorRank >= targetRank;
}
