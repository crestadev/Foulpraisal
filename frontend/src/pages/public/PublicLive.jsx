/**
 * PublicLive — Currently live public matches.
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Radio } from "lucide-react";
import { listPublicLive } from "../../api/publicApi";
import { PublicMatchCard, EmptyStateBlock } from "../../components/public";
import usePublicOrg from "../../contexts/PublicOrgContext";

export default function PublicLive() {
  const { orgSlug } = usePublicOrg();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orgSlug) return;
    const load = () => listPublicLive(orgSlug).then((r) => setMatches(r.data)).catch(() => {}).finally(() => setLoading(false));
    load();
    const iv = setInterval(load, 15000);
    return () => clearInterval(iv);
  }, [orgSlug]);

  if (loading) return <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" /></div>;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500/10 dark:bg-red-500/15">
          <Radio size={18} className="text-red-500 dark:text-red-400" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">Live Matches</h1>
        {matches.length > 0 && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold tabular-nums text-red-600 dark:bg-red-500/15 dark:text-red-400">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" /></span>
            {matches.length} LIVE
          </span>
        )}
      </div>

      {matches.length === 0 ? (
        <EmptyStateBlock icon={Radio} title="No Live Matches Right Now">
          <p className="mt-1 text-sm text-slate-400 dark:text-slate-500">Check back later or browse <Link to="/results" className="text-blue-600 transition-colors hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300">recent results</Link>.</p>
        </EmptyStateBlock>
      ) : (
        <div className="space-y-2.5">
          {matches.map((m) => <PublicMatchCard key={m.id} match={m} showLive orgSlug={orgSlug} />)}
        </div>
      )}
    </div>
  );
}
