import logo from "../../assets/branding/foulpraisal-logo.svg";

const VARIANTS = {
  sidebar: { img: "h-7 w-7", text: "text-lg", gap: "gap-2.5" },
  auth: { img: "h-12 w-12", text: "text-3xl", gap: "gap-3.5" },
  compact: { img: "h-5 w-5", text: "text-sm", gap: "gap-2" },
};

export default function AppLogo({ variant = "sidebar", iconOnly = false, className = "" }) {
  const v = VARIANTS[variant] || VARIANTS.sidebar;

  return (
    <span className={`inline-flex items-center ${iconOnly ? "" : v.gap} ${className}`}>
      <img src={logo} alt="Foulpraisal" className={`${v.img} shrink-0`} />
      {!iconOnly && (
        <span className={`${v.text} font-extrabold tracking-tight`}>
          Foul<span className="text-[#EC8864]">praisal</span>
        </span>
      )}
    </span>
  );
}
