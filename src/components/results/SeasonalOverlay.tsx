import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { getNewYearDisplayYear, resolveActiveSeasonalTheme } from '../../../shared/seasonal.js';
import type { SeasonalThemeId, ThemeId } from '../../../shared/types.js';

interface SeasonalOverlayProps {
  theme: ThemeId;
  seasonalTheme?: SeasonalThemeId;
  /** Compact mode for thumbnails: skips canvas animation loop to save CPU. */
  compact?: boolean;
}

interface SnowParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
}

interface ConfettiParticle {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  rot: number;
  vrot: number;
  color: string;
  alpha: number;
}

interface FireworkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface FireworkBurst {
  color: string;
  sparks: FireworkSpark[];
}

export function SeasonalOverlay({
  theme,
  seasonalTheme,
  compact = false,
}: SeasonalOverlayProps) {
  const active = resolveActiveSeasonalTheme(seasonalTheme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    if (active === 'none' || compact) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let frameTick = 0;
    let snow: SnowParticle[] = [];
    let confetti: ConfettiParticle[] = [];
    let fireworks: FireworkBurst[] = [];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      snow = [];
      confetti = [];
      fireworks = [];

      if (active === 'christmas') {
        for (let i = 0; i < 42; i++) {
          snow.push({
            x: Math.random() * rect.width,
            y: Math.random() * rect.height,
            r: 1.5 + Math.random() * 2.6,
            vy: 0.35 + Math.random() * 0.65,
            vx: (Math.random() - 0.5) * 0.32,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.38 + Math.random() * 0.48,
          });
        }
      } else if (active === 'new_year') {
        const colors = ['#f59e0b', '#fbbf24', '#fcd34d', '#6366f1', '#f43f5e'];
        for (let i = 0; i < 34; i++) {
          confetti.push({
            x: Math.random() * rect.width,
            y: Math.random() * rect.height,
            size: 2.5 + Math.random() * 3.5,
            vy: 0.35 + Math.random() * 0.55,
            vx: (Math.random() - 0.5) * 0.35,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.045,
            color: colors[i % colors.length] ?? '#f59e0b',
            alpha: 0.32 + Math.random() * 0.42,
          });
        }
      }
    };

    const spawnFirework = (w: number, h: number) => {
      const side = Math.random() < 0.5 ? 0.14 : 0.86;
      const cx = w * (side + (Math.random() - 0.5) * 0.12);
      const cy = h * (0.18 + Math.random() * 0.26);
      const colors = ['#f59e0b', '#fbbf24', '#818cf8', '#fb7185'];
      const color = colors[Math.floor(Math.random() * colors.length)] ?? '#f59e0b';
      const sparks: FireworkSpark[] = [];
      for (let i = 0; i < 14; i++) {
        const angle = (Math.PI * 2 * i) / 14;
        const speed = 0.7 + Math.random() * 0.85;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
        });
      }
      fireworks.push({ color, sparks });
    };

    const tick = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w && h) {
        ctx.clearRect(0, 0, w, h);
        frameTick += 1;

        if (active === 'christmas') {
          for (const p of snow) {
            p.y += p.vy;
            p.x += p.vx + Math.sin(frameTick * 0.015 + p.phase) * 0.25;
            if (p.y > h + 6) {
              p.y = -6;
              p.x = Math.random() * w;
            }
            if (p.x < -6) p.x = w + 6;
            if (p.x > w + 6) p.x = -6;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fillStyle = isDark
              ? `rgba(255, 255, 255, ${p.alpha})`
              : `rgba(148, 163, 184, ${p.alpha * 0.72})`;
            ctx.fill();
          }
        } else if (active === 'new_year') {
          for (const p of confetti) {
            p.y += p.vy;
            p.x += p.vx;
            p.rot += p.vrot;
            if (p.y > h + 8) {
              p.y = -8;
              p.x = Math.random() * w;
            }
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
            ctx.restore();
          }

          if (frameTick % 120 === 0) spawnFirework(w, h);
          for (let i = fireworks.length - 1; i >= 0; i--) {
            const fw = fireworks[i];
            if (!fw) continue;
            let alive = false;
            for (const s of fw.sparks) {
              s.x += s.vx;
              s.y += s.vy;
              s.vy += 0.014;
              s.life -= 0.018;
              if (s.life > 0) {
                alive = true;
                ctx.beginPath();
                ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
                ctx.fillStyle = fw.color;
                ctx.globalAlpha = s.life * 0.65;
                ctx.fill();
              }
            }
            ctx.globalAlpha = 1;
            if (!alive) fireworks.splice(i, 1);
          }
        }
      }
      animId = window.requestAnimationFrame(tick);
    };

    resize();
    const ro = new ResizeObserver(() => resize());
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    animId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, [active, isDark, compact]);

  if (active === 'none') return null;

  const newYearNum = getNewYearDisplayYear();

  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden select-none"
      style={{ zIndex: 5 }}
      aria-hidden="true"
    >
      {!compact && <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />}

      {active === 'christmas' && (
        <>
          {/* Top-Left Pine Garland + Red Stocking + Ornament */}
          <svg
            className="absolute top-0 opacity-90"
            style={{ left: 'calc(16 * var(--u))', width: 'calc(210 * var(--u))', height: 'auto' }}
            viewBox="0 0 160 110"
            fill="none"
          >
            <path d="M0 10 Q 55 24, 145 4" stroke="#166534" strokeWidth="5" strokeLinecap="round" />
            <path
              d="M12 13 L 24 24 M34 16 L 44 27 M58 17 L 68 28 M84 15 L 94 25 M110 11 L 120 21"
              stroke="#15803d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="48" cy="17" r="3" fill="#dc2626" />
            <circle cx="54" cy="19" r="2.6" fill="#dc2626" />
            <circle cx="102" cy="13" r="3" fill="#dc2626" />
            <g className="seasonal-sway">
              <line x1="34" y1="16" x2="34" y2="28" stroke="#ca8a04" strokeWidth="1.5" />
              <rect x="22" y="28" width="24" height="9" rx="4" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
              <path
                d="M25 37 H43 V56 C43 63, 49 65, 53 68 C57 71, 55 79, 48 80 L32 80 C25 80, 23 74, 25 66 V37 Z"
                fill="#dc2626"
              />
              <path
                d="M46 65 C51 67, 55 72, 51 78"
                stroke="#fecaca"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.6"
              />
              <circle cx="34" cy="52" r="2.5" fill="#fef08a" />
            </g>
            <g className="seasonal-sway-slow">
              <line x1="88" y1="15" x2="88" y2="34" stroke="#ca8a04" strokeWidth="1.5" />
              <rect x="85" y="33" width="6" height="4" rx="1" fill="#eab308" />
              <circle cx="88" cy="45" r="9" fill="#b91c1c" />
              <circle cx="85" cy="42" r="2.5" fill="#fca5a5" opacity="0.65" />
            </g>
          </svg>

          {/* Top-Right Pine Garland + Small Red Stocking */}
          <svg
            className="absolute top-0 opacity-90"
            style={{ right: 'calc(16 * var(--u))', width: 'calc(185 * var(--u))', height: 'auto' }}
            viewBox="0 0 140 100"
            fill="none"
          >
            <path d="M140 10 Q 85 24, 10 4" stroke="#166534" strokeWidth="5" strokeLinecap="round" />
            <path
              d="M126 13 L 116 24 M102 16 L 92 27 M76 16 L 66 26 M48 13 L 38 22"
              stroke="#15803d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="92" cy="17" r="3" fill="#dc2626" />
            <circle cx="98" cy="15" r="2.5" fill="#dc2626" />
            <g className="seasonal-sway-slow">
              <line x1="106" y1="16" x2="106" y2="28" stroke="#ca8a04" strokeWidth="1.5" />
              <rect x="95" y="28" width="22" height="8" rx="4" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
              <path
                d="M98 36 H114 V53 C114 60, 109 62, 104 65 C100 68, 102 75, 109 76 L122 76 C128 76, 129 70, 126 63 L114 53 Z"
                fill="#15803d"
              />
              <path
                d="M98 36 H114 V56 C114 62, 110 66, 103 68 C97 70, 96 63, 98 56 Z"
                fill="#dc2626"
              />
            </g>
          </svg>

          {/* Bottom-Left Gift Boxes */}
          <svg
            className="absolute opacity-90"
            style={{
              bottom: 'calc(12 * var(--u))',
              left: 'calc(18 * var(--u))',
              width: 'calc(180 * var(--u))',
              height: 'auto',
            }}
            viewBox="0 0 140 82"
            fill="none"
          >
            <rect x="10" y="34" width="44" height="40" rx="4" fill="#dc2626" />
            <rect x="7" y="26" width="50" height="10" rx="3" fill="#b91c1c" />
            <rect x="29" y="26" width="6" height="48" fill="#facc15" />
            <path
              d="M32 26 C24 14, 14 20, 22 26 M32 26 C40 14, 50 20, 42 26"
              stroke="#facc15"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <rect x="58" y="44" width="34" height="30" rx="4" fill="#15803d" />
            <rect x="55" y="38" width="40" height="8" rx="2.5" fill="#166534" />
            <rect x="72" y="38" width="6" height="36" fill="#f87171" />
            <path
              d="M75 38 C69 29, 62 34, 68 38 M75 38 C81 29, 88 34, 82 38"
              stroke="#f87171"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>

          {/* Bottom-Right Gift Box */}
          <svg
            className="absolute opacity-85"
            style={{
              bottom: 'calc(12 * var(--u))',
              right: 'calc(18 * var(--u))',
              width: 'calc(150 * var(--u))',
              height: 'auto',
            }}
            viewBox="0 0 120 75"
            fill="none"
          >
            <rect x="64" y="34" width="38" height="34" rx="4" fill="#1d4ed8" />
            <rect x="61" y="27" width="44" height="9" rx="3" fill="#1e40af" />
            <rect x="80" y="27" width="6" height="41" fill="#fde047" />
            <path
              d="M83 27 C76 17, 68 22, 75 27 M83 27 C90 17, 98 22, 91 27"
              stroke="#fde047"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </>
      )}

      {active === 'new_year' && (
        <>
          {/* Top Gold Bunting */}
          <svg
            className="absolute top-0 inset-x-0 w-full opacity-85"
            style={{ height: 'calc(92 * var(--u))' }}
            viewBox="0 0 800 70"
            preserveAspectRatio="none"
            fill="none"
          >
            <path d="M0 6 Q 200 38, 400 10 Q 600 38, 800 6" stroke="#d97706" strokeWidth="2" opacity="0.65" />
            <polygon points="45,14 68,18 54,38" fill="#f59e0b" opacity="0.85" />
            <polygon points="95,21 118,23 105,43" fill="#fbbf24" opacity="0.75" />
            <polygon points="145,25 168,26 156,45" fill="#4353d6" opacity="0.65" />
            <polygon points="632,26 655,25 644,45" fill="#4353d6" opacity="0.65" />
            <polygon points="682,23 705,21 695,43" fill="#fbbf24" opacity="0.75" />
            <polygon points="732,18 755,14 746,38" fill="#f59e0b" opacity="0.85" />
          </svg>

          {/* Bottom-Left Gold Sparkle Ribbon */}
          <svg
            className="absolute opacity-80"
            style={{
              bottom: 'calc(14 * var(--u))',
              left: 'calc(20 * var(--u))',
              width: 'calc(160 * var(--u))',
              height: 'auto',
            }}
            viewBox="0 0 120 70"
            fill="none"
          >
            <path
              d="M18 56 Q 32 32, 56 44 T 95 28"
              stroke="#f59e0b"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray="4 4"
            />
            <path d="M26 24 L29 32 L37 35 L29 38 L26 46 L23 38 L15 35 L23 32 Z" fill="#f59e0b" />
            <path d="M58 18 L60 23 L65 25 L60 27 L58 32 L56 27 L51 25 L56 23 Z" fill="#fbbf24" />
          </svg>

          {/* Bottom-Right Subtle New Year Crest */}
          {!compact && (
            <div
              className="absolute inline-flex items-center font-bold tracking-wider rounded-full"
              style={{
                bottom: 'calc(18 * var(--u))',
                right: 'calc(24 * var(--u))',
                padding: 'calc(7 * var(--u)) calc(18 * var(--u))',
                gap: 'calc(8 * var(--u))',
                fontSize: 'calc(18 * var(--u))',
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                color: isDark ? '#fbbf24' : '#b45309',
              }}
            >
              <Sparkles style={{ width: 'calc(18 * var(--u))', height: 'calc(18 * var(--u))' }} />
              <span>HAPPY NEW YEAR {newYearNum}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
