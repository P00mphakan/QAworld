import { useEffect, useState } from 'react';
import { Copy, Check, AlertTriangle } from 'lucide-react';
import { formatRoomCode } from '../../../shared/roomCode.js';
import type { RoomCode, ServerInfoResponse } from '../../../shared/types.js';
import { copyToClipboard } from '../../lib/format.js';
import {
  alignUrlPort,
  isLocalOnlyUrl,
  normalizeBaseUrl,
  stripProtocol,
} from '../../lib/serverInfo.js';
import { setBaseUrlOverride } from '../../lib/storage.js';
import { NativeDialog } from '../ui/NativeDialog.js';
import { QrSvg } from './QrSvg.js';

interface QrFullscreenDialogProps {
  open: boolean;
  onClose: () => void;
  joinUrl: string;
  baseUrl: string;
  roomCode: RoomCode;
  serverInfo: ServerInfoResponse | null;
  onBaseUrlChange: () => void;
  onCopied: () => void;
}

export function QrFullscreenDialog({
  open,
  onClose,
  joinUrl,
  baseUrl,
  roomCode,
  serverInfo,
  onBaseUrlChange,
  onCopied,
}: QrFullscreenDialogProps) {
  const [draftUrl, setDraftUrl] = useState(baseUrl);
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftUrl(baseUrl);
      setTouched(false);
      setCopied(false);
    }
  }, [open, baseUrl]);

  const handleApply = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    if (!e.currentTarget.checkValidity()) {
      return;
    }
    setBaseUrlOverride(normalizeBaseUrl(draftUrl));
    onBaseUrlChange();
  };

  const handleReset = () => {
    setBaseUrlOverride('');
    onBaseUrlChange();
  };

  const candidates = (serverInfo?.candidates ?? []).map((c) => ({
    ...c,
    alignedUrl: alignUrlPort(c.url),
  }));

  const localWarning = isLocalOnlyUrl(joinUrl);

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="สแกนเพื่อเข้าร่วม · Scan to join"
      className="w-[min(96vw,1080px)]"
      bodyClassName="p-6 md:p-8"
    >
      <div className="mt-4 flex flex-col items-center text-center">
        <div className="bg-white p-4 rounded-2xl shadow-[var(--shadow-2)] border border-[var(--ml-divider)] w-[min(56vh,72vw,420px)] aspect-square">
          <QrSvg value={joinUrl} className="w-full h-full" />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span className="text-lg md:text-2xl font-semibold text-[var(--ml-ink)] break-all">
            {stripProtocol(baseUrl)}/join
          </span>
          <span className="text-[var(--ml-muted)] text-xl" aria-hidden="true">
            ·
          </span>
          <span
            className="text-2xl md:text-4xl font-extrabold tabular-nums text-[var(--ml-primary)] tracking-[0.08em]"
            style={{ fontFamily: 'var(--font-num)' }}
          >
            รหัส {formatRoomCode(roomCode)}
          </span>
        </div>

        {localWarning && (
          <div
            role="status"
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-xs md:text-sm font-medium"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              &quot;localhost&quot; ใช้ได้เฉพาะเครื่องนี้ — โทรศัพท์จะเข้าไม่ได้ (เลือก IP วง LAN ด้านล่าง)
            </span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={async () => {
              const ok = await copyToClipboard(joinUrl);
              if (ok) {
                setCopied(true);
                onCopied();
                window.setTimeout(() => setCopied(false), 2000);
              }
            }}
            className="h-10 px-5 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" aria-hidden="true" />
            )}
            {copied ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์'}
          </button>
        </div>

        <details className="mt-6 w-full max-w-xl text-left rounded-xl bg-[var(--ml-workspace)] p-4">
          <summary className="text-sm font-semibold text-[var(--ml-ink)] cursor-pointer select-none">
            ตั้งค่าลิงก์ · Link settings (LAN / Base URL override)
          </summary>

          <form noValidate onSubmit={handleApply} className="mt-3 space-y-3">
            <div className="ml-field">
              <label
                htmlFor="qr-base-url-input"
                className="block text-xs font-semibold text-[var(--ml-ink-2)] mb-1"
              >
                Base URL
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="qr-base-url-input"
                  type="url"
                  required
                  pattern="https?://.+"
                  placeholder="http://192.168.1.20:5173"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  onBlur={() => setTouched(true)}
                  className={`ml-field-input flex-1 min-w-[200px] text-sm ${
                    touched ? 'user-invalid-fallback' : ''
                  }`}
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-full bg-[var(--ml-ink)] text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  ใช้ค่านี้
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="h-10 px-4 rounded-full border border-[var(--ml-divider)] bg-white text-xs font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] cursor-pointer"
                >
                  รีเซ็ต
                </button>
              </div>
              <div className="ml-field-error">
                กรุณาระบุ URL ที่ขึ้นต้นด้วย http:// หรือ https://
              </div>
            </div>

            {candidates.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-[var(--ml-ink-2)] mb-1.5">
                  IP ที่ตรวจพบบนเครื่องนี้:
                </div>
                <div className="flex flex-wrap gap-2">
                  {candidates.map((c) => {
                    const selected = normalizeBaseUrl(baseUrl) === normalizeBaseUrl(c.alignedUrl);
                    return (
                      <button
                        key={`${c.iface}-${c.address}`}
                        type="button"
                        onClick={() => {
                          setBaseUrlOverride(c.alignedUrl);
                          setDraftUrl(c.alignedUrl);
                          onBaseUrlChange();
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[var(--ml-primary-soft)] border-[var(--ml-primary)] text-[var(--ml-primary)]'
                            : 'bg-white border-[var(--ml-divider)] text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                        }`}
                      >
                        {c.alignedUrl} ({c.iface})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </details>
      </div>
    </NativeDialog>
  );
}
