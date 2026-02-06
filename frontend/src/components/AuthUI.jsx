export function Input({ ...props }) {
  return (
    <input
      {...props}
      className={[
        "w-full h-10 rounded-md border px-3 text-sm outline-none",
        "focus:ring-2 focus:ring-[#0A4C8A]/30 focus:border-[#0A4C8A]",
        props.className || "",
      ].join(" ")}
    />
  );
}

export function PrimaryButton({ children, loading, ...props }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={[
        "w-full h-11 rounded-md bg-[#0A4C8A] text-white text-sm",
        "disabled:opacity-50",
        props.className || "",
      ].join(" ")}
    >
      {loading ? "Please wait..." : children}
    </button>
  );
}

export function OrangeButton({ children, ...props }) {
  return (
    <button
      {...props}
      className={[
        "w-full h-11 rounded-md bg-[#FF6A2B] text-white text-sm",
        props.className || "",
      ].join(" ")}
    >
      {children}
    </button>
  );
}
