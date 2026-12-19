import { useAnimate } from "motion/react-mini";
import { useLayoutEffect, type ReactNode } from "react";

// Adapted from Magic UI Blur Fade. Only the selected reading animates.
// Values are immediately accurate for assistive technology and fast scrubs.
export function BlurFade({ children }: { children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  useLayoutEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const control = animate(
      scope.current,
      {
        opacity: [0.72, 1],
        filter: ["blur(2px)", "blur(0px)"],
        transform: ["translateY(3px)", "translateY(0)"],
      },
      { duration: 0.2, ease: "easeOut" },
    );
    return () => control.cancel();
  }, [animate, scope]);
  return (
    <div ref={scope} className="reading">
      {children}
    </div>
  );
}
