import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';

export type Ripple = (clientX: number, clientY: number, kind: 'right' | 'wrong') => void;

/** The landing's background: a sheet of dots moved by two wave sources (an interference pattern). An answer drops a
 *  ripple into it. Plain 2D canvas, about 30 frames a second, paused off-screen and in a hidden tab; reduced motion
 *  gets one still frame. Dots fade out behind [data-quiet] elements of the same section, so text stays readable. */
export function WaveField({ ref, className = '' }: { ref?: Ref<Ripple>; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drop = useRef<Ripple>(() => {});
  useImperativeHandle(ref, () => (x, y, kind) => drop.current(x, y, kind), []);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const css = getComputedStyle(document.documentElement);
    const color = (n: string) => css.getPropertyValue(n).trim();
    const paints = [color('--foreground'), color('--primary'), color('--wrong')];
    const LEVELS = 6;
    let w = 0, h = 0, raf = 0, last = 0, seen = true;
    let dots: { x: number; y: number; a: number; b: number; quiet: number }[] = [];
    const rings: { x: number; y: number; t: number; paint: number }[] = [];

    const layout = () => {
      const box = el.getBoundingClientRect();
      w = box.width; h = box.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const quiet = [...(el.parentElement?.querySelectorAll('[data-quiet]') ?? [])].map((q) => q.getBoundingClientRect());
      const gap = Math.max(w < 700 ? 21 : 25, Math.sqrt((w * h) / 2600)); // never more than ~2600 dots
      const s1 = { x: w * 0.82, y: h * 0.16 }, s2 = { x: w * 0.98, y: h * 0.86 };
      dots = [];
      for (let y = gap / 2; y < h; y += gap) for (let x = gap / 2; x < w; x += gap) {
        let q = 1;
        for (const r of quiet) {
          const dx = Math.max(r.left - box.left - x, 0, x - (r.right - box.left));
          const dy = Math.max(r.top - box.top - y, 0, y - (r.bottom - box.top));
          q = Math.min(q, Math.hypot(dx, dy) / 70);
        }
        if (q > 0.04) dots.push({ x, y, a: Math.hypot(x - s1.x, y - s1.y), b: Math.hypot(x - s2.x, y - s2.y), quiet: q });
      }
    };

    const draw = (now: number) => {
      const t = now / 1000;
      g.clearRect(0, 0, w, h);
      const paths = paints.map(() => Array.from({ length: LEVELS }, () => new Path2D()));
      while (rings.length && t - rings[0].t > 3) rings.shift();
      for (const d of dots) {
        const wave = (Math.sin(d.a * 0.045 - t * 1.5) + Math.sin(d.b * 0.045 - t * 1.5)) / 2; // -1..1
        let lift = Math.max(0, wave), paint = lift > 0.45 ? 1 : 0;
        for (const r of rings) {
          const age = t - r.t, off = Math.hypot(d.x - r.x, d.y - r.y) - age * 420;
          const hit = Math.exp(-(off * off) / 2600) * (1 - age / 3);
          if (hit > 0.12) { lift = Math.max(lift, hit * 1.5); paint = r.paint; }
        }
        const level = Math.min(LEVELS - 1, Math.floor(Math.min(1, lift) * d.quiet * LEVELS));
        const radius = 1 + Math.min(1.5, lift) * 2 * d.quiet;
        const p = paths[paint][level];
        p.moveTo(d.x + radius, d.y);
        p.arc(d.x, d.y, radius, 0, 6.2832);
      }
      paths.forEach((byLevel, i) => byLevel.forEach((p, l) => {
        g.fillStyle = paints[i];
        g.globalAlpha = (i === 0 ? 0.1 : 0.2) + (l / LEVELS) * (i === 0 ? 0.2 : 0.7);
        g.fill(p);
      }));
      g.globalAlpha = 1;
    };
    const loop = (now: number) => {
      raf = 0;
      if (now - last > 30) { last = now; draw(now); }
      if (seen && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf && !still && seen && !document.hidden) raf = requestAnimationFrame(loop); };
    drop.current = (x, y, kind) => {
      const box = el.getBoundingClientRect();
      if (!still) rings.push({ x: x - box.left, y: y - box.top, t: performance.now() / 1000, paint: kind === 'right' ? 1 : 2 });
    };

    layout();
    draw(still ? 2600 : performance.now());
    kick();
    const ro = new ResizeObserver(() => { layout(); draw(still ? 2600 : performance.now()); });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; kick(); });
    io.observe(el);
    document.addEventListener('visibilitychange', kick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', kick); drop.current = () => {}; };
  }, []);

  return <canvas ref={canvas} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />;
}
