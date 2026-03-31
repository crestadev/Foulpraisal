/**
 * PublicLive — Currently live public matches.
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Radio } from "lucide-react";
import { listPublicLive } from "../../api/publicApi";
import { PublicMatchCard, EmptyStateBlock } from "../../components/public";

export default function PublicLive() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = () => listPublicLive().then((r) => setMatches(r.data)).catch(() => {}).finally(() => setLoading(false));
    load();
    const iv = setInterval(load, 15000);
    return () => clearInterval(iv);
  }, []);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Radio size={20} className="text-red-400" />
        <h1 className="text-2xl font-bold text-white">Live Matches</h1>
        {matches.length > 0 && <span className="rounded-full bg-red-600/20 px-2.5 py-0.5 text-xs font-bold text-red-400">{matches.length} LIVE</span>}
      </div>

      {matches.length === 0 ? (
        <EmptyStateBlock icon={Radio} title="No Live Matches Right Now">
          <p className="mt-1 text-sm text-slate-600">Check back later or browse <Link to="/results" className="text-blue-400 hover:underline">recent results</Link>.</p>
        </EmptyStateBlock>
      ) : (
        <div className="space-y-2">
          {matches.map((m) => <PublicMatchCard key={m.id} match={m} showLive />)}
        </div>
      )}
    </div>
  );
}
