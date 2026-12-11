import { useState } from 'react';
import { Undo2, Trash2, AlertCircle } from 'lucide-react';
import type { PinPoint, PublicSlide } from '../../../shared/types.js';

type PinPublicSlide = Extract<PublicSlide, { type: 'pin_on_image' }>;

interface PinOnImageFormProps {
  slide: PinPublicSlide;
  initialPins?: PinPoint[];
  submitting: boolean;
  error: string | null;
  onSubmitPins: (pins: PinPoint[]) => Promise<boolean>;
}

export function PinOnImageForm({
  slide,
  initialPins = [],
  submitting,
  error,
  onSubmitPins,
}: PinOnImageFormProps) {
  const maxPins = slide.settings.pinsPerParticipant;
  const [pins, setPins] = useState<PinPoint[]>(initialPins);

  const handleImageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    const clamped: PinPoint = {
      x: Math.max(0, Math.min(100, x)),
      y: Math.max(0, Math.min(100, y)),
    };

    setPins((curr) => {
      if (maxPins === 1) return [clamped];
      if (curr.length >= maxPins) {
        return [...curr.slice(1), clamped];
      }
      return [...curr, clamped];
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pins.length === 0) return;
    await onSubmitPins(pins);
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <div className="space-y-3 flex-1">
        <div>
          <h1 className="m-0 text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)]">
            {slide.question}
          </h1>
          <p className="m-0 mt-1 text-sm text-[var(--ml-muted)]">
            แตะบนรูปภาพเพื่อปักหมุด ({pins.length}/{maxPins} หมุด)
          </p>
        </div>

        {!slide.settings.imageUrl ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-[var(--ml-muted)] shadow-[var(--shadow-1)]">
            ผู้นำเสนอยังไม่ได้อัปโหลดรูปภาพสำหรับสไลด์นี้
          </div>
        ) : (
          <div className="space-y-2">
            <div
              onClick={handleImageTap}
              role="button"
              tabIndex={0}
              aria-label="แตะบนภาพเพื่อปักหมุด"
              className="relative rounded-2xl overflow-hidden bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] cursor-crosshair select-none touch-manipulation"
            >
              <img
                src={slide.settings.imageUrl}
                alt="ภาพสำหรับปักหมุด"
                className="block w-full h-auto"
                draggable={false}
              />

              {slide.answerRevealed && slide.settings.targetZone && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <circle
                    cx={slide.settings.targetZone.x}
                    cy={slide.settings.targetZone.y}
                    r={slide.settings.targetZone.radius}
                    fill="rgba(23, 122, 76, 0.2)"
                    stroke="#177A4C"
                    strokeWidth="1.2"
                    strokeDasharray="2 1.5"
                  />
                </svg>
              )}

              {pins.map((pin, idx) => (
                <div
                  key={idx}
                  style={{
                    position: 'absolute',
                    left: `${pin.x}%`,
                    top: `${pin.y}%`,
                    transform: 'translate(-50%, -100%)',
                  }}
                  className="pointer-events-none"
                >
                  <div className="relative flex flex-col items-center">
                    <span className="w-7 h-7 rounded-full bg-[var(--ml-primary)] text-white text-xs font-bold flex items-center justify-center ring-2 ring-white shadow-md">
                      {idx + 1}
                    </span>
                    <span className="w-1.5 h-2 bg-[var(--ml-primary)] rounded-b-full -mt-0.5" />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={pins.length === 0}
                onClick={() => setPins((curr) => curr.slice(0, -1))}
                className="h-9 px-3 rounded-full bg-white border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-ink)] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                ย้อนกลับ
              </button>
              <button
                type="button"
                disabled={pins.length === 0}
                onClick={() => setPins([])}
                className="h-9 px-3 rounded-full bg-white border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-danger)] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                ล้างหมุด
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 pt-4 pb-2 bg-[var(--ml-workspace)]">
        <button
          type="submit"
          disabled={submitting || pins.length === 0 || !slide.settings.imageUrl}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'กำลังส่ง…' : 'ส่งตำแหน่งหมุด'}
        </button>
      </div>
    </form>
  );
}
