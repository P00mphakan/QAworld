import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Dices } from 'lucide-react';
import { LIMITS } from '../../../shared/constants.js';
import { graphemeLength, normalizeName } from '../../../shared/normalize.js';

const FUN_NICKNAMES = [
  'ฟันน้ำนม',
  'Happy Molar',
  'แปรงสีฟัน',
  'ยิ้มสวย',
  'Mint Smile',
  'น้องไหมขัดฟัน',
  'Molar Hero',
  'ทันตะสุดคูล',
  'ฟันขาววิ้ง',
  'Sparkle Tooth',
  'ฟลูออไรด์',
  'Bright Enamel',
];

function randomNickname(): string {
  const base = FUN_NICKNAMES[Math.floor(Math.random() * FUN_NICKNAMES.length)]!;
  const num = String(Math.floor(Math.random() * 90) + 10);
  return `${base} ${num}`;
}

interface NameFormProps {
  initialName?: string;
  submitting?: boolean;
  submitLabel?: string;
  externalError?: string | null;
  requireLeaderboardNotice?: boolean;
  onSubmitName: (name: string) => void;
}

export function NameForm({
  initialName = '',
  submitting = false,
  submitLabel = 'ไปต่อ →',
  externalError = null,
  requireLeaderboardNotice = false,
  onSubmitName,
}: NameFormProps) {
  const [name, setName] = useState(initialName);
  const [touched, setTouched] = useState(false);
  const [validationMsg, setValidationMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(initialName);
  }, [initialName]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(id);
  }, []);

  const graphemes = graphemeLength(name.trim());

  const syncValidity = (el: HTMLInputElement, forceShow = false) => {
    const trimmed = el.value.trim();
    if (!trimmed) {
      el.setCustomValidity('กรุณาตั้งชื่อก่อนนะ');
    } else if (graphemeLength(trimmed) > LIMITS.nameMax) {
      el.setCustomValidity(`ชื่อยาวได้ไม่เกิน ${LIMITS.nameMax} ตัวอักษร`);
    } else {
      el.setCustomValidity('');
    }
    setValidationMsg(el.validationMessage);
    const showInvalid = !el.validity.valid && (forceShow || touched || el.matches(':user-invalid'));
    el.setAttribute('aria-invalid', showInvalid ? 'true' : 'false');
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    const el = inputRef.current;
    if (!el) return;
    syncValidity(el, true);
    if (!el.validity.valid) {
      el.focus();
      return;
    }
    const norm = normalizeName(el.value);
    if (!norm.ok) {
      el.setCustomValidity('กรุณาตั้งชื่อก่อนนะ');
      syncValidity(el, true);
      el.focus();
      return;
    }
    onSubmitName(norm.name);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      <div>
        <h1 className="m-0 text-[28px] leading-[1.35] font-bold text-[var(--ml-ink)]">
          ตั้งชื่อของคุณ
        </h1>
        <p className="m-0 mt-1 text-base text-[var(--ml-ink-2)] leading-[1.6]">
          ชื่อนี้จะแสดงบนจอพร้อมคำตอบของคุณ
        </p>
        {requireLeaderboardNotice && (
          <div
            role="status"
            className="mt-3 px-3.5 py-2.5 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-xs font-semibold leading-[1.55]"
          >
            🏆 กิจกรรมนี้มีการเก็บคะแนน Leaderboard — กรุณาตั้งชื่อของคุณก่อนเข้าคำถาม
          </div>
        )}
      </div>

      <div className="ml-field">
        <label
          htmlFor="participant-name-input"
          className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
        >
          ชื่อที่ใช้แสดง · Display name
        </label>
        <input
          ref={inputRef}
          id="participant-name-input"
          name="displayName"
          type="text"
          required
          autoComplete="nickname"
          autoCapitalize="words"
          enterKeyHint="go"
          spellCheck={false}
          placeholder="เช่น ภูมิ, Mint"
          aria-describedby="name-error"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            syncValidity(e.currentTarget);
          }}
          onBlur={(e) => {
            setTouched(true);
            syncValidity(e.currentTarget, true);
          }}
          className={`ml-field-input w-full min-h-[52px] text-base ${
            touched ? 'user-invalid-fallback' : ''
          }`}
        />

        <div className="mt-1.5 flex items-center justify-between text-xs">
          <span
            className={`tabular-nums ${
              graphemes > LIMITS.nameMax ? 'text-[var(--ml-danger)] font-semibold' : 'text-[var(--ml-muted)]'
            }`}
          >
            {graphemes}/{LIMITS.nameMax}
          </span>
          <button
            type="button"
            onClick={() => {
              const nick = randomNickname();
              setName(nick);
              if (inputRef.current) {
                inputRef.current.value = nick;
                syncValidity(inputRef.current);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold text-[var(--ml-primary)] hover:bg-[var(--ml-primary-soft)] cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" aria-hidden="true" />
            สุ่มชื่อ
          </button>
        </div>

        <div id="name-error" className="ml-field-error" role={touched ? 'alert' : undefined}>
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{validationMsg || 'กรุณาตั้งชื่อก่อนนะ'}</span>
        </div>

        {externalError && (
          <div
            role="alert"
            className="mt-2.5 px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium"
          >
            {externalError}
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        aria-busy={submitting}
        className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-45 text-white text-lg font-semibold transition-colors cursor-pointer"
      >
        {submitting ? 'กำลังเข้าสู่ห้อง…' : submitLabel}
      </button>

      <p className="m-0 text-center text-xs text-[var(--ml-muted)]">
        ชื่อจะถูกจดจำไว้บนอุปกรณ์นี้
      </p>
    </form>
  );
}
