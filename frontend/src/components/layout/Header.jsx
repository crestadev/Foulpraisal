export default function Header({ title }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-700/80 dark:bg-slate-800/90">
      <div className="app-page py-4">
        <h1 className="text-xl font-bold tracking-tight text-slate-800 dark:text-white sm:text-2xl">{title}</h1>
      </div>
    </header>
  );
}
