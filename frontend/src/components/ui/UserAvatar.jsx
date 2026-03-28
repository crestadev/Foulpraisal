/**
 * Shared avatar component — shows profile picture or initials fallback.
 * Props:
 *   src       — profile picture URL (nullable)
 *   name      — username or display name (for initials)
 *   size      — "sm" | "md" | "lg" | "xl"  (default "md")
 *   className — extra classes
 */
const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-14 w-14 text-lg",
  xl: "h-20 w-20 text-2xl",
};

export default function UserAvatar({ src, name = "?", size = "md", className = "" }) {
  const sizeClass = SIZES[size] || SIZES.md;
  const initial = (name || "?").charAt(0).toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${sizeClass} rounded-full object-cover ring-2 ring-white dark:ring-slate-700 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-600 font-bold text-white ring-2 ring-white dark:ring-slate-700 ${className}`}
    >
      {initial}
    </div>
  );
}
