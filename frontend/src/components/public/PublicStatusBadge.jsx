import { Circle } from "lucide-react";

const STATUS_STYLES = {
  live: { label: "LIVE", cls: "bg-red-600/20 text-red-400" },
  completed: { label: "FT", cls: "bg-green-600/20 text-green-400" },
  uploaded: { label: "Scheduled", cls: "bg-blue-600/20 text-blue-400" },
  processing: { label: "Processing", cls: "bg-yellow-600/20 text-yellow-400" },
};

export default function PublicStatusBadge({ status }) {
  const st = STATUS_STYLES[status] || STATUS_STYLES.uploaded;
  const isLive = status === "live";

  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${st.cls}`}>
      {isLive && (
        <Circle
          size={6}
          className="mr-1 inline fill-red-500 text-red-500 animate-pulse"
        />
      )}
      {st.label}
    </span>
  );
}
