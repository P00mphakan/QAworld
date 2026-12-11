import { useEffect, useRef, useState } from 'react';
import { Info, Trophy } from 'lucide-react';
import type { SlideType } from '../../../shared/types.js';
import { getLastSlideType, setLastSlideType } from '../../lib/storage.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface SlideTypePickerProps {
  open: boolean;
  isDeckEmpty: boolean;
  onClose: () => void;
  onSelect: (type: SlideType) => void;
}

interface SlideTypeItem {
  type: SlideType;
  label: string;
  thSub: string;
  enSub: string;
  section: 'interactive' | 'quiz';
}

const SLIDE_TYPE_ITEMS: SlideTypeItem[] = [
  {
    type: 'multiple_choice',
    label: 'Multiple Choice',
    thSub: 'เลือกคำตอบจากตัวเลือก แสดงผลเป็นกราฟแท่งแบบเรียลไทม์',
    enSub: 'Pick from options; results appear live as a bar chart.',
    section: 'interactive',
  },
  {
    type: 'wordcloud',
    label: 'Word Cloud',
    thSub: 'พิมพ์คำสั้นๆ แสดงผลเป็นกลุ่มคำขนาดตามความถี่แบบเรียลไทม์',
    enSub: 'Submit short words; larger words represent more answers.',
    section: 'interactive',
  },
  {
    type: 'open_ended',
    label: 'Open Ended',
    thSub: 'พิมพ์ข้อความยาวหรือความเห็น แสดงเป็นการ์ดข้อความบนหน้าจอ',
    enSub: 'Collect free-form thoughts shown as readable cards.',
    section: 'interactive',
  },
  {
    type: 'qa',
    label: 'Q&A',
    thSub: 'ผู้ฟังส่งคำถามและโหวตดันคำถามยอดนิยม พร้อมปุ่มติ๊กตอบแล้ว',
    enSub: 'Audience asks questions and upvotes favorites live.',
    section: 'interactive',
  },
  {
    type: 'pin_on_image',
    label: 'Pin on Image',
    thSub: 'แตะปักหมุดตำแหน่งบนภาพ พร้อมโซนเฉลยและตัวเลือก Heatmap',
    enSub: 'Tap on an image to drop pins, with optional target zone.',
    section: 'interactive',
  },
  {
    type: 'select_answer',
    label: 'Select Answer',
    thSub: 'ควิซเลือกตอบจับเวลา ตอบถูกและตอบเร็วรับคะแนน Leaderboard',
    enSub: 'Timed quiz options with speed & correctness scoring.',
    section: 'quiz',
  },
  {
    type: 'type_answer',
    label: 'Type Answer',
    thSub: 'ควิซพิมพ์คำตอบจับเวลา ตรวจคำเฉลยอัตโนมัติและอนุมัติคำเพิ่มได้',
    enSub: 'Timed free-text quiz with accepted answers & points.',
    section: 'quiz',
  },
  {
    type: 'leaderboard',
    label: 'Leaderboard',
    thSub: 'เวทีรับรางวัล Top 5 + ริบบิ้นฉลอง + รายชื่อคะแนนทั้งหมด',
    enSub: 'Live Top-5 awards podium with confetti and full participant ranking.',
    section: 'quiz',
  },
];

function SlideTypeIcon({ type }: { type: SlideType }) {
  switch (type) {
    case 'multiple_choice':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="10" width="4" height="8" rx="1.5" fill="#4353D6" />
          <rect x="8" y="6" width="4" height="12" rx="1.5" fill="#4353D6" />
          <rect x="14" y="2" width="4" height="16" rx="1.5" fill="#4353D6" />
        </svg>
      );
    case 'wordcloud':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <circle cx="7" cy="7" r="4" fill="#E5566A" />
          <circle cx="13" cy="7" r="4" fill="#E5566A" />
          <circle cx="7" cy="13" r="4" fill="#E5566A" />
          <circle cx="13" cy="13" r="4" fill="#E5566A" />
        </svg>
      );
    case 'open_ended':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="3" width="16" height="11" rx="3" fill="#0F7F72" />
          <path d="M6 14v4l4-4H6z" fill="#0F7F72" />
          <rect x="5" y="6.5" width="10" height="1.6" rx="0.8" fill="#FFFFFF" />
          <rect x="5" y="9.5" width="6.5" height="1.6" rx="0.8" fill="#FFFFFF" />
        </svg>
      );
    case 'qa':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="3" width="12" height="9" rx="2.5" fill="#7A4BD0" />
          <rect x="6" y="8" width="12" height="9" rx="2.5" fill="#A882F0" />
          <circle cx="10" cy="12.5" r="1.2" fill="#FFFFFF" />
          <circle cx="14" cy="12.5" r="1.2" fill="#FFFFFF" />
        </svg>
      );
    case 'pin_on_image':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="4" width="16" height="13" rx="2.5" fill="#1F6FB8" opacity="0.2" />
          <path d="M10 2a4.5 4.5 0 0 0-4.5 4.5c0 3.4 4.5 8.5 4.5 8.5s4.5-5.1 4.5-8.5A4.5 4.5 0 0 0 10 2z" fill="#1F6FB8" />
          <circle cx="10" cy="6.5" r="1.8" fill="#FFFFFF" />
        </svg>
      );
    case 'select_answer':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="2" width="16" height="16" rx="4" fill="#177A4C" />
          <path d="M6 10.2l2.6 2.6L14 7.4" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'type_answer':
      return (
        <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
          <rect x="2" y="4" width="16" height="12" rx="3" fill="#D97706" />
          <path d="M6 8h8M10 8v5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'leaderboard':
      return <Trophy className="w-5 h-5 shrink-0 text-[#D97706]" aria-hidden="true" />;
  }
}

