import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { attachDialogBackdropFallback } from '../../lib/dialogFallback.js';

interface NativeDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  closedBy?: 'any' | 'closerequest';
  descriptionId?: string;
  className?: string;
  bodyClassName?: string;
  headerActions?: ReactNode;
  hideCloseButton?: boolean;
  children: ReactNode;
}

export function NativeDialog({
  open,
  onClose,
  title,
  closedBy = 'any',
  descriptionId,
  className = '',
  bodyClassName = '',
  headerActions,
  hideCloseButton = false,
  children,
}: NativeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      onCloseRef.current();
    };
    const detachFallback = attachDialogBackdropFallback(dialog);

    dialog.addEventListener('close', handleClose);
    return () => {
      detachFallback();
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Note: closedby is a newer HTML attribute; TypeScript React DOM types may not declare it yet.
  const dialogAttrs: Record<string, unknown> = {
    closedby: closedBy,
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={className}
      {...dialogAttrs}
    >
      <div className={`dialog-body relative ${bodyClassName}`}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-lg font-semibold leading-[1.35] m-0">
            {title}
          </h2>
          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            {!hideCloseButton && (
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="ปิด"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] hover:text-[var(--ml-ink)] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {children}
      </div>
    </dialog>
  );
}
