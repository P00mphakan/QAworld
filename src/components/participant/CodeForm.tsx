import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { formatRoomCode, parseRoomCode } from '../../../shared/roomCode.js';
import type { RoomCode } from '../../../shared/types.js';

interface CodeFormProps {
  initialCode?: string;
  externalError?: string | null;
  submitting?: boolean;
  onSubmitCode: (code: RoomCode) => void;
}

export function CodeForm({
  initialCode = '',
  externalError = null,
  submitting = false,
  onSubmitCode,
}: CodeFormProps) {
  const [raw, setRaw] = useState(initialCode ? formatRoomCode(initialCode) : '');
  const [touched, setTouched] = useState(false);
  const [validationMsg, setValidationMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const autoTimerRef = useRef<number | null>(null);
  const lastAutoSubmittedRef = useRef<string | null>(null);

  useEffect(() => {
    if (externalError) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [externalError]);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
    };
  }, []);

  const syncValidity = (el: HTMLInputElement, forceShow = false) => {
    const parsed = parseRoomCode(el.value);
    if (!el.value.trim()) {
      el.setCustomValidity('กรุณากรอกรหัส 6 หลัก');
    } else if (!parsed) {
      el.setCustomValidity('รหัสต้องเป็นตัวเลข 6 หลัก');
    } else {
      el.setCustomValidity('');
    }
    setValidationMsg(el.validationMessage);
    const showInvalid = !el.validity.valid && (forceShow || touched || el.matches(':user-invalid'));
    el.setAttribute('aria-invalid', showInvalid ? 'true' : 'false');
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const parsed = parseRoomCode(val);
    if (parsed) {
      const formatted = formatRoomCode(parsed);
      setRaw(formatted);
      e.target.value = formatted;
      syncValidity(e.target);

      if (lastAutoSubmittedRef.current !== parsed && !submitting) {
        if (autoTimerRef.current) window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = window.setTimeout(() => {
          lastAutoSubmittedRef.current = parsed;
          onSubmitCode(parsed);
        }, 250);
      }
      return;
    }

    lastAutoSubmittedRef.current = null;
    if (autoTimerRef.current) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }

    // Format digits cleanly as user types 123 456
    const digitsOnly = val.replace(/\D/g, '').slice(0, 6);
    const nextDisplay =
      digitsOnly.length > 3 ? `${digitsOnly.slice(0, 3)} ${digitsOnly.slice(3)}` : digitsOnly;
    setRaw(nextDisplay);
    e.target.value = nextDisplay;
    syncValidity(e.target);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (autoTimerRef.current) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    setTouched(true);
    const el = inputRef.current;
    if (!el) return;
    syncValidity(el, true);
    if (!el.validity.valid) {
      el.focus();
      return;
    }
    const parsed = parseRoomCode(el.value);
    if (parsed) {
      onSubmitCode(parsed);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      <div>
        <h1 className="m-0 text-[28px] leading-[1.35] font-bold text-[var(--ml-ink)]">
          เข้าร่วมกิจกรรม
        </h1>
        <p id="code-hint" className="m-0 mt-1 text-base text-[var(--ml-muted)] leading-[1.6]">
          กรอกรหัสที่แสดงบนจอ{' '}
          <span lang="en" className="block text-sm">
            Enter the 6-digit code on the screen
          </span>
        </p>
      </div>

      <div className="ml-field">
        <label htmlFor="room-code-input" className="sr-only">
          รหัสห้อง 6 หลัก
        </label>
        <input
          ref={inputRef}
          id="room-code-input"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="go"
          required
          pattern="\d{3}\s?\d{3}"
          maxLength={200}
          placeholder="123 456"
          aria-describedby="code-hint code-error"
          value={raw}
          onChange={handleChange}
          onBlur={(e) => {
            setTouched(true);
            syncValidity(e.currentTarget, true);
          }}
          className={`ml-field-input w-full h-[72px] text-center text-[34px] sm:text-[40px] font-bold tabular-nums tracking-[0.08em] ${
            touched ? 'user-invalid-fallback' : ''
          }`}
          style={{ fontFamily: 'var(--font-num)' }}
        />

        <div id="code-error" className="ml-field-error" role={touched ? 'alert' : undefined}>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{validationMsg || 'รหัสต้องเป็นตัวเลข 6 หลัก'}</span>
        </div>

        {externalError && (
          <div
            role="alert"
            className="mt-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{externalError}</span>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        aria-busy={submitting}
        className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-45 text-white text-lg font-semibold transition-colors cursor-pointer"
      >
        {submitting ? 'กำลังเข้าห้อง…' : 'เข้าร่วม'}
      </button>
    </form>
  );
}
