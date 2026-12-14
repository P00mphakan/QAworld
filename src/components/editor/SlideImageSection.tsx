import { useRef, useState } from 'react';
import {
  ImagePlus,
  LayoutPanelTop,
  Loader2,
  PanelLeft,
  PanelRight,
  Trash2,
  Upload,
} from 'lucide-react';
import type { SlideImageLayout } from '../../../shared/types.js';
import { compressImageWithStats } from '../../lib/imageCompress.js';

interface SlideImageSectionProps {
  imageUrl?: string | null;
  imageLayout?: SlideImageLayout;
  onChange: (patch: { imageUrl?: string | null; imageLayout?: SlideImageLayout }) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: SlideImageLayout;
  label: string;
  hint: string;
  Icon: typeof LayoutPanelTop;
}> = [
  { id: 'center', label: 'ตรงกลาง', hint: 'ภาพตรงกลาง ลดความสูงตัวเลือก', Icon: LayoutPanelTop },
  { id: 'left', label: 'ฝั่งซ้าย', hint: 'ภาพซ้าย ตัวเลือก/กราฟแนวนอนขวา', Icon: PanelLeft },
  { id: 'right', label: 'ฝั่งขวา', hint: 'ภาพขวา ตัวเลือก/กราฟแนวนอนซ้าย', Icon: PanelRight },
];

export function SlideImageSection({
  imageUrl,
  imageLayout = 'center',
  onChange,
  onNotify,
}: SlideImageSectionProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);

  const handleFile = async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)', 'warning');
      return;
    }
    setProcessing(true);
    try {
      const result = await compressImageWithStats(file, 1280, 220 * 1024);
      onChange({
        imageUrl: result.dataUrl,
        imageLayout: imageLayout ?? 'center',
      });
      const kb = Math.max(1, Math.round((result.bytes * 3) / 4 / 1024));
      onNotify(`เพิ่มภาพสำเร็จ (บีบอัดเหลือ ~${kb} KB คมชัด)`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'ไม่สามารถประมวลผลไฟล์ภาพนี้ได้',
        'danger',
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ml-muted)] inline-flex items-center gap-1.5">
          <ImagePlus className="w-3.5 h-3.5 text-[var(--ml-primary)]" aria-hidden="true" />
          <span>ภาพประกอบคำถาม · Insert Image</span>
        </span>
        {imageUrl && (
          <button
            type="button"
            onClick={() => onChange({ imageUrl: null })}
            className="text-xs font-medium text-[var(--ml-muted)] hover:text-[var(--ml-danger)] inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ลบภาพ</span>
          </button>
        )}
      </div>

      {/* Drag & Drop / Click Upload Zone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => !processing && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !processing) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0];
          void handleFile(file);
        }}
        className={`relative rounded-xl border-2 border-dashed transition-colors cursor-pointer overflow-hidden ${
          dragging
            ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]'
            : imageUrl
              ? 'border-[var(--ml-divider)] bg-[var(--ml-workspace)]/60 hover:border-[var(--ml-primary)]'
              : 'border-[var(--ml-divider)] bg-[var(--ml-workspace)]/40 hover:border-[var(--ml-primary)] hover:bg-[var(--ml-primary-soft)]/30'
        }`}
      >
        {imageUrl ? (
          <div className="p-2 flex items-center gap-3">
            <img
              src={imageUrl}
              alt="ภาพประกอบคำถาม"
              className="w-16 h-12 object-cover rounded-lg border border-[var(--ml-divider)] bg-white shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--ml-ink)]">
                {processing ? 'กำลังบีบอัดภาพ…' : 'มีภาพประกอบแล้ว'}
              </div>
              <div className="text-[11px] text-[var(--ml-muted)]">
                ลากไฟล์มาวางหรือคลิกเพื่อเปลี่ยนภาพ
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-white border border-[var(--ml-divider)] text-[var(--ml-ink-2)] inline-flex items-center justify-center shrink-0">
              {processing ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--ml-primary)]" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </div>
        ) : (
          <div className="px-3 py-4 flex flex-col items-center justify-center text-center gap-1.5">
            {processing ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-[var(--ml-primary)]" aria-hidden="true" />
                <span className="text-xs font-medium text-[var(--ml-ink-2)]">
                  กำลังบีบอัดภาพให้คมชัดและขนาดเล็ก…
                </span>
              </>
            ) : (
              <>
                <Upload className="w-5 h-5 text-[var(--ml-primary)]" aria-hidden="true" />
                <div className="text-xs font-semibold text-[var(--ml-ink)]">
                  ลากภาพมาวาง หรือคลิกเพื่ออัปโหลด
                </div>
                <div className="text-[11px] text-[var(--ml-muted)]">
                  JPG, PNG, WebP • บีบอัดขนาดอัตโนมัติ ภาพคมชัด
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          void handleFile(f);
        }}
      />

      {/* Presentation Layout Picker (shown when an image is attached) */}
      {imageUrl && (
        <div className="space-y-1.5 pt-1">
          <div className="text-xs font-semibold text-[var(--ml-ink)]">
            ตำแหน่งภาพบนหน้านำเสนอ · Image Layout
          </div>
          <div
            role="radiogroup"
            aria-label="ตำแหน่งภาพบนหน้านำเสนอ"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--ml-workspace)]"
          >
            {LAYOUT_OPTIONS.map(({ id, label, hint, Icon }) => {
              const active = imageLayout === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={hint}
                  onClick={() => onChange({ imageLayout: id })}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-white text-[var(--ml-primary)] shadow-[var(--shadow-1)]'
                      : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
