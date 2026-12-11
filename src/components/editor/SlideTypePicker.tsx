import { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import type { SlideType } from '../../../shared/types.js';
import { getLastSlideType, setLastSlideType } from '../../lib/storage.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface SlideTypePickerProps {
  open: boolean;
  isDeckEmpty: boolean;
  onClose: () => void;
  onSelect: (type: SlideType) => void;
}

export function SlideTypePicker({
  open,
  isDeckEmpty,
  onClose,
  onSelect,
}: SlideTypePickerProps) {
  const defaultType: SlideType = isDeckEmpty ? 'wordcloud' : getLastSlideType();
  const [hovered, setHovered] = useState<SlideType>(defaultType);
  const mcBtnRef = useRef<HTMLButtonElement>(null);
  const wcBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setHovered(defaultType);
    const id = window.setTimeout(() => {
      if (defaultType === 'wordcloud') {
        wcBtnRef.current?.focus();
      } else {
        mcBtnRef.current?.focus();
      }
    }, 30);
    return () => window.clearTimeout(id);
  }, [open, defaultType]);

  const choose = (type: SlideType) => {
    setLastSlideType(type);
    onSelect(type);
    onClose();
  };

  const handleArrowNav = (current: SlideType, e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (current === 'multiple_choice') {
        setHovered('wordcloud');
        wcBtnRef.current?.focus();
      } else {
        setHovered('multiple_choice');
        mcBtnRef.current?.focus();
      }
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ml-muted)]">
          <span>คำถามแบบโต้ตอบ · Interactive questions</span>
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      }
      className="picker-dialog w-[420px]"
      bodyClassName="p-6"
    >
      <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="ประเภทสไลด์">
        <button
          ref={mcBtnRef}
          type="button"
          onMouseEnter={() => setHovered('multiple_choice')}
          onFocus={() => setHovered('multiple_choice')}
          onKeyDown={(e) => handleArrowNav('multiple_choice', e)}
          onClick={() => choose('multiple_choice')}
          className={`flex items-center gap-2.5 h-11 px-3.5 rounded-full text-sm font-medium text-[var(--ml-ink)] transition-colors cursor-pointer text-left ${
            hovered === 'multiple_choice'
              ? 'bg-[var(--ml-surface-hover)]'
              : 'hover:bg-[var(--ml-surface-hover)]'
          }`}
        >
          <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
            <rect x="2" y="10" width="4" height="8" rx="1.5" fill="#4353D6" />
            <rect x="8" y="6" width="4" height="12" rx="1.5" fill="#4353D6" />
            <rect x="14" y="2" width="4" height="16" rx="1.5" fill="#4353D6" />
          </svg>
          <span className="truncate">Multiple Choice</span>
        </button>

        <button
          ref={wcBtnRef}
          type="button"
          onMouseEnter={() => setHovered('wordcloud')}
          onFocus={() => setHovered('wordcloud')}
          onKeyDown={(e) => handleArrowNav('wordcloud', e)}
          onClick={() => choose('wordcloud')}
          className={`flex items-center gap-2.5 h-11 px-3.5 rounded-full text-sm font-medium text-[var(--ml-ink)] transition-colors cursor-pointer text-left ${
            hovered === 'wordcloud'
              ? 'bg-[var(--ml-surface-hover)]'
              : 'hover:bg-[var(--ml-surface-hover)]'
          }`}
        >
          <svg viewBox="0 0 20 20" className="w-5 h-5 shrink-0" aria-hidden="true">
            <circle cx="7" cy="7" r="4" fill="#E5566A" />
            <circle cx="13" cy="7" r="4" fill="#E5566A" />
            <circle cx="7" cy="13" r="4" fill="#E5566A" />
            <circle cx="13" cy="13" r="4" fill="#E5566A" />
          </svg>
          <span className="truncate">Word Cloud</span>
        </button>
      </div>

      {/* Preview card */}
      <div className="mt-4 rounded-xl bg-[var(--ml-workspace)] p-4">
        <div className="aspect-[16/9] w-full rounded-lg bg-white shadow-[var(--shadow-1)] flex items-center justify-center p-4 overflow-hidden">
          {hovered === 'wordcloud' ? (
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 select-none" aria-hidden="true">
              <span className="text-sm font-semibold text-[#C9CDF6]">creative</span>
              <span className="text-xl font-bold text-[#F2C9C4]">ประทับใจ</span>
              <span className="text-xs font-semibold text-[#BFE3DD]">fun</span>
              <span className="text-lg font-bold text-[#C9CDF6]">สนุก</span>
              <span className="text-sm font-semibold text-[#DCCDF5]">inspiring</span>
            </div>
          ) : (
            <div className="w-full h-full flex items-end justify-center gap-4 px-6 pb-2" aria-hidden="true">
              <div className="w-8 bg-[#4353D6]/75 rounded-t h-[72%]" />
              <div className="w-8 bg-[#C73B34]/75 rounded-t h-[48%]" />
              <div className="w-8 bg-[#0F7F72]/75 rounded-t h-[32%]" />
              <div className="w-8 bg-[#A65F00]/75 rounded-t h-[56%]" />
            </div>
          )}
        </div>
        <div className="mt-3 text-sm text-[var(--ml-ink-2)] leading-[1.5]">
          {hovered === 'wordcloud' ? (
            <>
              <div className="font-semibold text-[var(--ml-ink)]">Word Cloud (เมฆคำ)</div>
              <div>ผู้เข้าร่วมพิมพ์คำสั้นๆ แสดงผลเป็นกลุ่มคำขนาดตามความถี่แบบเรียลไทม์</div>
              <div lang="en" className="text-xs text-[var(--ml-muted)] mt-0.5">
                Participants submit short words; larger words represent more answers.
              </div>
            </>
          ) : (
            <>
              <div className="font-semibold text-[var(--ml-ink)]">Multiple Choice (หลายตัวเลือก)</div>
              <div>เลือกคำตอบจากตัวเลือก แสดงผลเป็นกราฟแท่งแบบเรียลไทม์</div>
              <div lang="en" className="text-xs text-[var(--ml-muted)] mt-0.5">
                Pick from options; results appear live as a bar chart.
              </div>
            </>
          )}
        </div>
      </div>

      <p className="mt-3 mb-0 text-center text-xs text-[var(--ml-muted)]">
        ประเภทอื่นจะมาเร็วๆ นี้ · More types soon
      </p>
    </NativeDialog>
  );
}
