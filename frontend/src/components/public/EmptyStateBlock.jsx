export default function EmptyStateBlock({ icon: Icon, title, description, children }) {
  return (
    <div className="rounded-2xl border border-slate-200/40 bg-white/50 px-6 py-16 text-center backdrop-blur-md dark:border-slate-700/40 dark:bg-slate-900/50">
      {Icon && (
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-white/60 dark:bg-slate-800/60">
          <Icon size={24} className="text-slate-500 dark:text-slate-400" />
        </div>
      )}
      <h3 className="text-base font-bold text-slate-900 drop-shadow-sm dark:text-white">{title}</h3>
      {description && <p className="mx-auto mt-1.5 max-w-xs text-sm font-medium text-slate-600 drop-shadow-sm dark:text-slate-300">{description}</p>}
      {children}
    </div>
  );
}
