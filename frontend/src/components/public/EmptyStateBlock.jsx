export default function EmptyStateBlock({ icon: Icon, title, description, children }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/30 py-16 text-center">
      {Icon && <Icon size={40} className="mx-auto text-slate-700" />}
      <h3 className="mt-4 text-lg font-semibold text-slate-400">{title}</h3>
      {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      {children}
    </div>
  );
}