export function SlideTypePicker({
  open,
  isDeckEmpty,
  onClose,
  onSelect,
}: SlideTypePickerProps) {
  const defaultType: SlideType = isDeckEmpty ? 'wordcloud' : getLastSlideType();
  const [hovered, setHovered] = useState<SlideType>(defaultType);
  const btnRefs = useRef<Partial<Record<SlideType, HTMLButtonElement | null>>>({});

  useEffect(() => {
    if (!open) return;
    setHovered(defaultType);
    const id = window.setTimeout(() => {
      btnRefs.current[defaultType]?.focus();
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, defaultType]);

  const choose = (type: SlideType) => {
    setLastSlideType(type);
    onSelect(type);
    onClose();
  };

  const handleArrowNav = (current: SlideType, e: React.KeyboardEvent) => {
    const idx = SLIDE_TYPE_ITEMS.findIndex((i) => i.type === current);
    if (idx < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = SLIDE_TYPE_ITEMS[(idx + 1) % SLIDE_TYPE_ITEMS.length]!;
      setHovered(next.type);
      btnRefs.current[next.type]?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const prev =
        SLIDE_TYPE_ITEMS[(idx - 1 + SLIDE_TYPE_ITEMS.length) % SLIDE_TYPE_ITEMS.length]!;
      setHovered(prev.type);
      btnRefs.current[prev.type]?.focus();
    }
  };

  const interactiveItems = SLIDE_TYPE_ITEMS.filter((i) => i.section === 'interactive');
  const quizItems = SLIDE_TYPE_ITEMS.filter((i) => i.section === 'quiz');
  const activeMeta = SLIDE_TYPE_ITEMS.find((i) => i.type === hovered) ?? SLIDE_TYPE_ITEMS[0]!;

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ml-muted)]">
          <span>เลือกประเภทสไลด์ · Choose slide type</span>
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      }
      className="picker-dialog w-[460px]"
      bodyClassName="p-6"
    >
      <div className="mt-4 space-y-4">
        {/* Section 1: Interactive questions */}
        <div>
          <div className="text-xs font-semibold text-[var(--ml-muted)] mb-2">
            Interactive questions
          </div>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Interactive questions">
            {interactiveItems.map((item) => (
              <button
                key={item.type}
                ref={(el) => {
                  btnRefs.current[item.type] = el;
                }}
                type="button"
                onMouseEnter={() => setHovered(item.type)}
                onFocus={() => setHovered(item.type)}
                onKeyDown={(e) => handleArrowNav(item.type, e)}
                onClick={() => choose(item.type)}
                className={`flex items-center gap-2.5 h-10 px-3 rounded-full text-sm font-medium text-[var(--ml-ink)] transition-colors cursor-pointer text-left ${
                  hovered === item.type
                    ? 'bg-[var(--ml-surface-hover)]'
                    : 'hover:bg-[var(--ml-surface-hover)]'
                }`}
              >
                <SlideTypeIcon type={item.type} />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Section 2: Quiz competitions */}
        <div>
          <div className="text-xs font-semibold text-[var(--ml-muted)] mb-2">
            Quiz competitions
          </div>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Quiz competitions">
            {quizItems.map((item) => (
              <button
                key={item.type}
                ref={(el) => {
                  btnRefs.current[item.type] = el;
                }}
                type="button"
                onMouseEnter={() => setHovered(item.type)}
                onFocus={() => setHovered(item.type)}
                onKeyDown={(e) => handleArrowNav(item.type, e)}
                onClick={() => choose(item.type)}
                className={`flex items-center gap-2.5 h-10 px-3 rounded-full text-sm font-medium text-[var(--ml-ink)] transition-colors cursor-pointer text-left ${
                  hovered === item.type
                    ? 'bg-[var(--ml-surface-hover)]'
                    : 'hover:bg-[var(--ml-surface-hover)]'
                }`}
              >
                <SlideTypeIcon type={item.type} />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Preview card */}
        <div className="rounded-xl bg-[var(--ml-workspace)] p-3.5 text-sm text-[var(--ml-ink-2)] leading-[1.5]">
          <div className="font-semibold text-[var(--ml-ink)]">{activeMeta.label}</div>
          <div className="mt-0.5 text-xs sm:text-sm">{activeMeta.thSub}</div>
          <div lang="en" className="text-xs text-[var(--ml-muted)] mt-0.5">
            {activeMeta.enSub}
          </div>
        </div>
      </div>
    </NativeDialog>
  );
}
