import useAuth from "./useAuth";

/**
 * Hook that provides permission and plan feature checkers.
 * Uses the permissions & plan_features arrays from the /me/ response.
 */
export default function useAccess() {
  const { user } = useAuth();

  const permissions = new Set(user?.permissions || []);
  const planFeatures = new Set(user?.plan_features || []);
  const isSystemOwner = user?.is_system_owner || false;
  const roleName = user?.role_name || "";
  const planName = user?.plan_name || "";
  const isTeamManager = roleName === "team_manager";

  // managed_team_ids: null = unrestricted (admin/owner), [] = none, [1,2] = specific
  const managedTeamIds = user?.managed_team_ids ?? [];
  const managedTeamIdSet = managedTeamIds === null ? null : new Set(managedTeamIds);

  /** Check if user has a specific permission */
  const hasPermission = (perm) => {
    if (isSystemOwner) return true;
    return permissions.has(perm);
  };

  /** Check if user's org plan includes a feature */
  const hasPlanFeature = (feature) => {
    if (isSystemOwner) return true;
    return planFeatures.has(feature);
  };

  /** Check both permission AND plan feature */
  const canAccess = (perm, feature) => {
    if (isSystemOwner) return true;
    const permOk = !perm || permissions.has(perm);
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
    isTeamManager,
    roleName,
    planName,
    managedTeamIds,
    hasPermission,
    hasPlanFeature,
    canAccess,
    canManageTeam,
  };
}
