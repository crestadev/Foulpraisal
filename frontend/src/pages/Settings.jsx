import { useState, useEffect } from "react";
import {
  User,
  Lock,
  Building2,
  Palette,
  Mail,
  Phone,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Upload,
  X,
  Shield,
  Send,
  RotateCcw,
  Camera,
  Trash2,
} from "lucide-react";
import Header from "../components/layout/Header";
import { PageContainer } from "../components/ui";
import useAuth from "../hooks/useAuth";
import useAccess from "../hooks/useAccess";
import useTheme from "../contexts/ThemeContext";
import {
  updateProfile,
  changePassword,
  requestEmailChange,
  verifyEmailChange,
  resendEmailChangeCode,
  cancelEmailChange,
  uploadProfilePicture,
  removeProfilePicture,
} from "../api/auth";
import { getMyOrganization, updateMyOrganization } from "../api/organization";

const INPUT_CLS =
  "w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400/60 focus:border-blue-300 transition";

const TABS = [
  { key: "profile", label: "Profile", icon: User },
  { key: "security", label: "Security", icon: Lock },
  { key: "appearance", label: "Appearance", icon: Palette },
  { key: "workspace", label: "Workspace", icon: Building2 },
  { key: "org_settings", label: "Organization", icon: Building2, adminOnly: true },
];

export default function Settings() {
  const { user, refreshUser } = useAuth();
  const { roleName } = useAccess();
  const [activeTab, setActiveTab] = useState("profile");

  // Only show admin-only tabs for org_admin
  const visibleTabs = TABS.filter((t) => {
    if (t.adminOnly && roleName !== "org_admin") return false;
    return true;
  });

  return (
    <>
      <Header title="Settings" />
      <PageContainer className="space-y-6">
        {/* Tab navigation */}
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                  activeTab === t.key
                    ? "bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                }`}
              >
                <Icon size={15} />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <div className="w-full">
          {activeTab === "profile" && <ProfileSection user={user} refreshUser={refreshUser} />}
          {activeTab === "security" && <SecuritySection />}
          {activeTab === "appearance" && <AppearanceSection user={user} refreshUser={refreshUser} />}
          {activeTab === "workspace" && <WorkspaceSection user={user} />}
          {activeTab === "org_settings" && <OrgSettingsSection />}
        </div>
      </PageContainer>
    </>
  );
}

/* ─── Profile Section ──────────────────────────────────── */

const VISIBILITY_OPTIONS = [
  { value: "org_admin_and_owner", label: "Org admin & system owner" },
  { value: "org_admin_only", label: "Org admin only" },
  { value: "system_owner_only", label: "System owner only" },
  { value: "private", label: "Only me (private)" },
];

