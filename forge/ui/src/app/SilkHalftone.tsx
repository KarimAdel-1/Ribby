import { useEffect, useRef } from "react";

/**
 * A light, slowly moving "silk fold" drawn as fine navy and cobalt threads on white. The
 * threads gather towards one corner (`focus`, in 0..1 of the box) and fade out before the text. Decorative only; holds still when the user prefers reduced motion.
 */
export function SilkHalftone({
  className = "pointer-events-none absolute inset-0 h-full w-full",
  focus = [1, 1],
  reach = 1.05,
  spacing = 7,
}: {
  className?: string;
  focus?: [number, number];
  /** How far from the focus corner the dots reach, in box diagonals. */
  reach?: number;
  spacing?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const veil = document.createElement("canvas");
    const vctx = veil.getContext("2d");
    if (!vctx) return;
    const noise = new Simplex(42);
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
      veil.width = Math.max(24, Math.ceil(w / 12));
      veil.height = Math.max(24, Math.ceil(h / 12));
    };
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    size();

    /** 1 at the focus corner, easing to 0 at `reach` diagonals away. */
    const weight = (x: number, y: number) => {
      const d = Math.hypot((x - focus[0]) * 0.85, y - focus[1]) / reach;
      const k = Math.max(0, Math.min(1, 1 - d));
      return k * k * (3 - 2 * k);
    };

    const field = (nx: number, ny: number, t: number) => {
      const wx = nx + noise.n(nx * 1.15 + t * 0.22, ny * 1.15 - t * 0.18, t * 0.15) * 0.48;
      const wy = ny + noise.n(nx * 1.15 - t * 0.16 + 13.7, ny * 1.15 + t * 0.24, t * 0.15 + 5.2) * 0.48;
      const fold = Math.sin(wx * 3.1 + wy * 2.4 - t * 0.95);
      const swell = noise.n(wx * 1.65 - t * 0.28, wy * 1.65 + t * 0.22, t * 0.18);
      const v = Math.max(0, Math.min(1, (fold * 0.56 + swell * 0.44 + 0.85) / 1.7));
      return {
        lum: v * v * (3 - 2 * v),
        wx: wx - nx,
        wy: wy - ny,
        spread: Math.max(0.1, Math.min(1.3, 0.68 + noise.n(wx * 1.85 + 7.1, wy * 1.85 - t * 0.25, t * 0.22) * 0.65)),
      };
    };

    // The field is evaluated on a coarse grid each frame and interpolated for every dot.
    const CELL = 12;
    let gw = 0;
    let gh = 0;
    let lumG = new Float32Array(0);
    let wxG = new Float32Array(0);
    let wyG = new Float32Array(0);
    let spG = new Float32Array(0);
    const fill = (t: number) => {
      const min = Math.min(w, h);
      const nw = Math.ceil(w / CELL) + 2;
      const nh = Math.ceil(h / CELL) + 2;
      if (nw !== gw || nh !== gh) {
        gw = nw;
        gh = nh;
        lumG = new Float32Array(gw * gh);
        wxG = new Float32Array(gw * gh);
        wyG = new Float32Array(gw * gh);
        spG = new Float32Array(gw * gh);
      }
      for (let gy = 0; gy < gh; gy++) {
        for (let gx = 0; gx < gw; gx++) {
          const x = (gx - 1) * CELL;
          const y = (gy - 1) * CELL;
          const i = gy * gw + gx;
          if (weight(x / w, y / h) < 0.01) {
            lumG[i] = 0;
            continue;
          }
          const f = field(x / min, y / min, t);
          lumG[i] = f.lum;
          wxG[i] = f.wx;
          wyG[i] = f.wy;
          spG[i] = f.spread;
        }
      }
    };
    const at = (arr: Float32Array, x: number, y: number) => {
      const fx = Math.max(0, Math.min(gw - 1.001, x / CELL + 1));
      const fy = Math.max(0, Math.min(gh - 1.001, y / CELL + 1));
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const i = iy * gw + ix;
      const a = arr[i]! + (arr[i + 1]! - arr[i]!) * tx;
      const b = arr[i + gw]! + (arr[i + gw + 1]! - arr[i + gw]!) * tx;
      return a + (b - a) * ty;
    };

    const draw = (t: number) => {
      if (!w || !h) return;
      fill(t);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;

      // The silk sheen: white lifting to a pale blue on the crests near the focus corner.
      const vw = veil.width;
      const vh = veil.height;
      const img = vctx.createImageData(vw, vh);
      for (let py = 0; py < vh; py++) {
        for (let px = 0; px < vw; px++) {
          const x = (px / (vw - 1)) * w;
          const y = (py / (vh - 1)) * h;
          const g = weight(x / w, y / h);
          const s = Math.min(1, Math.pow(at(lumG, x, y), 1.2) * 0.7 * g + g * g * 0.55);
          const i = (py * vw + px) * 4;
          img.data[i] = 255 - s * 150;
          img.data[i + 1] = 255 - s * 105;
          img.data[i + 2] = 255 - s * 32;
          img.data[i + 3] = 255;
        }
      }
      vctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(veil, 0, 0, w, h);

      // The threads: fine lines across the box that bunch and spread as the fold moves,
      // navy at the focus corner fading through cobalt to nothing.
      const fx = focus[0] * w;
      const fy = focus[1] * h;
      const ink = ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.hypot(w, h) * reach * 0.72);
      ink.addColorStop(0, "rgba(11,58,140,0.95)");
      ink.addColorStop(0.35, "rgba(24,104,219,0.7)");
      ink.addColorStop(0.7, "rgba(70,136,236,0.25)");
      ink.addColorStop(1, "rgba(70,136,236,0)");
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.9;
      ctx.lineCap = "round";
      const a = -0.52;
      const tx = Math.cos(a);
      const ty = Math.sin(a);
      const nx = -ty;
      const ny = tx;
      const diag = Math.hypot(w, h);
      const gap = spacing * 1.05;
      const lines = Math.ceil(diag / gap) + 6;
      const step = 8;
      ctx.beginPath();
      for (let k = -lines / 2; k <= lines / 2; k++) {
        let started = false;
        for (let u = -diag / 2 - step; u <= diag / 2 + step; u += step) {
          const bx = w / 2 + tx * u + nx * k * gap;
          const by = h / 2 + ty * u + ny * k * gap;
          if (bx < -40 || bx > w + 40 || by < -40 || by > h + 40) {
            started = false;
            continue;
          }
          const g = weight(Math.min(1, Math.max(0, bx / w)), Math.min(1, Math.max(0, by / h)));
          const lum = at(lumG, bx, by);
          const off = (lum - 0.5) * gap * 3.2 * (0.35 + g);
          const x = bx + nx * off + at(wxG, bx, by) * gap * 2;
          const y = by + ny * off + at(wyG, bx, by) * gap * 2;
          if (started) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          started = true;
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    let t = 4;
    const frame = (ts: number) => {
      if (last && ts - last < 33) {
        raf = requestAnimationFrame(frame);
        return;
      }
      if (last) t += Math.min((ts - last) / 1000, 0.1) * 0.35;
      last = ts;
      draw(t);
      if (!still) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus[0], focus[1], reach, spacing]);

  return <canvas ref={ref} aria-hidden className={className} />;
}

/** Compact 3D simplex noise. */
class Simplex {
  private perm = new Uint8Array(512);
  private static g: [number, number, number][] = [
    [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
    [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
    [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
  ];
  constructor(seed: number) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let s = seed * 16807 || 1337;
    for (let n = 255; n > 0; n--) {
      s = (s * 16807) % 2147483647;
      const k = s % (n + 1);
      const tmp = p[n]!;
      p[n] = p[k]!;
      p[k] = tmp;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
  }
  n(xin: number, yin: number, zin: number) {
    const F = 1 / 3;
    const G = 1 / 6;
    const P = this.perm;
    const s = (xin + yin + zin) * F;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 1, 0];
      else if (x0 >= z0) [i1, j1, k1, i2, j2, k2] = [1, 0, 0, 1, 0, 1];
      else [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 1, 0, 1];
    } else if (y0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 0, 1, 0, 1, 1];
    else if (x0 < z0) [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 0, 1, 1];
    else [i1, j1, k1, i2, j2, k2] = [0, 1, 0, 1, 1, 0];
    const pts: [number, number, number, number, number, number][] = [
      [x0, y0, z0, 0, 0, 0],
      [x0 - i1 + G, y0 - j1 + G, z0 - k1 + G, i1, j1, k1],
      [x0 - i2 + 2 * G, y0 - j2 + 2 * G, z0 - k2 + 2 * G, i2, j2, k2],
      [x0 - 1 + 3 * G, y0 - 1 + 3 * G, z0 - 1 + 3 * G, 1, 1, 1],
    ];
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    let sum = 0;
    for (const [x, y, z, a, b, c] of pts) {
      let q = 0.6 - x * x - y * y - z * z;
      if (q < 0) continue;
      const gr = Simplex.g[P[ii + a + P[jj + b + P[kk + c]!]!]! % 12]!;
      q *= q;
      sum += q * q * (gr[0] * x + gr[1] * y + gr[2] * z);
    }
    return 32 * sum;
  }
}
