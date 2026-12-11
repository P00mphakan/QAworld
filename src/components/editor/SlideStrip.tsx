import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  MoreHorizontal,
  Copy,
  ArrowUp,
  ArrowDown,
  Trash2,
  LayoutGrid,
  Trophy,
} from 'lucide-react';
import type {
  Slide,
  SlideAggregate,
  SlideId,
  ThemeId,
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

interface MenuAnchor {
  slideId: SlideId;
  idx: number;
  left: number;
  top: number;
}

function getSlideResponseCount(_slide: Slide, agg?: SlideAggregate): number {
  if (!agg) return 0;
  switch (agg.type) {
    case 'wordcloud':
      return agg.totalEntries;
    case 'multiple_choice':
    case 'select_answer':
      return agg.respondents;
    case 'open_ended':
      return agg.totalEntries;
    case 'qa':
      return agg.totalQuestions;
    case 'pin_on_image':
      return agg.totalPins;
    case 'type_answer':
      return agg.totalEntries;
    case 'leaderboard':
      return agg.totalParticipants;
  }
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
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchor | null>(null);
  const [dragId, setDragId] = useState<SlideId | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [stripWidth, setStripWidth] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('dentqalive_strip_width'));
      if (Number.isFinite(saved) && saved >= 120 && saved <= 340) return saved;
    } catch {
      // ignore storage errors
    }
    return 148;
  });
  const [resizing, setResizing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = stripWidth;
    setResizing(true);
    let latestW = startW;

    const onMove = (ev: PointerEvent) => {
      latestW = Math.round(Math.min(340, Math.max(120, startW + (ev.clientX - startX))));
      setStripWidth(latestW);
    };
    const onUp = () => {
      setResizing(false);
      try {
        window.localStorage.setItem('dentqalive_strip_width', String(latestW));
      } catch {
        // ignore
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    if (!menuAnchor) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (menuRef.current && target && !menuRef.current.contains(target)) {
        if (target.closest('[data-slide-menu-trigger="true"]')) return;
        setMenuAnchor(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuAnchor(null);
      }
    };
    const onScrollOrResize = () => {
      setMenuAnchor(null);
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [menuAnchor]);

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

  const openMenuFor = (slideId: SlideId, idx: number, triggerEl: HTMLElement) => {
    if (menuAnchor?.slideId === slideId) {
      setMenuAnchor(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 152;
    const menuHeight = 160;
    const left = Math.min(
      Math.max(8, rect.right + 6),
      window.innerWidth - menuWidth - 8,
    );
    const top = Math.min(
      Math.max(8, rect.top),
      window.innerHeight - menuHeight - 8,
    );
    setMenuAnchor({ slideId, idx, left, top });
  };

  return (
    <div
      className="relative flex flex-row w-full lg:w-[var(--strip-w)] shrink-0"
      style={{ '--strip-w': `${stripWidth}px` } as CSSProperties}
    >
      <nav
        aria-label="สไลด์"
        className="bg-[var(--ml-workspace)] border-r border-[var(--ml-divider)] flex flex-row lg:flex-col items-center lg:items-stretch w-full min-w-0 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto px-2 py-2 lg:py-3 gap-2"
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

              <div className="relative flex flex-col items-center lg:flex-1 lg:min-w-0">
                <div
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => {
                    setMenuAnchor(null);
                    onSelectSlide(slide.id);
                  }}
                  onKeyDown={(e) => handleOptionKeyDown(idx, slide, e)}
                  className={`relative w-[88px] lg:w-full aspect-[16/9] rounded-[6px] overflow-hidden cursor-pointer transition-all ${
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
                    ) : slide.type === 'multiple_choice' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="7" width="3" height="6" rx="1" fill="#4353D6" />
                        <rect x="5.5" y="4" width="3" height="9" rx="1" fill="#4353D6" />
                        <rect x="10" y="1" width="3" height="12" rx="1" fill="#4353D6" />
                      </svg>
                    ) : slide.type === 'open_ended' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="2" width="12" height="8" rx="2" fill="#0F7F72" />
                        <path d="M4 10v3l3-3H4z" fill="#0F7F72" />
                      </svg>
                    ) : slide.type === 'qa' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="2" width="9" height="6" rx="1.5" fill="#7A4BD0" />
                        <rect x="4" y="6" width="9" height="6" rx="1.5" fill="#A882F0" />
                      </svg>
                    ) : slide.type === 'pin_on_image' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <circle cx="7" cy="5.5" r="3.5" fill="#1F6FB8" />
                        <path d="M7 13L4.2 7.5h5.6L7 13z" fill="#1F6FB8" />
                      </svg>
                    ) : slide.type === 'select_answer' ? (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="1" width="12" height="12" rx="3" fill="#177A4C" />
                        <path d="M4 7l2 2 4-4" fill="none" stroke="#FFF" strokeWidth="1.8" />
                      </svg>
                    ) : slide.type === 'leaderboard' ? (
                      <Trophy className="w-2.5 h-2.5 text-[#D97706]" aria-hidden="true" />
                    ) : (
                      <svg viewBox="0 0 14 14" className="w-2.5 h-2.5">
                        <rect x="1" y="2" width="12" height="10" rx="2" fill="#D97706" />
                        <path d="M4 5.5h6M7 5.5v4" stroke="#FFF" strokeWidth="1.6" />
                      </svg>
                    )}
                  </span>
                </div>

                {count > 0 && (
                  <span className="text-[11px] text-[var(--ml-muted)] tabular-nums mt-0.5">
                    {count}
                  </span>
                )}

                {/* Kebab button — visible when selected or hovered */}
                <button
                  type="button"
                  data-slide-menu-trigger="true"
                  aria-label={`ตัวเลือกสไลด์ ${idx + 1}`}
                  aria-expanded={menuAnchor?.slideId === slide.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    openMenuFor(slide.id, idx, e.currentTarget);
                  }}
                  className={`${
                    isSelected || menuAnchor?.slideId === slide.id
                      ? 'inline-flex'
                      : 'hidden group-hover:inline-flex focus-visible:inline-flex'
                  } absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white shadow-[var(--shadow-1)] border border-[var(--ml-divider)] items-center justify-center text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)] cursor-pointer z-10`}
                >
                  <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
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

      {/* Portal-rendered menu so overflow-y-auto on the strip never clips it */}
      {menuAnchor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`เมนูสไลด์ ${menuAnchor.idx + 1}`}
            style={{
              position: 'fixed',
              left: `${menuAnchor.left}px`,
              top: `${menuAnchor.top}px`,
              zIndex: 60,
            }}
            className="w-38 rounded-xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-1 text-xs"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = menuAnchor.slideId;
                setMenuAnchor(null);
                onDuplicateSlide(id);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              ทำสำเนา
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={menuAnchor.idx === 0}
              onClick={() => {
                const idx = menuAnchor.idx;
                setMenuAnchor(null);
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
              disabled={menuAnchor.idx >= slides.length - 1}
              onClick={() => {
                const idx = menuAnchor.idx;
                setMenuAnchor(null);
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
                const id = menuAnchor.slideId;
                setMenuAnchor(null);
                onDeleteSlide(id);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              ลบสไลด์
            </button>
          </div>,
          document.body,
        )}
      </nav>

      {/* Draggable resize divider on Desktop (lg+) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="ปรับขนาดแถบสไลด์"
        aria-valuemin={120}
        aria-valuemax={340}
        aria-valuenow={stripWidth}
        title="ลากเพื่อขยาย/ย่อแถบสไลด์ (ดับเบิลคลิกเพื่อรีเซ็ต)"
        onPointerDown={startResize}
        onDoubleClick={() => {
          setStripWidth(148);
          try {
            window.localStorage.setItem('dentqalive_strip_width', '148');
          } catch {
            // ignore
          }
        }}
        className="hidden lg:flex items-center justify-center absolute top-0 bottom-0 -right-1.5 w-3 cursor-col-resize select-none z-20 group/resize"
      >
        <div
          className={`w-[3px] h-12 rounded-full transition-colors ${
            resizing
              ? 'bg-[var(--ml-primary)] h-full rounded-none'
              : 'bg-transparent group-hover/resize:bg-[var(--ml-primary)]/70'
          }`}
        />
      </div>
    </div>
  );
}
