import { ShieldCheck, BarChart3, Video } from "lucide-react";

const highlights = [
  {
    icon: Video,
    title: "Video-Centric Review",
    description: "Upload match footage and generate annotated outputs for tactical review.",
  },
  {
    icon: BarChart3,
    title: "Actionable Metrics",
    description: "Convert tracking output into possession, speed, and player performance insights.",
  },
  {
    icon: ShieldCheck,
    title: "Presentation Ready",
    description: "A clean analysis workflow designed for demonstrations and reporting.",
  },
];

export default function AuthSplitLayout({
  heading,
  subheading,
  children,
  footer,
}) {
  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-slate-900 px-10 py-12 text-slate-100 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(59,130,246,0.35),transparent_38%),radial-gradient(circle_at_80%_10%,rgba(14,165,233,0.22),transparent_42%),radial-gradient(circle_at_80%_80%,rgba(16,185,129,0.16),transparent_45%)]" />
        <div className="relative space-y-8">
          <div>
            <p className="inline-flex items-center rounded-full border border-slate-600/80 bg-slate-800/70 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-slate-300">
              Football Analysis Platform
            </p>
            <h1 className="mt-6 text-5xl font-black tracking-tight">Foulpraisal</h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">
              Intelligent match analysis for coaches, analysts, and researchers. Transform
              raw footage into structured evidence for technical reviews and FYP demos.
            </p>
          </div>
          <div className="space-y-4">
            {highlights.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="rounded-2xl border border-slate-700/80 bg-slate-800/60 p-4 backdrop-blur"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-blue-500/20 p-2 text-blue-200">
                    <Icon size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
                    <p className="mt-1 text-sm text-slate-300">{description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs uppercase tracking-[0.2em] text-slate-400">
          Foulpraisal
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-8 sm:px-8 lg:px-14 lg:py-14">
        <div className="w-full max-w-md">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
                Secure Access
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{heading}</h2>
              <p className="mt-2 text-sm text-slate-500">{subheading}</p>
            </div>
            {children}
            {footer && <div className="mt-6 border-t border-slate-100 pt-4">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}
