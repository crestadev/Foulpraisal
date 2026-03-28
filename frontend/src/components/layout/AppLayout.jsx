import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";

export default function AppLayout() {
  return (
    <div className="flex h-screen overflow-hidden bg-slate-100 dark:bg-slate-900">
      <Sidebar />
      <main className="flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable] bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.06),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(14,165,233,0.08),transparent_30%)] dark:bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.04),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(14,165,233,0.05),transparent_30%)]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
