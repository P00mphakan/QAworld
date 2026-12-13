import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Keyboard,
  MapPin,
  MessageSquareText,
  MessagesSquare,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { SlideType } from '../../../shared/types.js';

interface SlideTypeOption {
  type: SlideType;
  label: string;
  section: 'interactive' | 'quiz';
  icon: LucideIcon;
  iconBg: string;
  iconColor: string;
}

const SLIDE_TYPE_OPTIONS: readonly SlideTypeOption[] = [
  {
    type: 'wordcloud',
    label: 'Word Cloud',
    section: 'interactive',
    icon: Cloud,
    iconBg: 'bg-[#EEF2FF]',
    iconColor: 'text-[#4353D6]',
  },
  {
    type: 'multiple_choice',
    label: 'Multiple Choice',
    section: 'interactive',
    icon: BarChart3,
    iconBg: 'bg-[#EFF6FF]',
    iconColor: 'text-[#2563EB]',
  },
  {
    type: 'open_ended',
    label: 'Open Ended',
    section: 'interactive',
    icon: MessageSquareText,
    iconBg: 'bg-[#FFF1F2]',
    iconColor: 'text-[#E11D48]',
  },
  {
    type: 'qa',
    label: 'Q&A',
    section: 'interactive',
    icon: MessagesSquare,
    iconBg: 'bg-[#FFF7ED]',
    iconColor: 'text-[#EA580C]',
  },
  {
    type: 'pin_on_image',
    label: 'Pin on Image',
    section: 'interactive',
    icon: MapPin,
    iconBg: 'bg-[#F5F3FF]',
    iconColor: 'text-[#7C3AED]',
  },
  {
    type: 'select_answer',
    label: 'Select Answer',
    section: 'quiz',
    icon: CheckCircle2,
    iconBg: 'bg-[#EEF2FF]',
    iconColor: 'text-[#4F46E5]',
  },
  {
    type: 'type_answer',
    label: 'Type Answer',
    section: 'quiz',
    icon: Keyboard,
    iconBg: 'bg-[#ECFDF5]',
    iconColor: 'text-[#059669]',
  },
  {
    type: 'leaderboard',
    label: 'Leaderboard',
    section: 'quiz',
    icon: Trophy,
    iconBg: 'bg-[#FFFBEB]',
    iconColor: 'text-[#D97706]',
  },
] as const;

interface SlideTypeSelectProps {
  id?: string;
  value: SlideType;
  onChange: (next: SlideType) => void;
}

export function SlideTypeSelect({ id, value, onChange }: SlideTypeSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = SLIDE_TYPE_OPTIONS.find((o) => o.type === value) ?? SLIDE_TYPE_OPTIONS[0]!;
  const SelectedIcon = selected.icon;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const interactiveOpts = SLIDE_TYPE_OPTIONS.filter((o) => o.section === 'interactive');
  const quizOpts = SLIDE_TYPE_OPTIONS.filter((o) => o.section === 'quiz');

  const renderGroup = (title: string, items: readonly SlideTypeOption[]) => (
    <div className="py-1">
      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ml-muted)]">
        {title}
      </div>
      {items.map((opt) => {
        const Icon = opt.icon;
        const isSelected = opt.type === value;
        return (
          <button
            key={opt.type}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => {
              setOpen(false);
              if (opt.type !== value) onChange(opt.type);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left text-sm transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] font-semibold'
                : 'text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${opt.iconBg} ${opt.iconColor}`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="truncate">{opt.label}</span>
            </span>
            {isSelected && <Check className="w-4 h-4 shrink-0 text-[var(--ml-primary)]" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="ml-field-input w-full min-h-[42px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-sm font-medium text-[var(--ml-ink)] bg-white cursor-pointer"
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${selected.iconBg} ${selected.iconColor}`}
          >
            <SelectedIcon className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="truncate">{selected.label}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[var(--ml-muted)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Slide type"
          className="absolute left-0 right-0 mt-1.5 z-[var(--z-popover)] rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-2)] p-1.5 max-h-[360px] overflow-y-auto"
        >
          {renderGroup('Interactive', interactiveOpts)}
          <div className="my-1 border-t border-[var(--ml-divider)]" />
          {renderGroup('Quiz Competitions', quizOpts)}
        </div>
      )}
    </div>
  );
}
