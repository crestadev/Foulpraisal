/**
 * LiveSourceSelector — multi-source picker before session starts.
 * Source tiles with selected state, descriptions, and source-specific config forms.
 */
import { useState, useEffect, useCallback } from "react";
import {
  Monitor,
  Camera,
  Video,
  FileVideo,
  Wifi,
  AlertCircle,
  CheckCircle,
  Loader2,
  ArrowRight,
} from "lucide-react";
import {
  SOURCE_TYPES,
  SOURCE_TYPE_LIST,
  SOURCE_LABELS,
  SOURCE_DESCRIPTIONS,
  getDefaultSourceConfig,
} from "../../utils/live/sourceConfig";
import * as liveApi from "../../api/live";

const SOURCE_ICONS = {
  [SOURCE_TYPES.SCREEN]: Monitor,
  [SOURCE_TYPES.CAMERA]: Camera,
  [SOURCE_TYPES.VIRTUAL_CAMERA]: Video,
  [SOURCE_TYPES.FILE_LIVE]: FileVideo,
  [SOURCE_TYPES.RTSP]: Wifi,
};

const SOURCE_HELP = {
  [SOURCE_TYPES.SCREEN]: "Your entire screen, a specific window, or a browser tab will be captured and recorded.",
  [SOURCE_TYPES.CAMERA]: "A connected USB camera or built-in webcam. Grant camera permission when prompted.",
  [SOURCE_TYPES.VIRTUAL_CAMERA]: "OBS Virtual Camera, vMix, or similar virtual device. Must be running first.",
  [SOURCE_TYPES.FILE_LIVE]: "Plays a local video file as a simulated live feed — useful for testing and demos.",
  [SOURCE_TYPES.RTSP]: "Connect to an IP camera or network encoder via RTSP protocol. Processed server-side.",
};

