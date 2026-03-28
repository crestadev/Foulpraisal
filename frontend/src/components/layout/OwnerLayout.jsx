import { Outlet } from "react-router-dom";
import OwnerSidebar from "./OwnerSidebar";

export default function OwnerLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-100 dark:bg-slate-900">
      <OwnerSidebar />
      <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable] bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.04),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(14,165,233,0.06),transparent_30%)] dark:bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.03),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(14,165,233,0.04),transparent_30%)]">
        <Outlet />
      </main>
    </div>
  );
}
