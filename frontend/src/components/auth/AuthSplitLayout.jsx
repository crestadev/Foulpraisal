import { ShieldCheck, BarChart3, Video, Activity } from "lucide-react";
import ThemeToggle from "../ui/ThemeToggle";
import AppLogo from "../ui/AppLogo";

const highlights = [
  {
    icon: Video,
    title: "Match Video Analysis",
    desc: "Upload footage, detect players, and generate annotated tactical outputs.",
  },
  {
    icon: BarChart3,
    title: "Performance Metrics",
    desc: "Possession, heatmaps, speed, and player-level statistics at a glance.",
  },
  {
    icon: ShieldCheck,
    title: "Foul Detection",
    desc: "AI-powered foul recognition with frame-level evidence for reviews.",
  },
  {
    icon: Activity,
    title: "Team Tracking",
    desc: "Multi-object tracking with re-identification across camera cuts.",
  },
];

export default function AuthSplitLayout({
  heading,
  subheading,
  children,
  footer,
}) {
  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-2 dark:bg-slate-900">
      {/* ── Left branding panel ── */}
      <aside className="relative hidden overflow-hidden bg-slate-900 lg:flex lg:flex-col">
        {/* Background glow */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_20%_30%,rgba(236,136,100,0.14),transparent_60%),radial-gradient(ellipse_60%_40%_at_80%_70%,rgba(59,130,246,0.12),transparent_55%)]" />

        <div className="relative flex flex-1 flex-col justify-between px-10 py-10">
          {/* Logo lockup */}
          <AppLogo variant="auth" className="text-white" />

          {/* Hero copy */}
          <div className="my-auto space-y-8 py-8">
            <div className="max-w-md">
              <p className="inline-flex items-center rounded-full border border-slate-600/60 bg-slate-800/60 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                Football Analysis Platform
              </p>
              <h1 className="mt-5 text-[2.5rem] font-extrabold leading-[1.15] tracking-tight text-white">
                Intelligent match<br />analysis, simplified.
              </h1>
              <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-slate-400">
                From raw footage to structured tactical evidence — built for
                coaches, analysts, and researchers.
              </p>
            </div>

            {/* Feature grid */}
            <div className="grid grid-cols-2 gap-3">
              {highlights.map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-slate-700/60 bg-slate-800/50 p-4 backdrop-blur"
                >
                  <div className="mb-2.5 inline-flex rounded-lg bg-[#EC8864]/15 p-2 text-[#EC8864]">
                    <Icon size={16} />
                  </div>
                  <h3 className="text-[13px] font-semibold text-slate-200">{title}</h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Footer */}
          <p className="text-[11px] tracking-widest text-slate-600">
            &copy; {new Date().getFullYear()} Foulpraisal
          </p>
        </div>
      </aside>

      {/* ── Right form panel ── */}
      <main className="relative flex items-center justify-center px-5 py-8 sm:px-8 lg:px-14 lg:py-14">
        <div className="absolute right-4 top-4">
          <ThemeToggle variant="overlay" />
        </div>

        <div className="w-full max-w-md">
          {/* Mobile-only logo */}
          <div className="mb-8 flex justify-center lg:hidden">
            <AppLogo variant="auth" className="text-slate-900 dark:text-white" />
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8 dark:border-slate-700 dark:bg-slate-800 dark:shadow-slate-900/60">
            <div className="mb-7">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{heading}</h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subheading}</p>
            </div>
            {children}
            {footer && <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-700">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}
