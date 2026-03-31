import { Navigate, useLocation } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";

/**
 * Wraps routes that require authentication.
 * Supports:
 *   - roles: legacy role-name array check
 *   - permission: RBAC permission codename
 *   - feature: plan feature codename
 *   - ownerOnly: restrict to system owners
 */
export default function ProtectedRoute({ children, roles, hideRoles, permission, feature, ownerOnly }) {
  const { user, loading } = useAuth();
  const { hasPermission, hasPlanFeature, isSystemOwner } = useAccess();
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

  // Permission check
  if (permission && !hasPermission(permission)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  // Plan feature check — redirect to subscription page with context
  if (feature && !hasPlanFeature(feature)) {
    return <Navigate to="/app/subscription" replace state={{ lockedFeature: feature }} />;
  }

  // Legacy role check (backward compat) — system owners bypass
  if (roles && !isSystemOwner && !roles.includes(user.role_name || user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  // Block specific roles — system owners bypass
  if (hideRoles && !isSystemOwner && hideRoles.includes(user.role_name || user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}
