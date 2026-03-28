import { Sun, Moon } from "lucide-react";
import useTheme from "../../contexts/ThemeContext";

/**
 * Compact theme toggle button. Works in two visual modes:
 * - "sidebar" (default): slate-700 border style for dark sidebars
 * - "overlay": semi-transparent backdrop style for floating over pages
 */
export default function ThemeToggle({ variant = "sidebar" }) {
  const { theme, toggleTheme } = useTheme();

  const base =
    "flex items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

  const variants = {
    sidebar:
      "w-full border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white lg:justify-start lg:px-4",
    overlay:
      "border border-slate-200 bg-white/80 text-slate-600 shadow-sm backdrop-blur hover:bg-white dark:border-slate-600 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700",
  };

  return (
    <button
      onClick={toggleTheme}
      className={`${base} ${variants[variant]}`}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      <span className="hidden lg:inline">
        {theme === "dark" ? "Light Mode" : "Dark Mode"}
      </span>
    </button>
  );
}
