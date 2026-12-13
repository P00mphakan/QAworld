import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Folder, Home } from 'lucide-react';
import type { FolderId, ProjectFolder } from '../../../shared/types.js';

interface FolderSelectProps {
  id?: string;
  value: FolderId | '';
  folders: ProjectFolder[];
  onChange: (next: FolderId | '') => void;
}

export function FolderSelect({ id, value, folders, onChange }: FolderSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selectedFolder = value ? folders.find((f) => f.id === value) ?? null : null;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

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
          {selectedFolder ? (
            <span className="w-6 h-6 rounded-md bg-[#FEF6E6] text-[#D97706] inline-flex items-center justify-center shrink-0">
              <Folder className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          ) : (
            <span className="w-6 h-6 rounded-md bg-[#EEF2FF] text-[#4353D6] inline-flex items-center justify-center shrink-0">
              <Home className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          )}
          <span className="truncate">
            {selectedFolder ? selectedFolder.name : 'หน้าหลัก (นอกโฟลเดอร์)'}
          </span>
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
          aria-label="ตำแหน่งที่เก็บ"
          className="absolute left-0 right-0 mt-1.5 z-[var(--z-popover)] rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-2)] p-1.5 max-h-[240px] overflow-y-auto"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left text-sm transition-colors cursor-pointer ${
              value === ''
                ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] font-semibold'
                : 'text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] font-medium'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-6 h-6 rounded-md bg-[#EEF2FF] text-[#4353D6] inline-flex items-center justify-center shrink-0">
                <Home className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="truncate">หน้าหลัก (นอกโฟลเดอร์)</span>
            </span>
            {value === '' && (
              <Check className="w-4 h-4 shrink-0 text-[var(--ml-primary)]" aria-hidden="true" />
            )}
          </button>

          {folders.length > 0 && (
            <>
              <div className="my-1 border-t border-[var(--ml-divider)]" />
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--ml-muted)]">
                Folders
              </div>
              {folders.map((folder) => {
                const isSelected = value === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(folder.id);
                      setOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2.5 text-left text-sm transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] font-semibold'
                        : 'text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-md bg-[#FEF6E6] text-[#D97706] inline-flex items-center justify-center shrink-0">
                        <Folder className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      </span>
                      <span className="truncate">{folder.name}</span>
                    </span>
                    {isSelected && (
                      <Check
                        className="w-4 h-4 shrink-0 text-[var(--ml-primary)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
