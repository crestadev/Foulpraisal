import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "../components/ProtectedRoute";
import AppLayout from "../components/layout/AppLayout";
import Login from "../pages/Login";
import Register from "../pages/Register";
import Dashboard from "../pages/Dashboard";
import UploadMatch from "../pages/UploadMatch";
import MatchList from "../pages/MatchList";
import Teams from "../pages/Teams";
import Settings from "../pages/Settings";

const MatchDetail = lazy(() => import("../pages/MatchDetail"));
const PitchCalibration = lazy(() => import("../pages/PitchCalibration"));

const ChartLoader = (
  <div className="flex justify-center py-20">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
  </div>
);

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      {/* Protected app shell */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/matches" element={<MatchList />} />
        <Route
          path="/matches/:id"
          element={
            <Suspense fallback={ChartLoader}>
              <MatchDetail />
            </Suspense>
          }
        />
        {/* Legacy analytics URL → redirect to match detail */}
        <Route
          path="/matches/:id/analytics"
          element={<Navigate to=".." replace />}
        />
        {/* Calibration still a full-page tool */}
        <Route
          path="/matches/:id/calibrate"
          element={
            <Suspense fallback={ChartLoader}>
              <ProtectedRoute roles={["admin", "analyst"]}>
                <PitchCalibration />
              </ProtectedRoute>
            </Suspense>
          }
        />
        <Route
          path="/upload"
          element={
            <ProtectedRoute roles={["admin", "analyst"]}>
              <UploadMatch />
            </ProtectedRoute>
          }
        />
        <Route path="/teams" element={<Teams />} />
        <Route path="/settings" element={<Settings />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
