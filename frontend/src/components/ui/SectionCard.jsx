export default function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = "",
  bodyClassName = "",
}) {
  return (
    <section className={`app-section-card ${className}`}>
      {(title || subtitle || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6 dark:border-slate-700">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-800 sm:text-lg dark:text-white">{title}</h2>}
            {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={`px-5 py-4 sm:px-6 sm:py-5 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
