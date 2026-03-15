import { Activity } from "lucide-react";

export default function BallControlBar({ ballControl, teamNames }) {
  if (!ballControl) return null;
  const { team_1, team_2, unknown } = ballControl;
  if (team_1 == null && team_2 == null) return null;

  const t1 = team_1 || 0;
  const t2 = team_2 || 0;
  const unk = unknown || 0;
  const t1Name = teamNames?.team_1 || "Team 1";
  const t2Name = teamNames?.team_2 || "Team 2";

  return (
    <div className="rounded-xl bg-white p-5 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 font-semibold text-gray-700">
        <Activity size={18} />
        Estimated Ball Control
      </h3>
      <p className="mb-4 text-xs text-gray-400">
        Based on nearest-player proximity — not official possession
      </p>

      {/* 3-segment bar */}
      <div className="mb-3 flex items-center gap-0.5">
        {t1 > 0 && (
          <div
            className="flex h-10 items-center justify-center rounded-l-lg bg-blue-500 text-sm font-bold text-white transition-all"
            style={{ width: `${Math.max(t1, 2)}%` }}
          >
            {t1 > 8 ? `${t1.toFixed(1)}%` : ""}
          </div>
        )}
        {unk > 0 && (
          <div
            className="flex h-10 items-center justify-center bg-gray-300 text-sm font-bold text-gray-600 transition-all"
            style={{ width: `${Math.max(unk, 2)}%` }}
          >
            {unk > 8 ? `${unk.toFixed(1)}%` : ""}
          </div>
        )}
        {t2 > 0 && (
          <div
            className="flex h-10 items-center justify-center rounded-r-lg bg-red-500 text-sm font-bold text-white transition-all"
            style={{ width: `${Math.max(t2, 2)}%` }}
          >
            {t2 > 8 ? `${t2.toFixed(1)}%` : ""}
          </div>
        )}
      </div>

      {/* Labels */}
      <div className="flex items-center justify-between text-sm">
        <div className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full bg-blue-500" />
          <span className="font-medium text-gray-700">{t1Name}</span>
          <span className="text-gray-400">{t1.toFixed(1)}%</span>
        </div>
        {unk > 0 && (
          <div className="flex items-center gap-2">
            <span className="inline-block h-3 w-3 rounded-full bg-gray-300" />
            <span className="font-medium text-gray-500">Unknown</span>
            <span className="text-gray-400">{unk.toFixed(1)}%</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="text-gray-400">{t2.toFixed(1)}%</span>
          <span className="font-medium text-gray-700">{t2Name}</span>
          <span className="inline-block h-3 w-3 rounded-full bg-red-500" />
        </div>
      </div>
    </div>
  );
}
