import { useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";

export default function ReviewModal({
  open,
  onClose,
  title = "Review Clip",
  videoRefData, // { type: "HLS_DVR"|"UPLOAD", hls_url?, media_url? }
  initialClip,  // { startMs, endMs, baseMs } optional
  onSaveClip,   // async ({ clip_start_ms, clip_end_ms, event_time_ms }) => void
  onDecision,   // async (status) => void   status = CONFIRMED/OVERTURNED/DISMISSED
  decisionDisabled = false,
  runDetectorDisabled = true,
}) {
  const videoEl = useRef(null);
  const hlsRef = useRef(null);

  const [inSec, setInSec] = useState(null);
  const [outSec, setOutSec] = useState(null);
  const [loop, setLoop] = useState(false);

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const source = useMemo(() => {
    if (!videoRefData) return null;
    if (videoRefData.type === "HLS_DVR") return videoRefData.hls_url;
    if (videoRefData.type === "UPLOAD") return videoRefData.media_url;
    return null;
  }, [videoRefData]);

  // Attach video source (HLS or direct file)
  useEffect(() => {
    if (!open) return;

    setErr("");
    setMsg("");
    setLoop(false);

    const v = videoEl.current;
    if (!v || !source) return;

    // cleanup previous
    if (hlsRef.current) {
      try { hlsRef.current.destroy(); } catch {}
      hlsRef.current = null;
    }

    // HLS
    if (videoRefData?.type === "HLS_DVR" && Hls.isSupported()) {
      const hls = new Hls({ lowLatencyMode: true });
      hlsRef.current = hls;
      hls.loadSource(source);
      hls.attachMedia(v);
    } else {
      // direct src (UPLOAD mp4 or Safari-native HLS)
      v.src = source;
    }

    return () => {
      if (hlsRef.current) {
        try { hlsRef.current.destroy(); } catch {}
        hlsRef.current = null;
      }
      if (v) v.removeAttribute("src");
    };
  }, [open, source, videoRefData]);

  // Initialize clip window from initialClip
  useEffect(() => {
    if (!open) return;
    const v = videoEl.current;
    if (!v) return;

    // Reset marks
    setInSec(null);
    setOutSec(null);

    // If clip provided, seek near start
    if (initialClip?.startMs != null) {
      const s = Math.max(0, Math.floor(initialClip.startMs / 1000));
      const onMeta = () => {
        try { v.currentTime = s; } catch {}
      };
      v.addEventListener("loadedmetadata", onMeta, { once: true });
      v.addEventListener("loadeddata", onMeta, { once: true });
    }
  }, [open, initialClip]);

  // Loop preview between IN and OUT
  useEffect(() => {
    if (!open) return;

    const v = videoEl.current;
    if (!v) return;

    const t = setInterval(() => {
      if (!loop) return;
      if (inSec == null || outSec == null) return;
      if (v.currentTime >= outSec) v.currentTime = inSec;
    }, 200);

    return () => clearInterval(t);
  }, [open, loop, inSec, outSec]);

  if (!open) return null;

  const canSave = inSec != null && outSec != null && outSec > inSec;

  function currentSec() {
    const v = videoEl.current;
    if (!v) return 0;
    return Math.max(0, v.currentTime || 0);
  }

  async function handleSave() {
    if (!canSave) return;

    setErr("");
    setMsg("Saving clip...");
    try {
      const clip_start_ms = Math.floor(inSec * 1000);
      const clip_end_ms = Math.floor(outSec * 1000);
      const event_time_ms = Math.floor(((inSec + outSec) / 2) * 1000);

      await onSaveClip?.({ clip_start_ms, clip_end_ms, event_time_ms });
      setMsg("Clip saved");
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to save clip");
      setMsg("");
    }
  }

  async function decide(status) {
    setErr("");
    setMsg("Updating decision...");
    try {
      await onDecision?.(status);
      setMsg("Updated");
    } catch (e) {
      setErr(e?.response?.data?.detail || "Failed to update");
      setMsg("");
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div className="w-full max-w-5xl rounded-xl bg-white shadow-lg overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <div>
              <div className="text-lg font-semibold">{title}</div>
              <div className="text-xs text-gray-600 mt-0.5">
                {videoRefData?.type === "HLS_DVR" ? "Live Replay (HLS DVR)" : "Uploaded Video Review"}
              </div>
            </div>
            <button onClick={onClose} className="h-9 px-3 rounded-md border bg-white text-sm">
              Close
            </button>
          </div>

          {(err || msg) && (
            <div
              className={[
                "mx-5 mt-4 rounded-lg border p-3 text-sm",
                err ? "border-red-300 bg-red-50" : "border-green-300 bg-green-50",
              ].join(" ")}
            >
              {err || msg}
            </div>
          )}

          <div className="grid grid-cols-12 gap-5 p-5">
            {/* Video */}
            <div className="col-span-8">
              <div className="rounded-lg overflow-hidden border bg-black">
                <video
                  ref={videoEl}
                  className="w-full aspect-video bg-black"
                  controls
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  className="h-10 rounded-md bg-[#0A4C8A] text-white px-4 text-sm"
                  onClick={() => setInSec(currentSec())}
                >
                  Set IN
                </button>
                <button
                  className="h-10 rounded-md bg-gray-900 text-white px-4 text-sm"
                  onClick={() => setOutSec(currentSec())}
                >
                  Set OUT
                </button>

                <button
                  className="h-10 rounded-md border bg-white px-4 text-sm"
                  onClick={() => {
                    setInSec(null);
                    setOutSec(null);
                    setLoop(false);
                  }}
                >
                  Clear
                </button>

                <button
                  className={[
                    "h-10 rounded-md border bg-white px-4 text-sm",
                    loop ? "ring-2 ring-orange-300" : "",
                  ].join(" ")}
                  onClick={() => setLoop((p) => !p)}
                  disabled={!canSave}
                  title={!canSave ? "Set IN and OUT first" : ""}
                >
                  {loop ? "Looping" : "Loop Preview"}
                </button>

                <div className="ml-auto text-xs text-gray-600">
                  IN: <span className="font-medium">{inSec != null ? secToMMSS(inSec) : "—"}</span>{" "}
                  • OUT: <span className="font-medium">{outSec != null ? secToMMSS(outSec) : "—"}</span>{" "}
                  • Dur: <span className="font-medium">{canSave ? `${(outSec - inSec).toFixed(1)}s` : "—"}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="col-span-4 space-y-4">
              <div className="rounded-lg border p-4 bg-gray-50">
                <div className="text-sm font-medium">Clip Actions</div>
                <div className="text-xs text-gray-600 mt-1">
                  Select IN/OUT visually from the real video, then save the clip window.
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  <button
                    onClick={handleSave}
                    className="h-10 rounded-md bg-[#0A4C8A] text-white text-sm disabled:opacity-50"
                    disabled={!canSave}
                  >
                    Save Clip Window
                  </button>

                  <button
                    className="h-10 rounded-md bg-gray-200 text-sm text-gray-500 cursor-not-allowed"
                    disabled={runDetectorDisabled}
                    title="AI will be integrated in AI sprint"
                  >
                    Run Foul Detector (Coming Soon)
                  </button>
                </div>
              </div>

              <div className="rounded-lg border p-4">
                <div className="text-sm font-medium">Decision</div>
                <div className="text-xs text-gray-600 mt-1">
                  Auto triggers don’t stop the match. Referee decides.
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2">
                  <button
                    className="h-10 rounded-md bg-[#0A4C8A] text-white text-sm disabled:opacity-50"
                    disabled={decisionDisabled}
                    onClick={() => decide("CONFIRMED")}
                  >
                    Confirm
                  </button>

                  <button
                    className="h-10 rounded-md bg-gray-900 text-white text-sm disabled:opacity-50"
                    disabled={decisionDisabled}
                    onClick={() => decide("OVERTURNED")}
                  >
                    Overturn
                  </button>

                  <button
                    className="h-10 rounded-md border bg-white text-sm disabled:opacity-50"
                    disabled={decisionDisabled}
                    onClick={() => decide("DISMISSED")}
                  >
                    Dismiss (Continue Match)
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-gray-500">
                Note: In LIVE, replay depends on DVR buffer window (e.g., last 60s). In UPLOAD, full seeking is available.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function secToMMSS(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}
