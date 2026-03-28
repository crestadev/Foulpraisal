/**
 * ManualTriggerButton — prominent button to flag an incident.
 * Disabled until rolling buffer has enough pre-trigger data.
 */
import { AlertTriangle, Shield } from "lucide-react";

export default function ManualTriggerButton({
  onClick,
  disabled,
  bufferReady = false,
  bufferedSeconds = 0,
  minBufferSeconds = 8,
}) {
  const isDisabled = disabled || !bufferReady;

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        onClick={onClick}
        disabled={isDisabled}
        className={`
          flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold
          transition shadow-lg
          ${
            isDisabled
              ? "cursor-not-allowed bg-slate-700 text-slate-500"
              : "bg-red-600 text-white hover:bg-red-700 active:scale-95"
          }
        `}
      >
        <AlertTriangle size={18} />
        Flag Incident
      </button>

      {/* Buffer status badge */}
      <div className="flex items-center gap-1.5 text-xs">
        <Shield size={12} className={bufferReady ? "text-green-400" : "text-amber-400"} />
        {bufferReady ? (
          <span className="text-green-400 font-medium">Buffer ready</span>
        ) : (
          <span className="text-amber-400">
            Buffer: {Math.floor(bufferedSeconds)}s / {minBufferSeconds}s
          </span>
        )}
      </div>
    </div>
  );
}
