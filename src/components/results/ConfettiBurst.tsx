import { useEffect, useRef } from 'react';

interface ConfettiBurstProps {
  triggerKey: number;
  durationMs?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vr: number;
  isRibbon: boolean;
  phase: number;
}

const COLORS = [
  '#4353D6',
  '#C73B34',
  '#F59E0B',
  '#177A4C',
  '#7A4BD0',
  '#1F6FB8',
  '#EC4899',
  '#10B981',
];

export function ConfettiBurst({ triggerKey, durationMs = 4500 }: ConfettiBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };
    resize();

    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const particles: Particle[] = [];

    // Left & right side cannons + top shower
    for (let i = 0; i < 110; i++) {
      const cannon = i % 3;
      const startX =
        cannon === 0 ? width * 0.12 : cannon === 1 ? width * 0.88 : width * (0.2 + Math.random() * 0.6);
      const startY = cannon === 2 ? -10 : height * 0.68;
      const vx =
        cannon === 0
          ? 3 + Math.random() * 6
          : cannon === 1
            ? -(3 + Math.random() * 6)
            : (Math.random() - 0.5) * 4;
      const vy = cannon === 2 ? 2 + Math.random() * 4 : -(7 + Math.random() * 8);
      const isRibbon = i % 3 === 0;

      particles.push({
        x: startX,
        y: startY,
        vx,
        vy,
        w: isRibbon ? 6 : 8 + Math.random() * 5,
        h: isRibbon ? 18 + Math.random() * 10 : 5 + Math.random() * 4,
        color: COLORS[i % COLORS.length]!,
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
        isRibbon,
        phase: Math.random() * Math.PI * 2,
      });
    }

    let rafId = 0;
    const start = performance.now();

    const frame = (now: number) => {
      const elapsed = now - start;
      if (elapsed > durationMs) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }

      const fade = elapsed > durationMs - 900 ? Math.max(0, (durationMs - elapsed) / 900) : 1;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = fade;

      for (const p of particles) {
        p.vy += 0.22; // gravity
        p.vx *= 0.992;
        p.x += p.vx + Math.sin(elapsed * 0.005 + p.phase) * 0.7;
        p.y += p.vy;
        p.rotation += p.vr;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.isRibbon) {
          ctx.scale(1, Math.cos(elapsed * 0.008 + p.phase));
        }
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [triggerKey, durationMs]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none z-20"
    />
  );
}
