/**
 * LiveSourceSelector — screen share picker before session starts.
 */
import { Monitor, AlertCircle } from "lucide-react";

export default function LiveSourceSelector({ onStartScreen, error, loading }) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 py-16">
      <div className="rounded-full bg-blue-600/10 p-5">
        <Monitor size={40} className="text-blue-500" />
      </div>
      <div className="text-center space-y-2">
        <h2 className="text-xl font-bold text-slate-200">Start Live Session</h2>
        <p className="text-sm text-slate-400 max-w-md">
          Share your screen to start a live session. The system will record the
          full session and let you flag incidents for AI foul review.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-800/50 bg-red-900/20 px-4 py-2 text-sm text-red-400">
          <AlertCircle size={16} />
          {error}
        </div>
      )}

      <button
        onClick={onStartScreen}
        disabled={loading}
        className={`
          flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition shadow-lg
          ${loading ? "bg-slate-700 text-slate-500 cursor-not-allowed" : "bg-blue-600 text-white hover:bg-blue-700"}
        `}
      >
        <Monitor size={18} />
        {loading ? "Starting…" : "Share Screen & Start"}
      </button>
    </div>
  );
}