export default function LiveSourceSelector({
  onStartSource,
  error,
  loading,
  enumerateVideoDevices,
}) {
  const [selectedType, setSelectedType] = useState(SOURCE_TYPES.SCREEN);
  const [sourceConfig, setSourceConfig] = useState({});
  const [devices, setDevices] = useState([]);
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [rtspTestResult, setRtspTestResult] = useState(null);
  const [rtspTesting, setRtspTesting] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  // Load devices when camera/virtual_camera is selected
  useEffect(() => {
    if (
      (selectedType === SOURCE_TYPES.CAMERA || selectedType === SOURCE_TYPES.VIRTUAL_CAMERA) &&
      enumerateVideoDevices
    ) {
      setDeviceLoading(true);
      enumerateVideoDevices()
        .then(setDevices)
        .finally(() => setDeviceLoading(false));
    }
  }, [selectedType, enumerateVideoDevices]);

  const handleStart = useCallback(() => {
    const options = { ...sourceConfig };
    if (selectedType === SOURCE_TYPES.FILE_LIVE && selectedFile) {
      options.file = selectedFile;
    }
    onStartSource?.(selectedType, options);
  }, [selectedType, sourceConfig, selectedFile, onStartSource]);

  const handleTestRTSP = useCallback(async () => {
    const url = sourceConfig.rtsp_url?.trim();
    if (!url) return;
    setRtspTesting(true);
    setRtspTestResult(null);
    try {
      const { data } = await liveApi.testRTSPConnection(url);
      setRtspTestResult({ success: true, info: data.stream_info });
    } catch (err) {
      setRtspTestResult({
        success: false,
        error: err.response?.data?.error || err.response?.data?.detail || "Connection failed.",
      });
    } finally {
      setRtspTesting(false);
    }
  }, [sourceConfig.rtsp_url]);

  const canStart =
    selectedType === SOURCE_TYPES.RTSP
      ? (sourceConfig.rtsp_url?.trim().length > 0)
      : selectedType === SOURCE_TYPES.FILE_LIVE
      ? !!selectedFile
      : true;

  return (
    <div className="flex flex-col gap-8 py-4">
      {/* Header */}
      <div className="text-center space-y-2">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200">Choose a Source</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
          Select how you want to capture the match. The system will record the full session and let you flag incidents for AI foul review.
        </p>
      </div>

      {/* Source type tile grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 max-w-3xl mx-auto w-full">
        {SOURCE_TYPE_LIST.map((type) => {
          const Icon = SOURCE_ICONS[type];
          const isActive = selectedType === type;
          return (
            <button
              key={type}
              onClick={() => {
                setSelectedType(type);
                setSourceConfig(getDefaultSourceConfig(type));
                setRtspTestResult(null);
                setSelectedFile(null);
              }}
              className={`relative flex flex-col items-center gap-2.5 rounded-xl px-3 py-5 text-center transition border-2 ${
                isActive
                  ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 shadow-md shadow-blue-600/10"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <div className={`rounded-lg p-2.5 ${
                isActive
                  ? "bg-blue-100 dark:bg-blue-800/40"
                  : "bg-slate-100 dark:bg-slate-700/50"
              }`}>
                <Icon size={20} className={
                  isActive
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-500 dark:text-slate-400"
                } />
              </div>
              <span className={`text-xs font-semibold leading-tight ${
                isActive
                  ? "text-blue-700 dark:text-blue-300"
                  : "text-slate-600 dark:text-slate-300"
              }`}>
                {SOURCE_LABELS[type]}
              </span>
              {isActive && (
                <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-blue-500" />
              )}
            </button>
          );
        })}
      </div>

      {/* Source description + help text */}
      <div className="max-w-md mx-auto text-center space-y-1">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
          {SOURCE_LABELS[selectedType]}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {SOURCE_HELP[selectedType]}
        </p>
      </div>

      {/* Source-specific configuration */}
      <div className="w-full max-w-md mx-auto space-y-4">
        {/* Camera device picker */}
        {(selectedType === SOURCE_TYPES.CAMERA || selectedType === SOURCE_TYPES.VIRTUAL_CAMERA) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">
              {selectedType === SOURCE_TYPES.VIRTUAL_CAMERA ? "Virtual Camera Device" : "Camera Device"}
            </label>
            {deviceLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 size={14} className="animate-spin" />
                Detecting devices…
              </div>
            ) : devices.length === 0 ? (
              <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/50 px-3 py-2.5 text-xs text-amber-600 dark:text-amber-400">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                No video devices found. Grant camera permission or connect a device.
              </div>
            ) : (
              <select
                className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                value={sourceConfig.device_id || ""}
                onChange={(e) => {
                  const dev = devices.find((d) => d.deviceId === e.target.value);
                  setSourceConfig({
                    ...sourceConfig,
                    device_id: e.target.value,
                    device_label: dev?.label || "",
                  });
                }}
              >
                <option value="">Auto (default camera)</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* File picker for file_live */}
        {selectedType === SOURCE_TYPES.FILE_LIVE && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">Video File</label>
            <input
              type="file"
              accept="video/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full text-sm text-slate-500 dark:text-slate-400 file:mr-4 file:py-2 file:px-4
                file:rounded-lg file:border-0 file:text-sm file:font-medium
                file:bg-blue-600 file:text-white hover:file:bg-blue-700
                file:cursor-pointer cursor-pointer"
            />
            {selectedFile && (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle size={14} className="shrink-0" />
                <span className="truncate">{selectedFile.name}</span>
                <span className="text-emerald-500 dark:text-emerald-500 whitespace-nowrap">
                  {(selectedFile.size / 1024 / 1024).toFixed(1)} MB
                </span>
              </div>
            )}
          </div>
        )}

        {/* RTSP form */}
        {selectedType === SOURCE_TYPES.RTSP && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 uppercase tracking-wide">RTSP URL</label>
            <input
              type="text"
              placeholder="rtsp://192.168.1.100:554/stream"
              value={sourceConfig.rtsp_url || ""}
              onChange={(e) => setSourceConfig({ ...sourceConfig, rtsp_url: e.target.value })}
              className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 font-mono"
            />
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Transport:</label>
              <select
                value={sourceConfig.transport || "tcp"}
                onChange={(e) => setSourceConfig({ ...sourceConfig, transport: e.target.value })}
                className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
              <button
                onClick={handleTestRTSP}
                disabled={rtspTesting || !sourceConfig.rtsp_url?.trim()}
                className="ml-auto flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {rtspTesting ? <Loader2 size={12} className="animate-spin" /> : <Wifi size={12} />}
                Test Connection
              </button>
            </div>
            {rtspTestResult && (
              <div
                className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs ${
                  rtspTestResult.success
                    ? "bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/50 text-emerald-600 dark:text-emerald-400"
                    : "bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-500 dark:text-red-400"
                }`}
              >
                {rtspTestResult.success ? <CheckCircle size={14} className="shrink-0 mt-0.5" /> : <AlertCircle size={14} className="shrink-0 mt-0.5" />}
                <div>
                  {rtspTestResult.success ? (
                    <>
                      <span className="font-medium">Connected!</span>
                      {rtspTestResult.info && (
                        <span className="block mt-0.5 text-emerald-600 dark:text-emerald-500">
                          {rtspTestResult.info.video_codec && `${rtspTestResult.info.video_codec}`}
                          {rtspTestResult.info.width && ` ${rtspTestResult.info.width}×${rtspTestResult.info.height}`}
                          {rtspTestResult.info.fps && ` @ ${rtspTestResult.info.fps}fps`}
                        </span>
                      )}
                    </>
                  ) : (
                    rtspTestResult.error
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-4 py-2.5 text-sm text-red-500 dark:text-red-400 max-w-md mx-auto">
          <AlertCircle size={16} className="shrink-0" />
          {error}
        </div>
      )}

      {/* Start button */}
      <div className="flex justify-center">
        <button
          onClick={handleStart}
          disabled={loading || !canStart}
          className={`
            flex items-center gap-2.5 rounded-xl px-8 py-3 text-sm font-semibold transition shadow-lg
            ${loading || !canStart
              ? "bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed"
              : "bg-blue-600 text-white hover:bg-blue-700 shadow-blue-600/20"}
          `}
        >
          {(() => {
            const Icon = SOURCE_ICONS[selectedType] || Monitor;
            return <Icon size={18} />;
          })()}
          {loading ? "Starting…" : `Start with ${SOURCE_LABELS[selectedType]}`}
          {!loading && <ArrowRight size={16} />}
        </button>
      </div>

      {/* Readiness hint */}
      {!canStart && (
        <p className="text-center text-xs text-slate-400 dark:text-slate-500">
          {selectedType === SOURCE_TYPES.RTSP
            ? "Enter an RTSP URL to continue."
            : selectedType === SOURCE_TYPES.FILE_LIVE
            ? "Select a video file to continue."
            : ""}
        </p>
      )}
    </div>
  );
}
