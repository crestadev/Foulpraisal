import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import { SubscriptionGateModal } from "./ui";

// Pages accessible by non-admin users even on free/expired plan
const FREE_NON_ADMIN_PATHS = [
  "/app/dashboard",
  "/app/teams",
  "/app/contact",
  "/app/settings",
  "/app/support-inbox",
  "/app/request-history",
  "/app/verification",
  "/app/subscription-required",
  "/app/matches",
  "/app/live-mode",
];

/**
 * Wraps routes that require authentication.
 * Supports:
 *   - roles: role-name array check
 *   - permission: RBAC permission codename
 *   - feature: plan feature codename
 *   - ownerOnly: restrict to system owners
 *   - hideRoles: block specific roles
 */
export default function ProtectedRoute({ children, roles, hideRoles, permission, feature, ownerOnly }) {
  const { user, loading } = useAuth();
  const { hasPermission, hasPlanFeature, isSystemOwner, roleName, isPremium, isOrgAdmin } = useAccess();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  // Organization suspended — redirect non-owners to suspension page
  if (
    !isSystemOwner &&
    user.organization_is_active === false
  ) {
    return <Navigate to="/organization-suspended" replace />;
  }

  // Organization restricted (unverified) — redirect to verification gate
  // Allow access to settings, contact, and the verification page itself
  if (
    !ownerOnly &&
    !isSystemOwner &&
    user.organization_access_status === "restricted"
  ) {
    const allowedPaths = ["/app/verification", "/app/settings", "/app/contact", "/app/request-history"];
    const currentPath = location.pathname;
    const isAllowed = allowedPaths.some((p) => currentPath.startsWith(p));
    if (!isAllowed) {
      return <Navigate to="/app/verification" replace />;
    }
  }

  // Owner-only routes
  if (ownerOnly && !isSystemOwner) {
    return <Navigate to="/app/dashboard" replace />;
  }

  // System owners are not org members — redirect to owner portal
  if (!ownerOnly && isSystemOwner) {
    return <Navigate to="/owner" replace />;
  }

  // Non-admin users on free/expired plan — block most pages
  if (!isSystemOwner && !isOrgAdmin && !isPremium) {
    const currentPath = location.pathname;
    const isFreePath = FREE_NON_ADMIN_PATHS.some((p) => currentPath.startsWith(p));
    if (!isFreePath) {
      return <Navigate to="/app/subscription-required" replace />;
    }
  }

  // Permission check
  if (permission && !hasPermission(permission)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  // Plan feature check — show gate modal instead of redirecting
  if (feature && !hasPlanFeature(feature)) {
    return (
      <FeatureGateOverlay feature={feature} isOrgAdmin={isOrgAdmin}>
        {children}
      </FeatureGateOverlay>
    );
  }

  // Role check — system owners bypass.
  if (roles && !isSystemOwner && !roles.includes(roleName)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  // Block specific roles — system owners bypass
  if (hideRoles && !isSystemOwner && hideRoles.includes(roleName)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}

/* Shows children with a SubscriptionGateModal overlay that auto-opens */
const FEATURE_LABELS = {
  create_fixture: "Create Fixture",
  watch_live: "Watch Live",
  live_control_full: "Live Control",
  rerun_analysis: "Re-run Analysis",
  public_visibility: "Public Visibility",
  assignments_full: "Assignments",
  publishing_full: "Publishing",
  member_management: "Member Management",
};

function FeatureGateOverlay({ feature, isOrgAdmin, children }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const label = FEATURE_LABELS[feature] || feature.replace(/_/g, " ");

  return (
    <>
      {children}
      <SubscriptionGateModal
        open={open}
        featureName={label}
        close={() => { setOpen(false); navigate(-1); }}
        confirm={() => { setOpen(false); navigate("/app/subscription"); }}
        isOrgAdmin={isOrgAdmin}
      />
    </>
  );
}
