import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import AuthLayout from "../layouts/AuthLayout";
import AppLayout from "../layouts/AppLayout";

import Login from "../pages/auth/Login";
import RegisterOrg from "../pages/auth/RegisterOrg";

import Dashboard from "../pages/app/Dashboard";
import Matches from "../pages/app/Matches";
import CreateMatch from "../pages/app/CreateMatch";
import MatchOverview from "../pages/app/MatchOverview";
import UploadMode from "../pages/app/UploadMode";
import Teams from "../pages/app/Teams";
import Incidents from "../pages/app/Incidents";
import Analytics from "../pages/app/Analytics";
import Invites from "../pages/app/Invites";
import Live from "../pages/app/Live";

import ProtectedRoute from "./ProtectedRoute";
import PublicOnlyRoute from "./PublicOnlyRoute";
import RoleGuard from "./RoleGuard";

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public auth pages (redirect to dashboard if already logged in) */}
        <Route element={<AuthLayout />}>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <Login />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterOrg />
              </PublicOnlyRoute>
            }
          />
        </Route>

        {/* Protected app routes */}
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={<Dashboard />} />

          {/* Matches */}
          <Route path="matches" element={<Matches />} />
          <Route path="matches/create" element={<CreateMatch />} />
          <Route path="matches/:id" element={<MatchOverview />} />

          {/* Upload Mode */}
          <Route
            path="upload"
            element={
              <RoleGuard allow={["ORG_ADMIN", "MANAGER", "ANALYST"]}>
                <UploadMode />
              </RoleGuard>
            }
          />

          {/* Live Mode */}
          <Route
            path="live"
            element={
              <RoleGuard allow={["ORG_ADMIN", "REFEREE"]}>
                <Live />
              </RoleGuard>
            }
          />

          {/* Incidents */}
          <Route
            path="incidents"
            element={
              <RoleGuard allow={["ORG_ADMIN", "REFEREE", "ANALYST", "MANAGER"]}>
                <Incidents />
              </RoleGuard>
            }
          />

          {/* Teams */}
          <Route
            path="teams"
            element={
              <RoleGuard allow={["ORG_ADMIN", "MANAGER"]}>
                <Teams />
              </RoleGuard>
            }
          />

          {/* Analytics */}
          <Route
            path="analytics"
            element={
              <RoleGuard allow={["ORG_ADMIN", "ANALYST"]}>
                <Analytics />
              </RoleGuard>
            }
          />

          {/* Admin Invites */}
          <Route
            path="admin/invites"
            element={
              <RoleGuard allow={["ORG_ADMIN"]}>
                <Invites />
              </RoleGuard>
            }
          />
        </Route>

        {/* Default */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<div className="p-6">404 Not Found</div>} />
      </Routes>
    </BrowserRouter>
  );
}
