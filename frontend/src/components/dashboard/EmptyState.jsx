import { Link } from "react-router-dom";
import { Film, Upload, ArrowRight, Trophy } from "lucide-react";

export default function EmptyState({ canUpload, roleName }) {
  const isOfficial = roleName === "referee";
  const isAnalyst = roleName === "analyst";
  const isAssignmentRole = isOfficial || isAnalyst;

  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-blue-50 to-slate-100 dark:from-blue-900/30 dark:to-slate-700">
        {isAssignmentRole
          ? <Trophy size={36} className="text-slate-400 dark:text-slate-500" />
          : <Film size={36} className="text-slate-400 dark:text-slate-500" />
        }
      </div>

      <h3 className="text-xl font-bold text-slate-800 dark:text-white">
        {isAssignmentRole
          ? "No fixtures assigned yet"
          : "No matches uploaded yet"
        }
      </h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
        {isOfficial
          ? "Your competition manager will assign fixtures to you. Once assigned, they'll appear here and you can start live sessions."
          : isAnalyst
          ? "Your competition manager will assign fixtures for analysis. Once assigned, they'll appear here."
          : "Upload your first match video or create a fixture to get started with automated player tracking, annotated video output, and in-depth performance analytics."
        }
      </p>

      {canUpload && !isAssignmentRole && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link to="/app/fixtures/create" className="btn-primary">
            <Upload size={16} />
            Create Your First Fixture
          </Link>
        </div>
      )}

      {canUpload && !isAssignmentRole && (
        <div className="mt-8 grid max-w-lg gap-3 sm:grid-cols-3">
          {["Upload video", "Run AI analysis", "Review analytics"].map(
            (step, i) => (
              <div
                key={step}
                className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-slate-700/60 px-3 py-2.5"
              >
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                  {i + 1}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{step}</span>
                {i < 2 && <ArrowRight size={12} className="ml-auto text-slate-400 dark:text-slate-500" />}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
