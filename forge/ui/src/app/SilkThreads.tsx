import { useEffect, useRef } from "react";
import { createSilk } from "./silk";

/**
 * The showpiece cards' background: Ribby's silk threads (see ./silk), drifting slowly.
 * Decorative only; holds still when the user prefers reduced motion.
 */
export function SilkThreads({
  className = "pointer-events-none absolute inset-0 h-full w-full",
  focus = [1, 1],
  reach = 1.05,
}: {
  className?: string;
  focus?: [number, number];
  /** How far from the focus corner the threads reach, in box diagonals. */
  reach?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [fx, fy] = focus;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const draw = createSilk({ focus: [fx, fy], reach });
    let w = 0;
    let h = 0;
    let dpr = 1;
    const size = () => {
      const r = canvas.getBoundingClientRect();
      w = r.width;
      h = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
    };
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    size();

    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    let t = 4;
    const frame = (ts: number) => {
      // About 30 frames a second is plenty for a drift this slow.
      if (last && ts - last < 33) {
        raf = requestAnimationFrame(frame);
        return;
      }
      if (last) t += Math.min((ts - last) / 1000, 0.1) * 0.35;
      last = ts;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(ctx, w, h, t);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [fx, fy, reach]);

  return <canvas ref={ref} aria-hidden className={className} />;
}
