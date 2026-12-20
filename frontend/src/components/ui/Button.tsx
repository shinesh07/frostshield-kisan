import type { ComponentProps } from "react";

// Slim adaptation of shadcn/ui Button. All actions here are native buttons.
const variants = {
  solid: "bg-pine text-white hover:bg-[#0c493e]",
  outline: "border border-[#bdd0c9] bg-white/85 text-pine hover:bg-[#e8f3ef]",
};
export function Button({
  variant = "solid",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button
      type="button"
      data-slot="button"
      data-variant={variant}
      className={`inline-flex min-h-11 items-center justify-center gap-2.5 rounded-xl px-5 py-2 text-sm font-semibold motion-safe:transition motion-safe:active:scale-[.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
