import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { LIMITS } from '../../shared/constants.js';
import { ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';

export default function AuthPage() {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginTouched, setLoginTouched] = useState(false);

  // Signup fields
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupTouched, setSignupTouched] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loginFormRef = useRef<HTMLFormElement>(null);
  const signupFormRef = useRef<HTMLFormElement>(null);

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setError(null);
  };

  const syncAriaInvalid = (form: HTMLFormElement | null, forceShow: boolean) => {
    if (!form) return;
    const inputs = form.querySelectorAll<HTMLInputElement>('input');
    inputs.forEach((el) => {
      const invalid = !el.validity.valid && (forceShow || el.matches(':user-invalid'));
      el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    });
  };

  const handleLoginSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoginTouched(true);
    setError(null);
    const form = e.currentTarget;
    syncAriaInvalid(form, true);
    if (!form.checkValidity()) {
      form.querySelector<HTMLInputElement>(':invalid')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await login({ identifier: identifier.trim(), password: loginPassword });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || 'อีเมล/ชื่อผู้ใช้ หรือรหัสผ่านไม่ถูกต้อง');
      } else {
        setError('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSignupTouched(true);
    setError(null);
    const form = e.currentTarget;
    syncAriaInvalid(form, true);
    if (!form.checkValidity()) {
      form.querySelector<HTMLInputElement>(':invalid')?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        displayName: displayName.trim(),
        email: email.trim(),
        ...(username.trim() ? { username: username.trim().toLowerCase() } : {}),
        password: signupPassword,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || 'สมัครสมาชิกไม่สำเร็จ');
      } else {
        setError('สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--ml-workspace)] flex flex-col items-center justify-center p-4">
      <main className="w-full max-w-[440px] rounded-2xl bg-[var(--ml-canvas)] p-6 sm:p-8 shadow-[var(--shadow-2)] space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo size={34} />
          <h1 className="m-0 text-xl font-bold text-[var(--ml-ink)]">
            {mode === 'login' ? 'เข้าสู่ระบบ DENT QA LIVE' : 'สร้างบัญชี DENT QA LIVE'}
          </h1>
          <p className="m-0 text-sm text-[var(--ml-muted)] leading-[1.6]">
            {mode === 'login'
              ? 'เข้าสู่ระบบเพื่อสร้าง แก้ไข นำเสนอ และดูผลลัพธ์โปรเจกต์ของคุณ'
              : 'สมัครสมาชิกเพื่อเริ่มต้นสร้างโพลและทำงานร่วมกับทีม'}
          </p>
        </div>

        {/* Mode Tabs */}
        <div
          role="tablist"
          aria-label="เข้าสู่ระบบหรือสมัครสมาชิก"
          className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--ml-workspace)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => switchMode('login')}
            className={`h-9 rounded-full text-sm font-semibold transition-all cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
                : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`h-9 rounded-full text-sm font-semibold transition-all cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
                : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
            }`}
          >
            สมัครสมาชิก
          </button>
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

        {mode === 'login' ? (
          <form
            ref={loginFormRef}
            noValidate
            onSubmit={(e) => void handleLoginSubmit(e)}
            className="space-y-4"
          >
            <div className="ml-field">
              <label
                htmlFor="login-identifier"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                อีเมลหรือชื่อผู้ใช้
              </label>
              <input
                id="login-identifier"
                name="identifier"
                type="text"
                required
                autoComplete="username"
                placeholder="name@example.com หรือ username"
                aria-describedby="login-identifier-error"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setError(null);
                  syncAriaInvalid(loginFormRef.current, loginTouched);
                }}
                onBlur={() => {
                  setLoginTouched(true);
                  syncAriaInvalid(loginFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[48px] text-sm ${
                  loginTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="login-identifier-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>กรุณากรอกอีเมลหรือชื่อผู้ใช้</span>
              </div>
            </div>

            <div className="ml-field">
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                รหัสผ่าน
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••"
                aria-describedby="login-password-error"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  setError(null);
                  syncAriaInvalid(loginFormRef.current, loginTouched);
                }}
                onBlur={() => {
                  setLoginTouched(true);
                  syncAriaInvalid(loginFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[48px] text-sm ${
                  loginTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="login-password-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>กรุณากรอกรหัสผ่าน</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className="w-full min-h-[48px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-50 text-white text-base font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        ) : (
          <form
            ref={signupFormRef}
            noValidate
            onSubmit={(e) => void handleSignupSubmit(e)}
            className="space-y-4"
          >
            <div className="ml-field">
              <label
                htmlFor="signup-displayname"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                ชื่อที่แสดง · Display name
              </label>
              <input
                id="signup-displayname"
                name="displayName"
                type="text"
                required
                maxLength={LIMITS.displayNameMax}
                autoComplete="name"
                placeholder="เช่น อ.สมชาย หรือ Mint"
                aria-describedby="signup-displayname-error"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setError(null);
                  syncAriaInvalid(signupFormRef.current, signupTouched);
                }}
                onBlur={() => {
                  setSignupTouched(true);
                  syncAriaInvalid(signupFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[46px] text-sm ${
                  signupTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="signup-displayname-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>กรุณากรอกชื่อที่แสดง</span>
              </div>
            </div>

            <div className="ml-field">
              <label
                htmlFor="signup-email"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                อีเมล · Email
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                required
                maxLength={LIMITS.emailMax}
                autoComplete="email"
                placeholder="name@example.com"
                aria-describedby="signup-email-error"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                  syncAriaInvalid(signupFormRef.current, signupTouched);
                }}
                onBlur={() => {
                  setSignupTouched(true);
                  syncAriaInvalid(signupFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[46px] text-sm ${
                  signupTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="signup-email-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>กรุณากรอกอีเมลให้ถูกต้อง</span>
              </div>
            </div>

            <div className="ml-field">
              <label
                htmlFor="signup-username"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                ชื่อผู้ใช้ · Username <span className="text-xs font-normal text-[var(--ml-muted)]">(ไม่บังคับ)</span>
              </label>
              <input
                id="signup-username"
                name="username"
                type="text"
                minLength={LIMITS.usernameMin}
                maxLength={LIMITS.usernameMax}
                pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{1,22}[a-zA-Z0-9]"
                autoComplete="username"
                placeholder="เช่น dentcmu2026"
                aria-describedby="signup-username-error"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError(null);
                  syncAriaInvalid(signupFormRef.current, signupTouched);
                }}
                onBlur={() => {
                  setSignupTouched(true);
                  syncAriaInvalid(signupFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[46px] text-sm ${
                  signupTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="signup-username-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ใช้ตัวอักษร a-z, 0-9, ., _, - ความยาว 3–24 ตัว</span>
              </div>
            </div>

            <div className="ml-field">
              <label
                htmlFor="signup-password"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                รหัสผ่าน · Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                required
                minLength={LIMITS.passwordMin}
                maxLength={LIMITS.passwordMax}
                autoComplete="new-password"
                placeholder={`อย่างน้อย ${LIMITS.passwordMin} ตัวอักษร`}
                aria-describedby="signup-password-error"
                value={signupPassword}
                onChange={(e) => {
                  setSignupPassword(e.target.value);
                  setError(null);
                  syncAriaInvalid(signupFormRef.current, signupTouched);
                }}
                onBlur={() => {
                  setSignupTouched(true);
                  syncAriaInvalid(signupFormRef.current, true);
                }}
                className={`ml-field-input w-full min-h-[46px] text-sm ${
                  signupTouched ? 'user-invalid-fallback' : ''
                }`}
              />
              <div id="signup-password-error" className="ml-field-error">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>รหัสผ่านต้องมีอย่างน้อย {LIMITS.passwordMin} ตัวอักษร</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              aria-busy={submitting}
              className="w-full min-h-[48px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-50 text-white text-base font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'กำลังสร้างบัญชี…' : 'สมัครสมาชิกและเริ่มต้นใช้งาน'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-[var(--ml-divider)] text-center">
          <Link
            to="/join"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ml-primary)] hover:underline no-underline"
          >
            <span>ผู้เข้าร่วมตอบคำถาม? กรอกรหัสห้องที่นี่</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </main>
    </div>
  );
}
