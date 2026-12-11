import { Printer, FileSpreadsheet, ListOrdered, HelpCircle } from 'lucide-react';
import type { DeckId } from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface ExportDialogProps {
  open: boolean;
  deckId: DeckId;
  onClose: () => void;
  onPreparePrint: () => Promise<void>;
}

export function ExportDialog({
  open,
  deckId,
  onClose,
  onPreparePrint,
}: ExportDialogProps) {
  const handlePrint = async () => {
    await onPreparePrint();
    onClose();
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="ส่งออกผลลัพธ์ · Export results"
      className="w-[460px]"
      bodyClassName="p-6"
    >
      <p className="mt-2 text-xs text-[var(--ml-muted)] leading-[1.6]">
        เลือกรูปแบบรายงานที่ต้องการดาวน์โหลด (รองรับภาษาไทยครบถ้วนทั้ง PDF และ Excel UTF-8 BOM)
      </p>

      <div className="mt-4 space-y-2.5">
        <button
          type="button"
          onClick={() => void handlePrint()}
          className="w-full p-3.5 rounded-xl border border-[var(--ml-primary)]/30 bg-[var(--ml-primary-soft)]/50 hover:bg-[var(--ml-primary-soft)] text-left flex items-center gap-3 cursor-pointer transition-colors"
        >
          <span className="w-10 h-10 rounded-full bg-[var(--ml-primary)] text-white inline-flex items-center justify-center shrink-0">
            <Printer className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-[var(--ml-ink)]">
              Download PDF Report
            </div>
            <div className="text-xs text-[var(--ml-ink-2)]">
              รายงานสรุปรายคำถาม ตารางผู้เข้าร่วม และอันดับคะแนน (พิมพ์ / Save as PDF)
            </div>
          </div>
        </button>

        <a
          href={api.exportCsvUrl(deckId, 'full_report')}
          download
          onClick={onClose}
          className="w-full p-3.5 rounded-xl border border-[var(--ml-divider)] hover:bg-[var(--ml-surface-hover)] text-left flex items-center gap-3 no-underline transition-colors"
        >
          <span className="w-10 h-10 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-ink)] inline-flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-[var(--ml-ink)]">
              Download CSV — Full Report
            </div>
            <div className="text-xs text-[var(--ml-muted)]">
              รวมอันดับคะแนน รายคำถาม และคำตอบทั้งหมดในไฟล์เดียว
            </div>
          </div>
        </a>

        <a
          href={api.exportCsvUrl(deckId, 'questions')}
          download
          onClick={onClose}
          className="w-full p-3.5 rounded-xl border border-[var(--ml-divider)] hover:bg-[var(--ml-surface-hover)] text-left flex items-center gap-3 no-underline transition-colors"
        >
          <span className="w-10 h-10 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-ink)] inline-flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-[var(--ml-ink)]">
              Download CSV — By Question
            </div>
            <div className="text-xs text-[var(--ml-muted)]">
              สรุปจำนวนและเปอร์เซ็นต์แยกตามคำถาม
            </div>
          </div>
        </a>

        <a
          href={api.exportCsvUrl(deckId, 'leaderboard')}
          download
          onClick={onClose}
          className="w-full p-3.5 rounded-xl border border-[var(--ml-divider)] hover:bg-[var(--ml-surface-hover)] text-left flex items-center gap-3 no-underline transition-colors"
        >
          <span className="w-10 h-10 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-ink)] inline-flex items-center justify-center shrink-0">
            <ListOrdered className="w-5 h-5" aria-hidden="true" />
          </span>
          <div>
            <div className="text-sm font-bold text-[var(--ml-ink)]">
              Download CSV — Participants &amp; Ranking
            </div>
            <div className="text-xs text-[var(--ml-muted)]">
              ตารางอันดับ คะแนน ความเร็ว และคำตอบของผู้เข้าร่วมทุกคน
            </div>
          </div>
        </a>
      </div>
    </NativeDialog>
  );
}
