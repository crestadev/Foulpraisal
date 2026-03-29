/**
 * PublicHome — Landing page for unauthenticated visitors.
 */
import { Link } from "react-router-dom";
import { Film, Users, Radio, Shield } from "lucide-react";
import AppLogo from "../../components/ui/AppLogo";

const FEATURES = [
  { icon: Film,   title: "Match Analysis",    desc: "Upload match videos and get AI-powered tactical breakdowns." },
  { icon: Radio,  title: "Live Mode",          desc: "Monitor matches in real-time with incident flagging and review." },
  { icon: Users,  title: "Team Management",    desc: "Manage rosters, track player stats across multiple seasons." },
  { icon: Shield, title: "Foul Detection",     desc: "AI-assisted foul detection with video evidence and confidence scoring." },
];

export default function PublicHome() {
  return (
    <div className="space-y-16">
      {/* Hero */}
      <section className="mx-auto max-w-3xl text-center">
        <div className="mb-6 flex justify-center">
          <AppLogo variant="auth" className="text-white" />
        </div>
        <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
          AI-Powered Football Analysis
        </h1>
        <p className="mt-4 text-lg text-slate-400">
          Professional match analysis, live incident detection, and comprehensive team
          management — all in one platform.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            to="/public/matches"
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/30 transition hover:bg-blue-500"
          >
            Browse Matches
          </Link>
          <Link
            to="/register"
            className="rounded-xl bg-slate-800 px-6 py-3 text-sm font-semibold text-slate-300 transition hover:bg-slate-700 hover:text-white"
          >
            Get Started
          </Link>
        </div>
      </section>

      {/* Features */}
      <section className="grid gap-6 sm:grid-cols-2">
        {FEATURES.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6"
          >
            <div className="mb-3 inline-flex rounded-xl bg-blue-600/10 p-2.5 text-blue-400">
              <Icon size={22} />
            </div>
            <h3 className="text-lg font-semibold text-white">{title}</h3>
            <p className="mt-1 text-sm text-slate-400">{desc}</p>
          </div>
        ))}
      </section>

      {/* Live Matches CTA */}
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-blue-900/20 to-slate-900/50 p-8 text-center">
        <h2 className="text-2xl font-bold text-white">Public Matches &amp; Results</h2>
        <p className="mt-2 text-slate-400">
          View published match results, team statistics, and event timelines — no account required.
        </p>
        <Link
          to="/public/matches"
          className="mt-5 inline-block rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
        >
          View Matches
        </Link>
      </section>
    </div>
  );
}