function ProfileSection({ user, refreshUser }) {
  const [form, setForm] = useState({
    first_name: user?.first_name || "",
    last_name: user?.last_name || "",
    phone: user?.phone || "",
  });
  const [visForm, setVisForm] = useState({
    name_visibility: user?.name_visibility || "org_admin_and_owner",
    phone_visibility: user?.phone_visibility || "org_admin_and_owner",
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const update = (field) => (e) => setForm((p) => ({ ...p, [field]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      await updateProfile({ ...form, ...visForm });
      await refreshUser();
      setMsg({ type: "success", text: "Profile updated successfully." });
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        (typeof err.response?.data === "object"
          ? Object.values(err.response.data).flat().join(" ")
          : "Failed to update profile.");
      setMsg({ type: "error", text: detail });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Profile Photo (org users only) */}
      {!user?.is_system_owner && (
        <ProfilePhotoSection user={user} refreshUser={refreshUser} />
      )}

      {/* Card 1: Personal Details */}
      <div className="app-section-card">
        <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Personal Details</h2>
          <p className="mt-0.5 text-xs text-slate-400">Your personal information</p>
        </div>
        <div className="px-5 py-5 sm:px-6 space-y-5">
          <StatusAlert msg={msg} onClear={() => setMsg({ type: "", text: "" })} />

          <div className="grid gap-4 sm:grid-cols-2 max-w-3xl">
            <div>
              <label className="app-label">Username</label>
              <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default text-slate-500 dark:text-slate-300">{user?.username}</div>
            </div>
            <div>
              <label className="app-label">Role</label>
              <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default capitalize text-slate-500 dark:text-slate-300">
                {user?.role_display_name || user?.role_name || user?.role}
              </div>
            </div>
            <div>
              <label className="app-label">First Name</label>
              <input type="text" value={form.first_name} onChange={update("first_name")} className={INPUT_CLS} placeholder="First name" />
            </div>
            <div>
              <label className="app-label">Last Name</label>
              <input type="text" value={form.last_name} onChange={update("last_name")} className={INPUT_CLS} placeholder="Last name" />
            </div>
            <div className="sm:col-span-2 max-w-sm">
              <label className="app-label flex items-center gap-1.5"><Phone size={12} className="text-slate-400" /> Phone</label>
              <input type="tel" value={form.phone} onChange={update("phone")} className={INPUT_CLS} placeholder="+1 (555) 000-0000" />
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Personal Visibility */}
      <div className="app-section-card">
        <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Eye size={16} className="text-blue-500" /> Personal Visibility
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">Control who can see your personal details when admins view your profile</p>
        </div>
        <div className="px-5 py-5 sm:px-6 space-y-5 max-w-xl">
          <div>
            <label className="app-label">Who can see your full name</label>
            <select
              value={visForm.name_visibility}
              onChange={(e) => setVisForm((p) => ({ ...p, name_visibility: e.target.value }))}
              className={INPUT_CLS}
            >
              {VISIBILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-400">Controls visibility of your first and last name together.</p>
          </div>
          <div>
            <label className="app-label">Who can see your phone number</label>
            <select
              value={visForm.phone_visibility}
              onChange={(e) => setVisForm((p) => ({ ...p, phone_visibility: e.target.value }))}
              className={INPUT_CLS}
            >
              {VISIBILITY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-400">Controls visibility of your personal phone number.</p>
          </div>
        </div>
      </div>

      {/* Save button for both cards */}
      <div>
        <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>

      {/* Card 3: Email change */}
      <EmailChangeSection user={user} refreshUser={refreshUser} />
    </form>
  );
}

/* ─── Email Change Section ─────────────────────────────── */

function EmailChangeSection({ user, refreshUser }) {
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const hasPending = user?.has_pending_email_change;

  const errMsg = (err) =>
    err.response?.data?.detail ||
    err.response?.data?.new_email?.[0] ||
    err.response?.data?.code?.[0] ||
    (typeof err.response?.data === "object"
      ? Object.values(err.response.data).flat().join(" ")
      : "Something went wrong.");

  const handleInitiate = async () => {
    if (!newEmail) return;
    setLoading(true);
    setMsg({ type: "", text: "" });
    try {
      await requestEmailChange(newEmail);
      await refreshUser();
      setMsg({ type: "success", text: "Verification code sent to your new email." });
      setNewEmail("");
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!code) return;
    setLoading(true);
    setMsg({ type: "", text: "" });
    try {
      await verifyEmailChange(code);
      await refreshUser();
      setMsg({ type: "success", text: "Email changed successfully!" });
      setCode("");
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    setMsg({ type: "", text: "" });
    try {
      await resendEmailChangeCode();
      setMsg({ type: "success", text: "New verification code sent." });
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = async () => {
    setLoading(true);
    setMsg({ type: "", text: "" });
    try {
      await cancelEmailChange();
      await refreshUser();
      setMsg({ type: "success", text: "Email change cancelled." });
      setCode("");
    } catch (err) {
      setMsg({ type: "error", text: errMsg(err) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Shield size={16} className="text-blue-500" /> Change Email
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">A verification code will be sent to your new email address before the change takes effect.</p>
      </div>
      <div className="px-5 py-5 sm:px-6 space-y-4 max-w-lg">
        <StatusAlert msg={msg} onClear={() => setMsg({ type: "", text: "" })} />

        <div>
          <label className="app-label flex items-center gap-1.5"><Mail size={12} className="text-slate-400" /> Current Email</label>
          <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default text-slate-500 dark:text-slate-300">{user?.email}</div>
        </div>

        {hasPending ? (
          <>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 px-4 py-3">
              <p className="text-sm text-blue-800 dark:text-blue-200">
                A verification code was sent to <strong>{user.pending_email}</strong>. Enter it below to confirm the change.
              </p>
            </div>
            <div>
              <label className="app-label">Verification Code</label>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className={INPUT_CLS + " tracking-[0.3em] text-center font-mono text-lg"}
                placeholder="000000"
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={handleVerify} disabled={loading || code.length !== 6} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
                {loading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                Verify & Change
              </button>
              <button type="button" onClick={handleResend} disabled={loading} className="btn-secondary inline-flex items-center gap-2 disabled:opacity-50">
                <RotateCcw size={14} /> Resend Code
              </button>
              <button type="button" onClick={handleCancel} disabled={loading} className="btn-secondary inline-flex items-center gap-2 text-red-600 dark:text-red-400 disabled:opacity-50">
                <X size={14} /> Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <label className="app-label flex items-center gap-1.5"><Mail size={12} className="text-slate-400" /> New Email</label>
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={INPUT_CLS} placeholder="new-email@example.com" />
            </div>
            <button type="button" onClick={handleInitiate} disabled={loading || !newEmail} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Send Verification Code
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ─── Security Section ─────────────────────────────────── */

function ProfilePhotoSection({ user, refreshUser }) {
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const picUrl = user?.profile_picture_url;

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMsg({ type: "error", text: "Only JPG, PNG, and WebP images are allowed." });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMsg({ type: "error", text: "Image must be smaller than 2 MB." });
      return;
    }
    setUploading(true);
    setMsg({ type: "", text: "" });
    try {
      await uploadProfilePicture(file);
      await refreshUser();
      setMsg({ type: "success", text: "Profile picture updated." });
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.detail || "Failed to upload image." });
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setUploading(true);
    setMsg({ type: "", text: "" });
    try {
      await removeProfilePicture();
      await refreshUser();
      setMsg({ type: "success", text: "Profile picture removed." });
    } catch (err) {
      setMsg({ type: "error", text: err.response?.data?.detail || "Failed to remove image." });
    } finally {
      setUploading(false);
    }
  };

  const initial = (user?.username || "?").charAt(0).toUpperCase();

  return (
    <div className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Camera size={16} className="text-blue-500" /> Profile Photo
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">Visible to admins in your member profile</p>
      </div>
      <div className="px-5 py-5 sm:px-6">
        <StatusAlert msg={msg} onClear={() => setMsg({ type: "", text: "" })} />
        <div className="flex items-center gap-5">
          {/* Avatar preview */}
          <div className="relative shrink-0">
            {picUrl ? (
              <img src={picUrl} alt="Profile" className="h-20 w-20 rounded-full object-cover ring-2 ring-slate-200 dark:ring-slate-600" />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-2xl font-bold text-white ring-2 ring-slate-200 dark:ring-slate-600">
                {initial}
              </div>
            )}
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40">
                <Loader2 size={20} className="animate-spin text-white" />
              </div>
            )}
          </div>
          {/* Actions */}
          <div className="space-y-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition">
              <Upload size={14} />
              {picUrl ? "Change photo" : "Upload photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleUpload} className="hidden" disabled={uploading} />
            </label>
            {picUrl && (
              <button
                type="button"
                onClick={handleRemove}
                disabled={uploading}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20 transition disabled:opacity-50"
              >
                <Trash2 size={14} /> Remove
              </button>
            )}
            <p className="text-xs text-slate-400">Max 2 MB · JPG, PNG, or WebP</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SecuritySection() {
  const [form, setForm] = useState({ old_password: "", new_password: "", new_password_confirm: "" });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const update = (field) => (e) => setForm((p) => ({ ...p, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      await changePassword(form);
      setMsg({ type: "success", text: "Password changed successfully." });
      setForm({ old_password: "", new_password: "", new_password_confirm: "" });
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        err.response?.data?.old_password?.[0] ||
        err.response?.data?.new_password?.[0] ||
        err.response?.data?.new_password_confirm?.[0] ||
        (typeof err.response?.data === "object"
          ? Object.values(err.response.data).flat().join(" ")
          : "Failed to change password.");
      setMsg({ type: "error", text: detail });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Change Password</h2>
        <p className="mt-0.5 text-xs text-slate-400">Update your account password</p>
      </div>
      <div className="px-5 py-5 sm:px-6 space-y-5 max-w-lg">
        <StatusAlert msg={msg} onClear={() => setMsg({ type: "", text: "" })} />

        <div>
          <label className="app-label">Current Password</label>
          <div className="relative">
            <input
              type={showOld ? "text" : "password"}
              required
              value={form.old_password}
              onChange={update("old_password")}
              className={INPUT_CLS}
              placeholder="Enter current password"
            />
            <button type="button" onClick={() => setShowOld(!showOld)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              {showOld ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <div>
          <label className="app-label">New Password</label>
          <div className="relative">
            <input
              type={showNew ? "text" : "password"}
              required
              value={form.new_password}
              onChange={update("new_password")}
              className={INPUT_CLS}
              placeholder="Enter new password"
            />
            <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
              {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>
        <div>
          <label className="app-label">Confirm New Password</label>
          <input
            type="password"
            required
            value={form.new_password_confirm}
            onChange={update("new_password_confirm")}
            className={INPUT_CLS}
            placeholder="Confirm new password"
          />
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
            {saving ? "Changing..." : "Change Password"}
          </button>
        </div>
      </div>
    </form>
  );
}

/* ─── Appearance Section ───────────────────────────────── */

function AppearanceSection({ user, refreshUser }) {
  const { theme, setTheme } = useTheme();
  const [saving, setSaving] = useState(false);

  const handleThemeChange = async (newTheme) => {
    setTheme(newTheme);
    setSaving(true);
    try {
      await updateProfile({ theme: newTheme });
      await refreshUser();
    } catch {
      // localStorage already set — still works even if backend save fails
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Appearance</h2>
        <p className="mt-0.5 text-xs text-slate-400">Choose your preferred theme</p>
      </div>
      <div className="px-5 py-5 sm:px-6 space-y-4 max-w-xl">
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => handleThemeChange("light")}
            disabled={saving}
            className={`flex flex-col items-center gap-3 rounded-xl border-2 p-5 transition ${
              theme === "light"
                ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30"
                : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:border-slate-300"
            }`}
          >
            <Sun size={28} className={theme === "light" ? "text-blue-600" : "text-slate-400"} />
            <span className={`text-sm font-semibold ${theme === "light" ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}>
              Light Mode
            </span>
          </button>
          <button
            onClick={() => handleThemeChange("dark")}
            disabled={saving}
            className={`flex flex-col items-center gap-3 rounded-xl border-2 p-5 transition ${
              theme === "dark"
                ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30"
                : "border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 hover:border-slate-300"
            }`}
          >
            <Moon size={28} className={theme === "dark" ? "text-blue-600 dark:text-blue-400" : "text-slate-400"} />
            <span className={`text-sm font-semibold ${theme === "dark" ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}>
              Dark Mode
            </span>
          </button>
        </div>
        {saving && (
          <p className="text-xs text-slate-400 flex items-center gap-1">
            <Loader2 size={12} className="animate-spin" /> Saving preference...
          </p>
        )}
      </div>
    </div>
  );
}

/* ─── Workspace Section ────────────────────────────────── */

function WorkspaceSection({ user }) {
  return (
    <div className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Workspace</h2>
        <p className="mt-0.5 text-xs text-slate-400">Your organization and membership details</p>
      </div>
      <div className="px-5 py-5 sm:px-6 space-y-4 max-w-xl">
        <div className="grid gap-4 sm:grid-cols-2">
          <InfoField label="Organization" value={user?.organization_name} />
          <InfoField label="Role" value={user?.role_display_name || user?.role_name} capitalize />
          <InfoField label="Account Status" value={user?.is_active_member ? "Active" : "Deactivated"} />
          <InfoField
            label="Member Since"
            value={user?.date_joined ? new Date(user.date_joined).toLocaleDateString() : null}
          />
          <InfoField label="Plan" value={user?.plan_name} />
        </div>
      </div>
    </div>
  );
}

/* ─── Organization Settings Section (org_admin only) ───── */

function OrgSettingsSection() {
  const [org, setOrg] = useState(null);
  const [form, setForm] = useState({ name: "", contact_email: "", contact_phone: "", contact_address: "" });
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [loadingOrg, setLoadingOrg] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await getMyOrganization();
        setOrg(data);
        setForm({
          name: data.name || "",
          contact_email: data.contact_email || "",
          contact_phone: data.contact_phone || "",
          contact_address: data.contact_address || "",
        });
        if (data.logo) setLogoPreview(data.logo);
      } finally {
        setLoadingOrg(false);
      }
    })();
  }, []);

  const update = (field) => (e) => setForm((p) => ({ ...p, [field]: e.target.value }));

  const handleLogoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setMsg({ type: "error", text: "Logo must be smaller than 2 MB." });
      return;
    }
    setLogoFile(file);
    setRemoveLogo(false);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleRemoveLogo = () => {
    setLogoFile(null);
    setRemoveLogo(true);
    setLogoPreview(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      const fd = new FormData();
      fd.append("name", form.name);
      fd.append("contact_email", form.contact_email);
      fd.append("contact_phone", form.contact_phone);
      fd.append("contact_address", form.contact_address);
      if (logoFile) fd.append("logo", logoFile);
      if (removeLogo) fd.append("logo", "");
      const { data } = await updateMyOrganization(fd);
      setOrg(data);
      setLogoFile(null);
      setRemoveLogo(false);
      if (data.logo) setLogoPreview(data.logo);
      setMsg({ type: "success", text: "Organization settings saved." });
    } catch (err) {
      const detail =
        err.response?.data?.detail ||
        (typeof err.response?.data === "object"
          ? Object.values(err.response.data).flat().join(" ")
          : "Failed to save organization settings.");
      setMsg({ type: "error", text: detail });
    } finally {
      setSaving(false);
    }
  };

  if (loadingOrg) {
    return (
      <div className="app-section-card">
        <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Organization Settings</h2>
          <p className="mt-0.5 text-xs text-slate-400">Manage your organization profile and contact information</p>
        </div>
        <div className="flex items-center justify-center px-5 py-20 sm:px-6">
          <Loader2 size={24} className="animate-spin text-slate-400" />
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="app-section-card">
      <div className="border-b border-slate-100 dark:border-slate-700 px-5 py-4 sm:px-6">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Organization Settings</h2>
        <p className="mt-0.5 text-xs text-slate-400">Manage your organization profile and contact information</p>
      </div>
      <div className="px-5 py-5 sm:px-6 space-y-6">
        <StatusAlert msg={msg} onClear={() => setMsg({ type: "", text: "" })} />

        {/* General */}
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">General Information</h3>
          <div className="grid gap-4 sm:grid-cols-2 max-w-3xl">
            <div>
              <label className="app-label">Organization Name</label>
              <input type="text" value={form.name} onChange={update("name")} className={INPUT_CLS} placeholder="Organization name" />
            </div>
            <div>
              <label className="app-label">Slug</label>
              <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default text-slate-500 dark:text-slate-300">{org?.slug || "—"}</div>
            </div>
            <div>
              <label className="app-label">Status</label>
              <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                  org?.is_active ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300" : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300"
                }`}>
                  {org?.is_active ? "Active" : "Inactive"}
                </span>
              </div>
            </div>
            <div>
              <label className="app-label">Members</label>
              <div className="app-input bg-slate-50 dark:bg-slate-600 cursor-default text-slate-500 dark:text-slate-300">{org?.member_count ?? "—"}</div>
            </div>
          </div>
        </div>

        {/* Logo */}
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">Branding</h3>
          <div className="flex items-center gap-4 max-w-md">
            {logoPreview ? (
              <div className="relative">
                <img
                  src={logoPreview}
                  alt="Organization logo"
                  className="h-16 w-16 rounded-xl object-cover border border-slate-200 dark:border-slate-600"
                />
                <button
                  type="button"
                  onClick={handleRemoveLogo}
                  className="absolute -right-1.5 -top-1.5 rounded-full bg-red-500 p-0.5 text-white hover:bg-red-600 shadow"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700">
                <Building2 size={20} className="text-slate-400" />
              </div>
            )}
            <label className="cursor-pointer rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition inline-flex items-center gap-2">
              <Upload size={14} />
              {logoPreview ? "Change logo" : "Upload logo"}
              <input type="file" accept="image/*" onChange={handleLogoChange} className="hidden" />
            </label>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">Max 2 MB. Recommended: 256×256 px, PNG or JPG.</p>
        </div>

        {/* Contact */}
        <div>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">Contact Information</h3>
          <p className="text-xs text-slate-400 mb-3">
            This information is shown to your organization members on the Contact page.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 max-w-3xl">
            <div>
              <label className="app-label flex items-center gap-1.5"><Mail size={12} className="text-slate-400" /> Organization Contact Email</label>
              <input type="email" value={form.contact_email} onChange={update("contact_email")} className={INPUT_CLS} placeholder="org@example.com" />
              <p className="mt-1 text-xs text-slate-400">Members' "Contact Organization Admin" messages are sent to this address.</p>
            </div>
            <div>
              <label className="app-label flex items-center gap-1.5"><Phone size={12} className="text-slate-400" /> Contact Phone</label>
              <input type="tel" value={form.contact_phone} onChange={update("contact_phone")} className={INPUT_CLS} placeholder="+1 (555) 000-0000" />
            </div>
            <div className="sm:col-span-2">
              <label className="app-label">Contact Address</label>
              <input type="text" value={form.contact_address} onChange={update("contact_address")} className={INPUT_CLS} placeholder="123 Main St, City, Country" />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
            {saving ? "Saving..." : "Save Organization Settings"}
          </button>
        </div>
      </div>
    </form>
  );
}

/* ─── Shared Components ────────────────────────────────── */

function InfoField({ label, value, capitalize: cap }) {
  return (
    <div>
      <label className="app-label">{label}</label>
      <div className={`app-input bg-slate-50 dark:bg-slate-600 cursor-default text-slate-500 dark:text-slate-300 ${cap ? "capitalize" : ""}`}>
        {value || "—"}
      </div>
    </div>
  );
}

function ToggleRow({ label, description, checked, onChange }) {
  return (
    <label className="flex items-center justify-between gap-4 cursor-pointer group">
      <div>
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200 group-hover:text-slate-800 dark:group-hover:text-slate-100 transition">{label}</p>
        {description && <p className="text-xs text-slate-400">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-blue-400/60 focus:ring-offset-2 ${
          checked ? "bg-blue-600" : "bg-slate-200 dark:bg-slate-600"
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </label>
  );
}

function StatusAlert({ msg, onClear }) {
  if (!msg?.text) return null;
  const isSuccess = msg.type === "success";
  return (
    <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
      isSuccess
        ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300"
        : "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300"
    }`}>
      {isSuccess ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
      <span className="flex-1">{msg.text}</span>
      <button onClick={onClear} className={`shrink-0 ${isSuccess ? "text-green-400 hover:text-green-600" : "text-red-400 hover:text-red-600"}`}>&times;</button>
    </div>
  );
}
