import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useParams, useSearchParams } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import AppLayout from "../components/layout/AppLayout";
import OwnerLayout from "../components/layout/OwnerLayout";
import Login from "../pages/Login";
import Register from "../pages/Register";
import Dashboard from "../pages/Dashboard";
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
import VerifyEmail from "../pages/VerifyEmail";
import AdminSupportInbox from "../pages/AdminSupportInbox";
import RequestHistory from "../pages/RequestHistory";
import Verification from "../pages/Verification";
import CreateFixture from "../pages/CreateFixture";
import CreateDraftMatch from "../pages/CreateDraftMatch";
import Assignments from "../pages/Assignments";
import Publishing from "../pages/Publishing";
import PublicationRequests from "../pages/PublicationRequests";
import SubscriptionRequired from "../pages/SubscriptionRequired";
import useAuth from "../hooks/useAuth";
import { ROLES } from "../config/roles";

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
const LiveControlPage = lazy(() => import("../pages/live/LiveControlPage"));
const IncidentReviewPage = lazy(() => import("../pages/live/IncidentReviewPage"));
const WatchLivePage = lazy(() => import("../pages/live/WatchLivePage"));
const WatchSessionPage = lazy(() => import("../pages/live/WatchSessionPage"));

/* Public web pages (unauthenticated) */
const PublicLayout = lazy(() => import("../components/layout/PublicLayout"));
const PublicLanding = lazy(() => import("../pages/public/PublicLanding"));
const PublicHome = lazy(() => import("../pages/public/PublicHome"));
const PublicLive = lazy(() => import("../pages/public/PublicLive"));
const PublicResults = lazy(() => import("../pages/public/PublicResults"));
const PublicFixtures = lazy(() => import("../pages/public/PublicFixtures"));
const PublicMatchDetail = lazy(() => import("../pages/public/PublicMatchDetail"));
const PublicAIAnalysis = lazy(() => import("../pages/public/PublicAIAnalysis"));
const PublicTeams = lazy(() => import("../pages/public/PublicTeams"));
const PublicTeamDetail = lazy(() => import("../pages/public/PublicTeamDetail"));
const PublicSearch = lazy(() => import("../pages/public/PublicSearch"));
const PublicContact = lazy(() => import("../pages/public/PublicContact"));
const PlatformContact = lazy(() => import("../pages/public/PlatformContact"));

const ChartLoader = (
  <div className="flex justify-center py-20">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
  </div>
);

/** Redirect fallback — system owners go to /owner, everyone else to /app/dashboard */
function DefaultRedirect() {
  const { user, loading } = useAuth();
  if (loading) return ChartLoader;
  if (!user) return <Navigate to="/" replace />;
  return <Navigate to={user?.is_system_owner ? "/owner" : "/app/dashboard"} replace />;
}

