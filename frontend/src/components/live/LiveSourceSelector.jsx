/**
 * LiveSourceSelector — multi-source picker before session starts.
 * Shows tabs for each source type with appropriate forms/actions.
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
    <div className="flex flex-col items-center gap-6 py-8">
      <div className="text-center space-y-2">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200">Start Live Session</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg">
          Choose a source to start your live session. The system will record the
          full session and let you flag incidents for AI foul review.
        </p>
      </div>

      {/* Source type tabs */}
      <div className="flex flex-wrap justify-center gap-2">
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
              className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition
                ${isActive
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                  : "bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700"
                }`}
            >
              <Icon size={16} />
              {SOURCE_LABELS[type]}
            </button>
          );
        })}
      </div>

      {/* Source description */}
      <p className="text-sm text-slate-500 text-center max-w-md">
        {SOURCE_DESCRIPTIONS[selectedType]}
      </p>

      {/* Source-specific configuration */}
      <div className="w-full max-w-md space-y-4">
        {/* Camera device picker */}
        {(selectedType === SOURCE_TYPES.CAMERA || selectedType === SOURCE_TYPES.VIRTUAL_CAMERA) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">
              {selectedType === SOURCE_TYPES.VIRTUAL_CAMERA ? "Virtual Camera Device" : "Camera Device"}
            </label>
            {deviceLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 size={14} className="animate-spin" />
                Detecting devices…
              </div>
            ) : devices.length === 0 ? (
              <p className="text-sm text-slate-500">
                No video devices found. Grant camera permission or connect a device.
              </p>
            ) : (
              <select
                className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">Video File</label>
            <input
              type="file"
              accept="video/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="w-full text-sm text-slate-300 file:mr-4 file:py-2 file:px-4
                file:rounded-lg file:border-0 file:text-sm file:font-medium
                file:bg-blue-600 file:text-white hover:file:bg-blue-700
                file:cursor-pointer cursor-pointer"
            />
            {selectedFile && (
              <p className="text-xs text-slate-500 truncate">
                {selectedFile.name} — {(selectedFile.size / 1024 / 1024).toFixed(1)} MB
              </p>
            )}
          </div>
        )}

        {/* RTSP form */}
        {selectedType === SOURCE_TYPES.RTSP && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 p-4 space-y-3">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400">RTSP URL</label>
            <input
              type="text"
              placeholder="rtsp://192.168.1.100:554/stream"
              value={sourceConfig.rtsp_url || ""}
              onChange={(e) => setSourceConfig({ ...sourceConfig, rtsp_url: e.target.value })}
              className="w-full rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-500 dark:text-slate-400">Transport:</label>
              <select
                value={sourceConfig.transport || "tcp"}
                onChange={(e) => setSourceConfig({ ...sourceConfig, transport: e.target.value })}
                className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
              >
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
            </div>
            <button
              onClick={handleTestRTSP}
              disabled={rtspTesting || !sourceConfig.rtsp_url?.trim()}
              className="flex items-center gap-2 rounded-lg bg-slate-100 dark:bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {rtspTesting ? <Loader2 size={12} className="animate-spin" /> : <Wifi size={12} />}
              Test Connection
            </button>
            {rtspTestResult && (
              <div
                className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs ${
                  rtspTestResult.success
                    ? "bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800/50 text-green-600 dark:text-green-400"
                    : "bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-500 dark:text-red-400"
                }`}
              >
                {rtspTestResult.success ? <CheckCircle size={14} className="shrink-0 mt-0.5" /> : <AlertCircle size={14} className="shrink-0 mt-0.5" />}
                <div>
                  {rtspTestResult.success ? (
                    <>
                      <span className="font-medium">Connected!</span>
                      {rtspTestResult.info && (
                        <span className="block mt-0.5 text-green-600 dark:text-green-500">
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
        <div className="flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-800/50 bg-red-50 dark:bg-red-900/20 px-4 py-2 text-sm text-red-500 dark:text-red-400 max-w-md">
          <AlertCircle size={16} className="shrink-0" />
          {error}
        </div>
      )}

      {/* Start button */}
      <button
        onClick={handleStart}
        disabled={loading || !canStart}
        className={`
          flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold transition shadow-lg
          ${loading || !canStart
            ? "bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 cursor-not-allowed"
            : "bg-blue-600 text-white hover:bg-blue-700"}
        `}
      >
        {(() => {
          const Icon = SOURCE_ICONS[selectedType] || Monitor;
          return <Icon size={18} />;
        })()}
        {loading ? "Starting…" : `Start with ${SOURCE_LABELS[selectedType]}`}
      </button>
    </div>
  );
}
