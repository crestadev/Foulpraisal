import { Navigate } from "react-router-dom";
import { useAuth } from "../components/AuthProvider";

export default function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="p-6">Loading...</div>;
  if (user) return <Navigate to="/app/dashboard" replace />;

  return children;
}
