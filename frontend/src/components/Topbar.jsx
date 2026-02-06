import { useAuth } from "./AuthProvider";

export default function Topbar({ title }) {
  const { user } = useAuth();

  return (
    <div className="h-16 bg-white border-b flex items-center justify-between px-8">
      <div className="text-lg font-medium">{title}</div>

      <div className="flex items-center gap-3">
        <div className="text-xs text-gray-500 hidden md:block">
          {user?.organisation?.name} • {user?.role}
        </div>
        <div className="h-9 w-9 rounded-full border grid place-items-center text-sm font-semibold">
          {user?.username?.[0]?.toUpperCase() || "U"}
        </div>
      </div>
    </div>
  );
}
