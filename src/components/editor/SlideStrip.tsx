import { useState } from 'react';
import {
  Plus,
  MoreHorizontal,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
  LayoutGrid,
} from 'lucide-react';
import type {
  MultipleChoiceAggregate,
  Slide,
  SlideAggregate,
  SlideId,
  ThemeId,
  WordCloudAggregate,
} from '../../../shared/types.js';
import { SlideStage } from '../results/SlideStage.js';

interface SlideStripProps {
  slides: Slide[];
  selectedSlideId: SlideId | null;
  activeLiveSlideId: SlideId | null;
  isLive: boolean;
  theme: ThemeId;
  aggregates: Record<SlideId, SlideAggregate>;
  gridOpen: boolean;
  onToggleGrid: () => void;
  onSelectSlide: (slideId: SlideId) => void;
  onNewSlide: () => void;
  onDuplicateSlide: (slideId: SlideId) => void;
  onDeleteSlide: (slideId: SlideId) => void;
  onReorderSlides: (nextIds: SlideId[]) => void;
  onFocusCanvasTitle?: () => void;
}

function getSlideResponseCount(slide: Slide, agg?: SlideAggregate): number {
  if (!agg) return 0;
  if (slide.type === 'wordcloud' && agg.type === 'wordcloud') {
    return (agg as WordCloudAggregate).totalEntries;
  }
  if (slide.type === 'multiple_choice' && agg.type === 'multiple_choice') {
    return (agg as MultipleChoiceAggregate).respondents;
  }
  return 0;
}

