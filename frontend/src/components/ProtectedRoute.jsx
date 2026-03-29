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
    const allowedPaths = ["/verification", "/settings", "/contact", "/request-history"];
    const currentPath = location.pathname;
    const isAllowed = allowedPaths.some((p) => currentPath.startsWith(p));
    if (!isAllowed) {
      return <Navigate to="/verification" replace />;
    }
  }

  // Owner-only routes
  if (ownerOnly && !isSystemOwner) {
    return <Navigate to="/dashboard" replace />;
  }

  // System owners should not see the org workspace shell — redirect to owner portal
  if (!ownerOnly && isSystemOwner) {
    return <Navigate to="/owner" replace />;
  }

  // Permission check
  if (permission && !hasPermission(permission)) {
    return <Navigate to="/dashboard" replace />;
  }

  // Plan feature check — redirect to subscription page with context
  if (feature && !hasPlanFeature(feature)) {
    return <Navigate to="/subscription" replace state={{ lockedFeature: feature }} />;
  }

  // Legacy role check (backward compat)
  if (roles && !roles.includes(user.role_name || user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  // Block specific roles
  if (hideRoles && hideRoles.includes(user.role_name || user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
