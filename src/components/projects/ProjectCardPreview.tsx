import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Folder, Radio } from 'lucide-react';
import { formatRoomCode } from '../../../shared/roomCode.js';
import type { DeckSummary, ProjectFolder } from '../../../shared/types.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import { SlideStage } from '../results/SlideStage.js';

interface ProjectCardPreviewProps {
  deck: DeckSummary;
  folder?: ProjectFolder;
  showFolderBadge: boolean;
  onOpenProject: () => void;
  onOpenFolder?: (folderId: string) => void;
}

export function ProjectCardPreview({
  deck,
  folder,
  showFolderBadge,
  onOpenProject,
  onOpenFolder,
}: ProjectCardPreviewProps) {
  const slides = deck.previewSlides ?? [];
  const hasMultiple = slides.length > 1;
  const [activeIdx, setActiveIdx] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);

  // Clamp index if slides change
  const safeIdx = slides.length > 0 ? activeIdx % slides.length : 0;
  const currentSlide = slides[safeIdx] ?? null;

  // Auto-cycle slides gently while hovering over multi-slide project cards
  useEffect(() => {
    if (!hovered || !hasMultiple || manualPaused) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, [hovered, hasMultiple, manualPaused, slides.length]);

  const handleStep = (delta: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setManualPaused(true);
    setActiveIdx((prev) => (prev + delta + slides.length) % slides.length);
  };

  return (
    <div
      onClick={onOpenProject}
      onMouseEnter={() => {
        setHovered(true);
        setManualPaused(false);
      }}
      onMouseLeave={() => {
        setHovered(false);
        setManualPaused(false);
        setActiveIdx(0);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenProject();
        }
      }}
      className="relative aspect-[16/9] rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:border-[var(--ml-primary)] hover:shadow-[var(--shadow-2)] transition-all cursor-pointer overflow-hidden select-none"
    >
      {/* Live Slide Thumbnail Stage — real responses only (never fake sample data) */}
      {currentSlide ? (
        <div className="absolute inset-0 w-full h-full pointer-events-none">
          <SlideStage
            slide={currentSlide}
            aggregate={deck.previewAggregates?.[currentSlide.id]}
            theme={deck.theme ?? 'light'}
            mode="thumbnail"
            showSample={false}
          />
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--ml-workspace)]/40 text-[var(--ml-muted)]">
          <BrandLogo size={20} />
          <span className="text-xs">ยังไม่มีสไลด์</span>
        </div>
      )}

      {/* Subtle bottom scrim for badge legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/15 via-black/5 to-transparent"
      />

      {/* Multi-slide prev/next arrows on hover */}
      {hasMultiple && (
        <>
          <button
            type="button"
            aria-label="สไลด์ก่อนหน้า"
            onClick={(e) => handleStep(-1, e)}
            className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-[var(--ml-ink)] shadow-sm border border-[var(--ml-divider)] inline-flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="สไลด์ถัดไป"
            onClick={(e) => handleStep(1, e)}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 hover:bg-white text-[var(--ml-ink)] shadow-sm border border-[var(--ml-divider)] inline-flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Bottom Bar: Room Code, Slide Count, Dots, Folder & LIVE */}
      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-2 py-0.5 rounded-full bg-white/92 backdrop-blur-[2px] text-[var(--ml-primary)] font-bold tabular-nums shadow-xs border border-[var(--ml-primary)]/15 shrink-0">
            {formatRoomCode(deck.roomCode)}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-[2px] text-[var(--ml-ink-2)] font-semibold tabular-nums shadow-xs border border-black/5 shrink-0">
            {hasMultiple ? `${safeIdx + 1}/${deck.slideCount} สไลด์` : `${deck.slideCount} สไลด์`}
          </span>
        </div>

        {hasMultiple && (
          <div
            aria-hidden="true"
            className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-white/80 backdrop-blur-[2px]"
          >
            {slides.map((s, i) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all ${
                  i === safeIdx
                    ? 'w-3.5 bg-[var(--ml-primary)]'
                    : 'w-1.5 bg-[var(--ml-ink-2)]/30'
                }`}
              />
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 min-w-0">
          {showFolderBadge && folder && onOpenFolder && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenFolder(folder.id);
              }}
              title={`อยู่ในโฟลเดอร์ ${folder.name}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF6E6]/95 text-[#B45309] text-[11px] font-semibold max-w-[120px] truncate hover:bg-[#FDE8C3] shadow-xs cursor-pointer"
            >
              <Folder
                className="w-3 h-3 text-[#F5A623] fill-[#F5A623] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">{folder.name}</span>
            </button>
          )}
          {deck.isLive && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--ml-danger-soft)]/95 text-[var(--ml-accent)] text-[11px] font-bold shrink-0 shadow-xs">
              <Radio className="w-3 h-3" aria-hidden="true" />
              LIVE
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