/** Param-aware redirect helpers for legacy /public/* routes */
function RedirectPublicMatch() {
  const { id } = useParams();
  return <Navigate to={`/matches/${id}`} replace />;
}
function RedirectPublicTeam() {
  const { id } = useParams();
  return <Navigate to={`/teams/${id}`} replace />;
}
/** Redirect /subscription/payment-return → /app/... preserving query params (pidx, status) */
function RedirectPaymentReturn() {
  const [searchParams] = useSearchParams();
  return <Navigate to={`/app/subscription/payment-return?${searchParams.toString()}`} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* ── Public Landing (platform-level, no org scope) ── */}
      <Route
        element={
          <Suspense fallback={ChartLoader}>
            <PublicLayout />
          </Suspense>
        }
      >
        <Route index element={<PublicLanding />} />
        <Route path="contact" element={<PlatformContact />} />
      </Route>

      {/* ── Org-scoped Public Pages ── */}
      <Route
        path="/:orgSlug"
        element={
          <Suspense fallback={ChartLoader}>
            <PublicLayout />
          </Suspense>
        }
      >
        <Route index element={<PublicHome />} />
        <Route path="live" element={<PublicLive />} />
        <Route path="results" element={<PublicResults />} />
        <Route path="fixtures" element={<PublicFixtures />} />
        <Route path="matches/:id" element={<PublicMatchDetail />} />
        <Route path="matches/:id/analysis" element={<PublicAIAnalysis />} />
        <Route path="teams" element={<PublicTeams />} />
        <Route path="teams/:id" element={<PublicTeamDetail />} />
        <Route path="search" element={<PublicSearch />} />
        <Route path="contact" element={<PublicContact />} />
      </Route>

      {/* Auth routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/invite/accept/:token" element={<AcceptInvitation />} />
      <Route path="/organization-suspended" element={<OrganizationSuspended />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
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

      {/* ── Organization workspace (under /app) ── */}
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="matches" element={
          <ProtectedRoute hideRoles={[ROLES.REFEREE]}>
            <MatchList />
          </ProtectedRoute>
        } />
        <Route
          path="matches/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute hideRoles={[ROLES.REFEREE]}>
                <MatchDetail />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route path="my-matches" element={
          <ProtectedRoute roles={[ROLES.REFEREE, ROLES.ANALYST]}>
            <MatchList scope="assigned" />
          </ProtectedRoute>
        } />
        <Route
          path="matches/:id/analytics"
          element={<Navigate to=".." replace />}
        />
        <Route
          path="matches/:id/calibrate"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute permission="analysis.run">
                <PitchCalibration />
              </ProtectedRoute>
            </Suspense>
          }
        />

        <Route
          path="fixtures/create"
          element={
            <ProtectedRoute permission="matches.create" feature="create_fixture">
              <CreateFixture />
            </ProtectedRoute>
          }
        />
        <Route
          path="matches/draft/create"
          element={
            <ProtectedRoute roles={[ROLES.ANALYST]} feature="create_fixture">
              <CreateDraftMatch />
            </ProtectedRoute>
          }
        />
        <Route
          path="assignments"
          element={
            <ProtectedRoute permission="assignments.manage">
              <Assignments />
            </ProtectedRoute>
          }
        />
        <Route
          path="publish"
          element={
            <ProtectedRoute roles={[ROLES.ORG_ADMIN]}>
              <Publishing />
            </ProtectedRoute>
          }
        />
        <Route
          path="publish/requests"
          element={
            <ProtectedRoute roles={[ROLES.ORG_ADMIN]}>
              <PublicationRequests />
            </ProtectedRoute>
          }
        />
        <Route path="teams" element={<Teams />} />
        <Route
          path="teams/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <TeamDetail />
            </Suspense>
          }
        />
        <Route path="settings" element={<Settings />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="request-history" element={<RequestHistory />} />
        <Route path="verification" element={<Verification />} />
        <Route path="subscription-required" element={<SubscriptionRequired />} />
        <Route
          path="members"
          element={
            <ProtectedRoute permission="members.view">
              <Members />
            </ProtectedRoute>
          }
        />
        <Route path="subscription" element={<ProtectedRoute roles={[ROLES.ORG_ADMIN]}><Subscription /></ProtectedRoute>} />
        <Route path="subscription/payment-return" element={<ProtectedRoute roles={[ROLES.ORG_ADMIN]}><PaymentReturn /></ProtectedRoute>} />
        <Route
          path="support-inbox"
          element={
            <ProtectedRoute permission="members.view">
              <AdminSupportInbox />
            </ProtectedRoute>
          }
        />
        <Route
          path="live-control/:matchId"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={[ROLES.REFEREE, ROLES.ORG_ADMIN]}>
                <LiveControlPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="live-mode"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={[ROLES.ORG_ADMIN, ROLES.COMPETITION_MANAGER, ROLES.REFEREE]}>
                <LiveModePage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="live-mode/session/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={[ROLES.ORG_ADMIN, ROLES.COMPETITION_MANAGER, ROLES.REFEREE]}>
                <LiveSessionPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="live-mode/session/:sessionId/incident/:incidentId"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={[ROLES.ORG_ADMIN, ROLES.COMPETITION_MANAGER, ROLES.REFEREE]}>
                <IncidentReviewPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="watch-live"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute feature="watch_live">
                <WatchLivePage />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="watch-live/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute feature="watch_live">
                <WatchSessionPage />
              </ProtectedRoute>
            </Suspense>
          }
        />
      </Route>

      {/* Legacy redirects — old workspace routes without /app prefix */}
      <Route path="/dashboard" element={<Navigate to="/app/dashboard" replace />} />
      <Route path="/upload" element={<Navigate to="/app/fixtures/create" replace />} />
      <Route path="/settings" element={<Navigate to="/app/settings" replace />} />
      <Route path="/members" element={<Navigate to="/app/members" replace />} />
      <Route path="/subscription/payment-return" element={<RedirectPaymentReturn />} />
      <Route path="/subscription" element={<Navigate to="/app/subscription" replace />} />
      <Route path="/live-mode" element={<Navigate to="/app/live-mode" replace />} />
      <Route path="/watch-live" element={<Navigate to="/app/watch-live" replace />} />
      <Route path="/contact" element={<Navigate to="/app/contact" replace />} />

      {/* Old public routes redirect */}
      <Route path="/public" element={<Navigate to="/" replace />} />
      <Route path="/public/matches" element={<Navigate to="/results" replace />} />
      <Route path="/public/matches/:id" element={<RedirectPublicMatch />} />
      <Route path="/public/teams" element={<Navigate to="/teams" replace />} />
      <Route path="/public/teams/:id" element={<RedirectPublicTeam />} />

      {/* Fallback */}
      <Route path="*" element={<DefaultRedirect />} />
    </Routes>
  );
}
