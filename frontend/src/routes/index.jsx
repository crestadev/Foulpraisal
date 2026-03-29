import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import AppLayout from "../components/layout/AppLayout";
import OwnerLayout from "../components/layout/OwnerLayout";
import Login from "../pages/Login";
import Register from "../pages/Register";
import Dashboard from "../pages/Dashboard";
import UploadMatch from "../pages/UploadMatch";
import MatchList from "../pages/MatchList";
import Teams from "../pages/Teams";
import Settings from "../pages/Settings";
import ContactPage from "../pages/ContactPage";
import Members from "../pages/Members";
import Subscription from "../pages/Subscription";
import PaymentReturn from "../pages/PaymentReturn";
import AcceptInvitation from "../pages/AcceptInvitation";
import OrganizationSuspended from "../pages/OrganizationSuspended";
import ForgotPassword from "../pages/ForgotPassword";
import VerifyResetCode from "../pages/VerifyResetCode";
import ResetPassword from "../pages/ResetPassword";
import AdminSupportInbox from "../pages/AdminSupportInbox";
import RequestHistory from "../pages/RequestHistory";
import Verification from "../pages/Verification";
import useAuth from "../hooks/useAuth";

const MatchDetail = lazy(() => import("../pages/MatchDetail"));
const PitchCalibration = lazy(() => import("../pages/PitchCalibration"));
const TeamDetail = lazy(() => import("../pages/TeamDetail"));
const OwnerDashboard = lazy(() => import("../pages/owner/OwnerDashboard"));
const OwnerOrganizations = lazy(() => import("../pages/owner/OwnerOrganizations"));
const OwnerUsers = lazy(() => import("../pages/owner/OwnerUsers"));
const OwnerSubscriptions = lazy(() => import("../pages/owner/OwnerSubscriptions"));
const OwnerBilling = lazy(() => import("../pages/owner/OwnerBilling"));
const OwnerAnalytics = lazy(() => import("../pages/owner/OwnerAnalytics"));
const OwnerAuditLogs = lazy(() => import("../pages/owner/OwnerAuditLogs"));
const OwnerSupportMessages = lazy(() => import("../pages/owner/OwnerSupportMessages"));
const OwnerVerificationQueue = lazy(() => import("../pages/owner/OwnerVerificationQueue"));
const LiveModePage = lazy(() => import("../pages/live/LiveModePage"));
const LiveSessionPage = lazy(() => import("../pages/live/LiveSessionPage"));
const IncidentReviewPage = lazy(() => import("../pages/live/IncidentReviewPage"));
const WatchLivePage = lazy(() => import("../pages/live/WatchLivePage"));
const WatchSessionPage = lazy(() => import("../pages/live/WatchSessionPage"));

/* Public web pages (unauthenticated) */
const PublicLayout = lazy(() => import("../components/layout/PublicLayout"));
const PublicHome = lazy(() => import("../pages/public/PublicHome"));
const PublicMatches = lazy(() => import("../pages/public/PublicMatches"));
const PublicMatchDetail = lazy(() => import("../pages/public/PublicMatchDetail"));
const PublicTeams = lazy(() => import("../pages/public/PublicTeams"));
const PublicTeamDetail = lazy(() => import("../pages/public/PublicTeamDetail"));

const ChartLoader = (
  <div className="flex justify-center py-20">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
  </div>
);

/** Redirect fallback — system owners go to /owner, everyone else to /dashboard */
function DefaultRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.is_system_owner ? "/owner" : "/dashboard"} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/invite/accept/:token" element={<AcceptInvitation />} />
      <Route path="/organization-suspended" element={<OrganizationSuspended />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/verify-reset-code" element={<VerifyResetCode />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* ── Owner Portal (separate layout) ── */}
      <Route
        element={
          <ProtectedRoute ownerOnly>
            <OwnerLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/owner" element={<Suspense fallback={ChartLoader}><OwnerDashboard /></Suspense>} />
        <Route path="/owner/organizations" element={<Suspense fallback={ChartLoader}><OwnerOrganizations /></Suspense>} />
        <Route path="/owner/users" element={<Suspense fallback={ChartLoader}><OwnerUsers /></Suspense>} />
        <Route path="/owner/subscriptions" element={<Suspense fallback={ChartLoader}><OwnerSubscriptions /></Suspense>} />
        <Route path="/owner/billing" element={<Suspense fallback={ChartLoader}><OwnerBilling /></Suspense>} />
        <Route path="/owner/analytics" element={<Suspense fallback={ChartLoader}><OwnerAnalytics /></Suspense>} />
        <Route path="/owner/support-messages" element={<Suspense fallback={ChartLoader}><OwnerSupportMessages /></Suspense>} />
        <Route path="/owner/audit-logs" element={<Suspense fallback={ChartLoader}><OwnerAuditLogs /></Suspense>} />
        <Route path="/owner/verifications" element={<Suspense fallback={ChartLoader}><OwnerVerificationQueue /></Suspense>} />
      </Route>

      {/* ── Organization workspace ── */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/matches" element={
          <ProtectedRoute hideRoles={["referee"]}>
            <MatchList />
          </ProtectedRoute>
        } />
        <Route
          path="/matches/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute hideRoles={["referee"]}>
                <MatchDetail />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/matches/:id/analytics"
          element={<Navigate to=".." replace />}
        />
        <Route
          path="/matches/:id/calibrate"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute permission="matches.update">
                <PitchCalibration />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/upload"
          element={
            <ProtectedRoute permission="matches.create">
              <UploadMatch />
            </ProtectedRoute>
          }
        />
        <Route path="/teams" element={<Teams />} />
        <Route
          path="/teams/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <TeamDetail />
            </Suspense>
          }
        />
        <Route path="/settings" element={<Settings />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/request-history" element={<RequestHistory />} />
        <Route path="/verification" element={<Verification />} />
        <Route
          path="/members"
          element={
            <ProtectedRoute permission="members.view" feature="member_management">
              <Members />
            </ProtectedRoute>
          }
        />
        <Route path="/subscription" element={<ProtectedRoute roles={["org_admin"]}><Subscription /></ProtectedRoute>} />
        <Route path="/subscription/payment-return" element={<ProtectedRoute roles={["org_admin"]}><PaymentReturn /></ProtectedRoute>} />
        <Route
          path="/support-inbox"
          element={
            <ProtectedRoute permission="members.view">
              <AdminSupportInbox />
            </ProtectedRoute>
          }
        />
        <Route
          path="/live-mode"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={["org_admin", "referee"]}>
                <LiveModePage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/live-mode/session/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={["org_admin", "referee"]}>
                <LiveSessionPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/live-mode/session/:sessionId/incident/:incidentId"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={["org_admin", "referee"]}>
                <IncidentReviewPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/watch-live"
          element={
            <Suspense fallback={ChartLoader}>
              <WatchLivePage />
            </Suspense>
          }
        />
        <Route
          path="/watch-live/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <WatchSessionPage />
            </Suspense>
          }
        />
      </Route>

      {/* ── Public Web Pages (no auth required) ── */}
      <Route
        element={
          <Suspense fallback={ChartLoader}>
            <PublicLayout />
          </Suspense>
        }
      >
        <Route path="/public" element={<PublicHome />} />
        <Route path="/public/matches" element={<PublicMatches />} />
        <Route path="/public/matches/:id" element={<PublicMatchDetail />} />
        <Route path="/public/teams" element={<PublicTeams />} />
        <Route path="/public/teams/:id" element={<PublicTeamDetail />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<DefaultRedirect />} />
    </Routes>
  );
}
