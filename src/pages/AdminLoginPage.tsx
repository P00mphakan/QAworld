import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Lock } from 'lucide-react';
import { api, ApiError } from '../lib/api.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next') || '/';

  const [pin, setPin] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    const el = inputRef.current;
    if (!el) return;
    if (!pin.trim()) {
      el.setCustomValidity('กรุณากรอกรหัสผ่านผู้ดูแล');
      el.setAttribute('aria-invalid', 'true');
      el.focus();
      return;
    }
    el.setCustomValidity('');
    el.setAttribute('aria-invalid', 'false');

    setSubmitting(true);
    try {
      await api.adminLogin(pin.trim());
      navigate(nextPath, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || 'รหัสผ่านไม่ถูกต้อง');
      } else {
        setError('เข้าสู่ระบบไม่สำเร็จ');
      }
      el.focus();
      el.select();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--ml-workspace)] flex items-center justify-center p-4">
      <main className="w-full max-w-sm rounded-2xl bg-[var(--ml-canvas)] p-6 md:p-8 shadow-[var(--shadow-2)] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo size={32} />
          <div className="w-12 h-12 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] flex items-center justify-center mt-2">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="m-0 text-xl font-bold text-[var(--ml-ink)]">
            เข้าสู่ระบบผู้นำเสนอ
          </h1>
          <p className="m-0 text-sm text-[var(--ml-muted)]">
            กรอก Admin PIN เพื่อสร้างและควบคุมงานนำเสนอ
          </p>
        </div>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="ml-field">
            <label
              htmlFor="admin-pin-input"
              className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
            >
              Admin PIN
            </label>
            <input
              ref={inputRef}
              id="admin-pin-input"
              type="password"
              required
              autoComplete="current-password"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value);
                e.currentTarget.setCustomValidity('');
                e.currentTarget.setAttribute('aria-invalid', 'false');
                setError(null);
              }}
              onBlur={() => setTouched(true)}
              className={`ml-field-input w-full min-h-[48px] text-base ${
                touched ? 'user-invalid-fallback' : ''
              }`}
            />
            <div className="ml-field-error">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>กรุณากรอกรหัสผ่านผู้ดูแล</span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting}
            className="w-full min-h-[48px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] text-white text-base font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </main>
    </div>
  );
}
