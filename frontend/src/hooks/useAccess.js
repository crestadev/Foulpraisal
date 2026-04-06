import useAuth from "./useAuth";
import { ROLES, UNRESTRICTED_ROLES } from "../config/roles";

/**
 * Hook that provides permission, role, and plan feature checkers.
 * Uses the permissions, plan_features, and role arrays from the /me/ response.
 */
export default function useAccess() {
  const { user } = useAuth();

  const permissions = new Set(user?.permissions || []);
  const planFeatures = new Set(user?.plan_features || []);
  const isSystemOwner = user?.is_system_owner || false;
  const roleName = user?.role_name || user?.role || "";
  const planName = user?.plan_name || "";
  const isPremium = user?.is_premium || false;
  const subscriptionStatus = user?.subscription_status || null;

  // Role booleans
  const isOrgAdmin = roleName === ROLES.ORG_ADMIN;
  const isCompetitionManager = roleName === ROLES.COMPETITION_MANAGER;
  const isTeamManager = roleName === ROLES.TEAM_MANAGER;
  const isReferee = roleName === ROLES.REFEREE;
  const isAnalyst = roleName === ROLES.ANALYST;

  /** Unrestricted = can see all org matches (admin, CM, owner). */
  const isUnrestricted = isSystemOwner || UNRESTRICTED_ROLES.includes(roleName);

  // managed_team_ids: null = unrestricted (admin/owner), [] = none, [1,2] = specific
  const managedTeamIds = user?.managed_team_ids ?? [];
  const managedTeamIdSet = managedTeamIds === null ? null : new Set(managedTeamIds);

  // assigned_match_ids: null = unrestricted, [] = none, [1,2] = specific
  const assignedMatchIds = user?.assigned_match_ids ?? [];
  const assignedMatchIdSet = assignedMatchIds === null ? null : new Set(assignedMatchIds);

  /** Check if user has a specific permission.
   *  Supports both exact ("matches.view:any") and unscoped ("matches.view")
   *  checks — an unscoped check matches any scoped variant. */
  const hasPermission = (perm) => {
    if (isSystemOwner) return true;
    if (permissions.has(perm)) return true;
    // If the check has no scope suffix, match any scoped variant
    if (!perm.includes(":")) {
      const prefix = perm + ":";
      for (const p of permissions) {
        if (p.startsWith(prefix)) return true;
      }
    }
    return false;
  };

  /** Check if user's org plan includes a feature */
  const hasPlanFeature = (feature) => {
    if (isSystemOwner) return true;
    return planFeatures.has(feature);
  };

  /** Check both permission AND plan feature */
  const canAccess = (perm, feature) => {
    if (isSystemOwner) return true;
    const permOk = !perm || hasPermission(perm);
    const featOk = !feature || planFeatures.has(feature);
    return permOk && featOk;
  };

  /** Check if user can manage a specific team (by team ID) */
  const canManageTeam = (teamId) => {
    if (isSystemOwner) return true;
    if (managedTeamIdSet === null) return true; // unrestricted (admin)
    return managedTeamIdSet.has(teamId);
  };

  return {
    permissions,
    planFeatures,
    isSystemOwner,
    roleName,
    planName,
    isPremium,
    subscriptionStatus,
    managedTeamIds,
    // V2 role booleans
    isOrgAdmin,
    isCompetitionManager,
    isTeamManager,
    isReferee,
    isAnalyst,
    isUnrestricted,
    // Assignment-based access
    assignedMatchIds,
    canAccessMatch: (matchId) => {
      if (isSystemOwner || isUnrestricted) return true;
      if (assignedMatchIdSet === null) return true;
      return assignedMatchIdSet.has(matchId);
    },
    // Helpers
    hasPermission,
    hasPlanFeature,
    canAccess,
    canManageTeam,
  };
}
