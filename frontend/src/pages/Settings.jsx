import { Settings as SettingsIcon } from "lucide-react";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import useAuth from "../hooks/useAuth";

export default function Settings() {
  const { user } = useAuth();

  return (
    <>
      <Header title="Settings" />
      <PageContainer className="space-y-6">
        <div className="app-section-card p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">
              <SettingsIcon size={20} className="text-slate-500" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Account</h2>
              <p className="text-sm text-slate-500">Your account details</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 max-w-lg">
            <div>
              <label className="app-label">Username</label>
              <div className="app-input bg-slate-50 cursor-default">{user?.username}</div>
            </div>
            <div>
              <label className="app-label">Role</label>
              <div className="app-input bg-slate-50 cursor-default capitalize">{user?.role}</div>
            </div>
          </div>
        </div>
      </PageContainer>
    </>
  );
}
