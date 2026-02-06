import { Outlet } from "react-router-dom";

export default function AuthLayout() {
  return (
    <div className="min-h-screen flex">
      {/* Left brand panel */}
      <div className="hidden md:flex w-[42%] bg-[#0A4C8A] text-white items-center justify-center px-10">
        <div className="max-w-sm">
          <div className="flex items-center justify-center">
            <div className="h-28 w-28 rounded-full bg-orange-200 grid place-items-center text-[#0A4C8A] font-bold text-3xl">
              FP
            </div>
          </div>

          <div className="mt-6 text-center">
            <div className="text-2xl font-semibold">Foulpraisal</div>
            <p className="mt-4 text-sm text-white/90 leading-relaxed">
              Professional support for academies, referees, and analysts. Real-time foul
              detection and comprehensive match analysis at your fingertips.
            </p>
          </div>
        </div>
      </div>

      {/* Right auth area */}
      <div className="flex-1 bg-[#EEF2F7] grid place-items-center p-6">
        <div className="w-full max-w-md rounded-2xl border bg-white shadow-sm p-10">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
