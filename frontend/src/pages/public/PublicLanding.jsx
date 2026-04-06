/**
 * PublicLanding — Platform landing page showing an org directory.
 * Search + paginated grid of organisations with public matches.
 */
import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { Building2, ChevronRight, Search } from "lucide-react";
import { listPublicOrgs } from "../../api/publicApi";
import { PublicPagination } from "../../components/public";

export default function PublicLanding() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [count, setCount] = useState(0);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const fetchOrgs = useCallback((p, q) => {
    setLoading(true);
    const params = { page: p };
    if (q) params.search = q;
    listPublicOrgs(params)
      .then((r) => {
        setOrgs(r.data.results || []);
        setTotalPages(r.data.total_pages || 1);
        setCount(r.data.count || 0);
      })
      .catch(() => { setOrgs([]); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchOrgs(page, search); }, [page, search, fetchOrgs]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const handleClear = () => {
    setSearchInput("");
    setPage(1);
    setSearch("");
  };

  return (
    <div className="space-y-10">
      {/* Hero */}
      <section className="px-2 pb-4 pt-8 text-center sm:pt-14">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)] sm:text-5xl">
          Football Analytics Platform
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-base font-medium text-slate-700 [text-shadow:_0_1px_4px_rgb(255_255_255_/_50%)] dark:text-white/80 dark:[text-shadow:_0_1px_4px_rgb(0_0_0_/_30%)] sm:text-lg">
          Browse live scores, results, fixtures and stats from organisations across the platform.
        </p>

        {/* Search bar */}
        <form onSubmit={handleSearch} className="mx-auto mt-8 flex max-w-md overflow-hidden rounded-full border border-slate-200/40 bg-white/50 shadow-lg shadow-black/[0.05] backdrop-blur-md transition-shadow duration-300 focus-within:shadow-xl focus-within:shadow-blue-500/[0.08] dark:border-slate-600/40 dark:bg-slate-800/50 dark:shadow-black/20 dark:focus-within:shadow-blue-500/10">
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search organisations..."
              className="w-full bg-transparent py-3 pl-11 pr-3 text-sm text-slate-800 placeholder-slate-400 outline-none dark:text-slate-100 dark:placeholder-slate-500"
            />
          </div>
          <button
            type="submit"
            className="m-1.5 rounded-full bg-blue-600 px-5 text-xs font-semibold text-white shadow-md shadow-blue-600/25 transition-all duration-200 hover:bg-blue-500 active:scale-95"
          >
            Search
          </button>
        </form>
        {search && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Showing results for "<span className="font-semibold text-slate-700 dark:text-slate-200">{search}</span>"
            <button onClick={handleClear} className="ml-2 text-blue-600 hover:underline dark:text-blue-400">Clear</button>
          </p>
        )}
      </section>

      {/* Org Grid */}
      <section>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="flex items-center gap-2 border-b-2 border-blue-500 pb-0.5 text-lg font-extrabold text-slate-900 [text-shadow:_0_1px_6px_rgb(255_255_255_/_60%),_0_0px_2px_rgb(255_255_255_/_80%)] dark:text-white dark:[text-shadow:_0_1px_8px_rgb(0_0_0_/_40%),_0_1px_2px_rgb(0_0_0_/_60%)]">
            <Building2 size={20} className="text-blue-600 drop-shadow-[0_1px_3px_rgba(255,255,255,0.8)]" />
            Organisations
          </h2>
          {count > 0 && (
            <span className="rounded-full bg-black/20 px-2.5 py-0.5 text-xs font-semibold text-white/90 backdrop-blur-sm">
              {count}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          </div>
        ) : orgs.length === 0 ? (
          <div className="rounded-xl border border-slate-200/40 bg-white/50 px-6 py-16 text-center backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50">
            <Building2 size={40} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {search ? "No organisations match your search." : "No organisations with public matches yet."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {orgs.map((org) => (
                <Link
                  key={org.id}
                  to={`/${org.slug}`}
                  className="group flex items-center gap-4 rounded-xl border border-slate-200/40 bg-white/50 px-5 py-5 shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-[1px] hover:bg-white/60 hover:shadow-md dark:border-slate-700/40 dark:bg-slate-900/50 dark:hover:bg-slate-900/60"
                >
                  {org.logo_url ? (
                    <img
                      src={org.logo_url}
                      alt={org.name}
                      className="h-12 w-12 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/30">
                      <Building2 size={22} className="text-blue-600 dark:text-blue-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800 dark:text-white">{org.name}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">/{org.slug}</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 dark:text-slate-600" />
                </Link>
              ))}
            </div>
            <PublicPagination page={page} totalPages={totalPages} count={count} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
