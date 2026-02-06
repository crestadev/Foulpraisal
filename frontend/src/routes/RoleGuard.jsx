import { Navigate } from "react-router-dom";
import { useAuth } from "../components/AuthProvider";

export default function RoleGuard({ allow, children }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="p-6">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;

  if (allow && !allow.includes(user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return children;
}