export function SlideStrip({
  slides,
  selectedSlideId,
  activeLiveSlideId,
  isLive,
  theme,
  aggregates,
  gridOpen,
  onToggleGrid,
  onSelectSlide,
  onNewSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onReorderSlides,
  onFocusCanvasTitle,
}: SlideStripProps) {
  const [menuSlideId, setMenuSlideId] = useState<SlideId | null>(null);
  const [dragId, setDragId] = useState<SlideId | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const moveSlide = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= slides.length) return;
    const ids = slides.map((s) => s.id);
    const [removed] = ids.splice(idx, 1);
    ids.splice(target, 0, removed!);
    onReorderSlides(ids);
  };

  const handleOptionKeyDown = (idx: number, slide: Slide, e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (e.altKey) {
        moveSlide(idx, 1);
      } else if (idx + 1 < slides.length) {
        onSelectSlide(slides[idx + 1]!.id);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (e.altKey) {
        moveSlide(idx, -1);
      } else if (idx - 1 >= 0) {
        onSelectSlide(slides[idx - 1]!.id);
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onDeleteSlide(slide.id);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onFocusCanvasTitle?.();
    }
  };

  return (
    <nav
      aria-label="สไลด์"
      className="bg-[var(--ml-workspace)] border-r border-[var(--ml-divider)] flex flex-row lg:flex-col items-center lg:items-stretch w-full lg:w-[132px] shrink-0 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto px-2 py-2 lg:py-3 gap-2"
    >
      <div className="shrink-0 lg:px-1">
        <button
          type="button"
          onClick={onNewSlide}
          className="w-auto lg:w-full h-9 px-3 rounded-full bg-[var(--ml-canvas)] text-[var(--ml-ink)] text-xs font-semibold shadow-[var(--shadow-1)] hover:bg-[var(--ml-surface-hover)] transition-colors inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>สไลด์ใหม่</span>
        </button>
      </div>

      <div
        role="listbox"
        aria-label="รายการสไลด์"
        aria-orientation="vertical"
        className="flex flex-row lg:flex-col flex-1 gap-2 lg:gap-2.5 lg:mt-1"
      >
        {slides.map((slide, idx) => {
          const isSelected = slide.id === selectedSlideId;
          const isSlideLive = isLive && activeLiveSlideId === slide.id;
          const count = getSlideResponseCount(slide, aggregates[slide.id]);

          return (
            <div
              key={slide.id}
              draggable
              onDragStart={(e) => {
                setDragId(slide.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', slide.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDropIndex(idx);
              }}
              onDragLeave={() => {
                setDropIndex((curr) => (curr === idx ? null : curr));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const sourceId = dragId || e.dataTransfer.getData('text/plain');
                setDragId(null);
                setDropIndex(null);
                if (!sourceId || sourceId === slide.id) return;
                const ids = slides.map((s) => s.id);
                const from = ids.indexOf(sourceId);
                if (from === -1) return;
                ids.splice(from, 1);
                ids.splice(idx, 0, sourceId);
                onReorderSlides(ids);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropIndex(null);
              }}
              className={`group relative flex items-start gap-1.5 shrink-0 ${
                dropIndex === idx && dragId !== slide.id
                  ? 'ring-2 ring-[var(--ml-primary)] rounded-lg'
                  : ''
              }`}
            >
              <span
                className={`w-4 text-right text-xs tabular-nums pt-0.5 shrink-0 ${
                  isSelected
                    ? 'font-bold text-[var(--ml-primary)]'
                    : 'font-medium text-[var(--ml-muted)]'
                }`}
              >
                {idx + 1}
              </span>

              <div className="relative flex flex-col items-center">
                <div
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => {
                    setMenuSlideId(null);
                    onSelectSlide(slide.id);
                  }}
                  onKeyDown={(e) => handleOptionKeyDown(idx, slide, e)}
                  className={`relative w-[88px] aspect-[16/9] rounded-[6px] overflow-hidden cursor-pointer transition-all ${
                    isSelected
                      ? 'ring-2 ring-[var(--ml-primary)] shadow-[var(--shadow-1)]'
                      : 'shadow-[var(--shadow-1)] hover:ring-1 hover:ring-[var(--ml-border-field)]'
                  }`}
                >
                  <div className="w-full h-full pointer-events-none">
                    <SlideStage
                      slide={slide}
                      aggregate={aggregates[slide.id]}
                      theme={theme}
                      mode="thumbnail"
                      showSample={count === 0}
                    />
                  </div>

                  {/* Live dot */}
                  {isSlideLive && (
                    <span
                      title="กำลังนำเสนอ"
                      className="absolute top-1 left-1 w-2 h-2 rounded-full bg-[var(--ml-accent)] ring-2 ring-white"
                    />
                  )}

                  {/* Slide type mini icon bottom-right */}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 right-1 bg-white/90 rounded px-0.5 py-0.5 shadow-xs"
                  >
                    {slide.type === 'wordcloud' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <circle cx="5" cy="5" r="2.6" fill="#E5566A" />
                        <circle cx="9" cy="5" r="2.6" fill="#E5566A" />
                        <circle cx="5" cy="9" r="2.6" fill="#E5566A" />
                        <circle cx="9" cy="9" r="2.6" fill="#E5566A" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="7" width="3" height="6" rx="1" fill="#4353D6" />
                        <rect x="5.5" y="4" width="3" height="9" rx="1" fill="#4353D6" />
                        <rect x="10" y="1" width="3" height="12" rx="1" fill="#4353D6" />
                      </svg>
                    )}
                  </span>
                </div>

                {count > 0 && (
                  <span className="text-[11px] text-[var(--ml-muted)] tabular-nums mt-0.5">
                    {count}
                  </span>
                )}

                {/* Kebab button */}
                <button
                  type="button"
                  aria-label={`ตัวเลือกสไลด์ ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuSlideId((curr) => (curr === slide.id ? null : slide.id));
                  }}
                  className="hidden group-hover:inline-flex focus-visible:inline-flex absolute -top-1 -right-1 w-5 h-5 rounded-full bg-white shadow-[var(--shadow-1)] items-center justify-center text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)] cursor-pointer"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {menuSlideId === slide.id && (
                  <div
                    role="menu"
                    className="absolute left-full top-0 ml-1 z-[var(--z-popover)] w-36 rounded-xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-1 text-xs"
                    onMouseLeave={() => setMenuSlideId(null)}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuSlideId(null);
                        onDuplicateSlide(slide.id);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      ทำสำเนา
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={idx === 0}
                      onClick={() => {
                        setMenuSlideId(null);
                        moveSlide(idx, -1);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--ml-surface-hover)] disabled:opacity-40 flex items-center gap-2 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ย้ายขึ้น
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={idx === slides.length - 1}
                      onClick={() => {
                        setMenuSlideId(null);
                        moveSlide(idx, 1);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--ml-surface-hover)] disabled:opacity-40 flex items-center gap-2 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      ย้ายลง
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuSlideId(null);
                        onDeleteSlide(slide.id);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] flex items-center gap-2 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ลบสไลด์
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom grid overview toggle */}
      <div className="shrink-0 lg:pt-2 lg:border-t lg:border-[var(--ml-divider)] flex justify-center">
        <button
          type="button"
          onClick={onToggleGrid}
          aria-pressed={gridOpen}
          title="มุมมองตารางสไลด์ทั้งหมด"
          className={`w-9 h-9 rounded-lg inline-flex items-center justify-center transition-colors cursor-pointer ${
            gridOpen
              ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]'
              : 'text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)]'
          }`}
        >
          <LayoutGrid className="w-4 h-4" aria-hidden="true" />
          <span className="sr-only">มุมมองตารางสไลด์</span>
        </button>
      </div>
    </nav>
  );
}
