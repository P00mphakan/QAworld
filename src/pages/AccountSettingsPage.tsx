import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Globe,
  Image as ImageIcon,
  Loader2,
  Trash2,
} from 'lucide-react';
import { LIMITS } from '../../shared/constants.js';
import type { UiLanguage } from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { NativeDialog } from '../components/ui/NativeDialog.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const chars = Array.from(clean);
  return chars.slice(0, 2).join('').toUpperCase();
}

async function compressAvatarToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    // Fill white background so transparent PNGs render cleanly as JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const side = Math.min(srcW, srcH);
    const sx = Math.max(0, (srcW - side) / 2);
    const sy = Math.max(0, (srcH - side) / 2);

    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: UiLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'th', label: 'ไทย (Thai)' },
];

export default function AccountSettingsPage() {
  const { user, updateUser, clearUser } = useAuth();
  const navigate = useNavigate();

  // Collapsible section toggles
  const [nameSectionOpen, setNameSectionOpen] = useState(true);
  const [emailSectionOpen, setEmailSectionOpen] = useState(false);
  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);
  const [languageSectionOpen, setLanguageSectionOpen] = useState(true);

  // 1. Name & image state
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [savingName, setSavingName] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 2. Email state
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState(user?.email ?? '');
  const [emailPassword, setEmailPassword] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  // 3. Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // 4. Language custom dropdown state
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [savingLanguage, setSavingLanguage] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  // 5. Security & danger actions
  const [loggingOutEverywhere, setLoggingOutEverywhere] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [toast, setToast] = useState<ToastItem | null>(null);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    setToast({ id: String(Date.now()), message, tone });
  }, []);

  useEffect(() => {
    if (user) {
      setDisplayName(user.displayName);
      setNewEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    if (!langDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && langDropdownRef.current && !langDropdownRef.current.contains(target)) {
        setLangDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangDropdownOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [langDropdownOpen]);

  if (!user) {
    return null;
  }

  const currentLanguage: UiLanguage = user.language ?? 'th';
  const currentLanguageLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.value === currentLanguage)?.label ?? 'English';

  const handleSaveName = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = displayName.trim();
    if (!clean) {
      showToast('Please enter a name.', 'warning');
      return;
    }
    setSavingName(true);
    try {
      const res = await api.updateProfile({ displayName: clean });
      updateUser(res.user);
      showToast('Name saved.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update name.', 'danger');
    } finally {
      setSavingName(false);
    }
  };

  const handleAvatarFile = async (file: File) => {
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressAvatarToDataUrl(file);
      const res = await api.updateProfile({ avatarUrl: dataUrl });
      updateUser(res.user);
      showToast('Profile image updated.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not upload profile image.',
        'danger',
      );
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    try {
      const res = await api.updateProfile({ avatarUrl: null });
      updateUser(res.user);
      showToast('Profile image removed.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not remove image.', 'danger');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleVerifyEmail = async () => {
    setVerifyingEmail(true);
    try {
      const res = await api.verifyEmail();
      updateUser(res.user);
      showToast('Email verified.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not verify email.', 'danger');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleSaveEmail = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanEmail = newEmail.trim();
    if (!cleanEmail || !emailPassword) {
      showToast('Please enter your new email and current password.', 'warning');
      return;
    }
    setSavingEmail(true);
    try {
      const res = await api.changeEmail({ email: cleanEmail, password: emailPassword });
      updateUser(res.user);
      setEmailPassword('');
      setEmailSectionOpen(false);
      showToast('Email updated.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not change email.', 'danger');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      showToast('Please fill in both current and new password.', 'warning');
      return;
    }
    if (newPassword.length < LIMITS.passwordMin) {
      showToast(`New password must be at least ${LIMITS.passwordMin} characters.`, 'warning');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'warning');
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSectionOpen(false);
      showToast('Password updated.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update password.', 'danger');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSelectLanguage = async (nextLang: UiLanguage) => {
    setLangDropdownOpen(false);
    if (nextLang === currentLanguage) return;
    setSavingLanguage(true);
    try {
      const res = await api.updateProfile({ language: nextLang });
      updateUser(res.user);
      showToast(
        nextLang === 'en' ? 'Language updated to English.' : 'เปลี่ยนภาษาเป็นไทยแล้ว',
        'success',
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update language.', 'danger');
    } finally {
      setSavingLanguage(false);
    }
  };

  const handleLogoutEverywhere = async () => {
    setLoggingOutEverywhere(true);
    try {
      await api.logoutEverywhereElse();
      showToast('Logged out from all other devices.', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Could not log out other sessions.',
        'danger',
      );
    } finally {
      setLoggingOutEverywhere(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!deletePassword) {
      showToast('Please enter your password to confirm.', 'warning');
      return;
    }
    setDeletingAccount(true);
    try {
      await api.deleteAccount({ password: deletePassword });
      setDeleteDialogOpen(false);
      clearUser();
      navigate('/', { replace: true });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete account.', 'danger');
      setDeletingAccount(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--ml-canvas)] text-[var(--ml-ink)] flex flex-col overflow-x-clip">
      {/* Top Header */}
      <header className="h-16 px-4 sm:px-8 border-b border-[var(--ml-divider)] bg-[var(--ml-canvas)] flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="h-9 px-2.5 sm:px-3.5 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-xs sm:text-sm font-semibold text-[var(--ml-ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>กลับหน้าหลัก</span>
          </button>
          <BrandLogo size={24} className="whitespace-nowrap min-w-0" />
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              className="w-9 h-9 rounded-full object-cover border border-[var(--ml-divider)]"
            />
          ) : (
            <span className="w-9 h-9 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-bold inline-flex items-center justify-center">
              {getInitials(user.displayName)}
            </span>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[680px] mx-auto px-5 sm:px-8 py-8 sm:py-12">
        <h1 className="m-0 text-3xl sm:text-[34px] font-bold tracking-tight text-[var(--ml-ink)] mb-8">
          Account settings
        </h1>

        <div className="space-y-8">
          {/* 1. Name & image */}
          <section aria-labelledby="section-name-image" className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <h2 id="section-name-image" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
                  Name &amp; image
                </h2>
                <div className="flex items-center gap-3 min-w-0">
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt=""
                      className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--ml-divider)]"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-bold inline-flex items-center justify-center shrink-0">
                      {getInitials(user.displayName)}
                    </span>
                  )}
                  <span className="text-sm text-[var(--ml-ink-2)] truncate min-w-0">
                    Logged in as <strong className="font-semibold text-[var(--ml-ink)]">{user.displayName}</strong>.
                  </span>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={nameSectionOpen}
                aria-label={nameSectionOpen ? 'Collapse Name & image' : 'Expand Name & image'}
                onClick={() => setNameSectionOpen((v) => !v)}
                className="w-9 h-9 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {nameSectionOpen ? (
                  <ChevronUp className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>

            {nameSectionOpen && (
              <div className="pt-1 space-y-6">
                <form onSubmit={(e) => void handleSaveName(e)} className="space-y-3 max-w-md">
                  <div>
                    <label
                      htmlFor="account-display-name"
                      className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                    >
                      Name
                    </label>
                    <input
                      id="account-display-name"
                      type="text"
                      required
                      maxLength={LIMITS.displayNameMax}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="ml-field-input w-full h-11 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingName || !displayName.trim()}
                    className="h-10 px-5 rounded-full bg-[#1F242D] hover:bg-[#101834] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    {savingName ? 'Saving…' : 'Save name'}
                  </button>
                </form>

                <div className="space-y-2 max-w-md">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-sm font-semibold text-[var(--ml-ink)]">
                      Profile image
                    </span>
                    {user.avatarUrl && (
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => void handleRemoveAvatar()}
                        className="text-xs font-semibold text-[var(--ml-danger)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remove image</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAvatarFile(file);
                    }}
                    className="sr-only"
                  />

                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragActive(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) void handleAvatarFile(file);
                    }}
                    className={`w-full rounded-2xl border-2 border-dashed p-6 text-center flex flex-col items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 ${
                      dragActive
                        ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/50'
                        : 'border-[var(--ml-divider)] bg-[#FAFAFB] hover:bg-[var(--ml-surface-hover)]/60 hover:border-[var(--ml-ink-2)]/40'
                    }`}
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="w-7 h-7 text-[var(--ml-primary)] animate-spin" aria-hidden="true" />
                    ) : user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt=""
                        className="w-14 h-14 rounded-full object-cover border border-[var(--ml-divider)]"
                      />
                    ) : (
                      <ImageIcon className="w-7 h-7 text-[var(--ml-muted)]" aria-hidden="true" />
                    )}
                    <div className="text-sm text-[var(--ml-ink-2)]">
                      Drag and drop or{' '}
                      <span className="underline font-semibold text-[var(--ml-ink)]">
                        Click to add an image
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Email */}
          <section aria-labelledby="section-email" className="space-y-3 pt-2">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 id="section-email" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
                    Email
                  </h2>
                  {user.emailVerified ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-semibold">
                      Verified
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EBEEF2] text-[#4A5368] text-xs font-semibold">
                      Unverified
                    </span>
                  )}
                </div>

                {!user.emailVerified && (
                  <div>
                    <button
                      type="button"
                      disabled={verifyingEmail}
                      onClick={() => void handleVerifyEmail()}
                      className="text-sm font-medium text-[var(--ml-ink)] underline hover:text-[var(--ml-primary)] cursor-pointer disabled:opacity-50"
                    >
                      {verifyingEmail ? 'Verifying…' : 'Verify your email here.'}
                    </button>
                  </div>
                )}

                <p className="m-0 text-sm text-[var(--ml-ink-2)] break-words">
                  Your email is <span className="font-medium text-[var(--ml-ink)] break-all">{user.email}</span>
                </p>
              </div>

              <button
                type="button"
                aria-expanded={emailSectionOpen}
                aria-label={emailSectionOpen ? 'Collapse Email' : 'Expand Email'}
                onClick={() => setEmailSectionOpen((v) => !v)}
                className="w-9 h-9 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {emailSectionOpen ? (
                  <ChevronUp className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>

            {emailSectionOpen && (
              <form onSubmit={(e) => void handleSaveEmail(e)} className="pt-2 space-y-3 max-w-md">
                <div>
                  <label
                    htmlFor="account-new-email"
                    className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                  >
                    New email
                  </label>
                  <input
                    id="account-new-email"
                    type="email"
                    required
                    maxLength={LIMITS.emailMax}
                    autoComplete="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="ml-field-input w-full h-11 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="account-email-password"
                    className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                  >
                    Current password
                  </label>
                  <input
                    id="account-email-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={emailPassword}
                    onChange={(e) => setEmailPassword(e.target.value)}
                    className="ml-field-input w-full h-11 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingEmail || !newEmail.trim() || !emailPassword}
                  className="h-10 px-5 rounded-full bg-[#1F242D] hover:bg-[#101834] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {savingEmail ? 'Saving…' : 'Save email'}
                </button>
              </form>
            )}
          </section>

          {/* 3. Password */}
          <section aria-labelledby="section-password" className="space-y-3 pt-2">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h2 id="section-password" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
                  Password
                </h2>
                <p className="m-0 text-sm text-[var(--ml-ink-2)]">
                  Update your account password.
                </p>
              </div>

              <button
                type="button"
                aria-expanded={passwordSectionOpen}
                aria-label={passwordSectionOpen ? 'Collapse Password' : 'Expand Password'}
                onClick={() => setPasswordSectionOpen((v) => !v)}
                className="w-9 h-9 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {passwordSectionOpen ? (
                  <ChevronUp className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>

            {passwordSectionOpen && (
              <form onSubmit={(e) => void handleSavePassword(e)} className="pt-2 space-y-3 max-w-md">
                <div>
                  <label
                    htmlFor="account-current-password"
                    className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                  >
                    Current password
                  </label>
                  <input
                    id="account-current-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="ml-field-input w-full h-11 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="account-new-password"
                    className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                  >
                    New password
                  </label>
                  <input
                    id="account-new-password"
                    type="password"
                    required
                    minLength={LIMITS.passwordMin}
                    maxLength={LIMITS.passwordMax}
                    autoComplete="new-password"
                    placeholder={`Minimum ${LIMITS.passwordMin} characters`}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="ml-field-input w-full h-11 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="account-confirm-password"
                    className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="account-confirm-password"
                    type="password"
                    required
                    minLength={LIMITS.passwordMin}
                    maxLength={LIMITS.passwordMax}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="ml-field-input w-full h-11 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
                  className="h-10 px-5 rounded-full bg-[#1F242D] hover:bg-[#101834] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {savingPassword ? 'Saving…' : 'Save password'}
                </button>
              </form>
            )}
          </section>

          {/* 4. Language */}
          <section aria-labelledby="section-language" className="space-y-3 pt-2">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5">
                  <h2 id="section-language" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
                    Language
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FDE68A] text-[#78350F] text-xs font-bold">
                    New
                  </span>
                </div>
                <p className="m-0 text-sm text-[var(--ml-ink-2)]">
                  Your language: <span className="font-medium text-[var(--ml-ink)]">{currentLanguageLabel}</span>
                </p>
              </div>

              <button
                type="button"
                aria-expanded={languageSectionOpen}
                aria-label={languageSectionOpen ? 'Collapse Language' : 'Expand Language'}
                onClick={() => setLanguageSectionOpen((v) => !v)}
                className="w-9 h-9 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                {languageSectionOpen ? (
                  <ChevronUp className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>

            {languageSectionOpen && (
              <div ref={langDropdownRef} className="relative max-w-xs pt-1">
                <button
                  type="button"
                  disabled={savingLanguage}
                  aria-haspopup="listbox"
                  aria-expanded={langDropdownOpen}
                  onClick={() => setLangDropdownOpen((v) => !v)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-sm font-medium text-[var(--ml-ink)] flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <span className="inline-flex items-center gap-2.5 truncate">
                    <Globe className="w-4 h-4 text-[var(--ml-ink-2)] shrink-0" aria-hidden="true" />
                    <span>{currentLanguageLabel}</span>
                  </span>
                  <ChevronDown className="w-4 h-4 text-[var(--ml-muted)] shrink-0" aria-hidden="true" />
                </button>

                {langDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Select language"
                    className="absolute left-0 right-0 top-full mt-1.5 rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-2)] py-1.5 z-40"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = opt.value === currentLanguage;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => void handleSelectLanguage(opt.value)}
                          className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] font-semibold'
                              : 'text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {active && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <hr className="my-10 border-0 border-t border-[var(--ml-divider)]" />

        {/* Log out everywhere else & Delete account */}
        <div className="space-y-8">
          <section aria-labelledby="section-logout-everywhere" className="space-y-3">
            <h2 id="section-logout-everywhere" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
              Log out everywhere else
            </h2>
            <p className="m-0 text-sm text-[var(--ml-ink-2)]">
              This will log you out from all devices except the current one.
            </p>
            <div>
              <button
                type="button"
                disabled={loggingOutEverywhere}
                onClick={() => void handleLogoutEverywhere()}
                className="h-10 px-5 rounded-full bg-[#FCE8E8] hover:bg-[#FAD4D4] text-[#B42318] text-sm font-semibold cursor-pointer transition-colors disabled:opacity-50"
              >
                {loggingOutEverywhere ? 'Logging out…' : 'Log out everywhere else'}
              </button>
            </div>
          </section>

          <section aria-labelledby="section-delete-account" className="space-y-3">
            <h2 id="section-delete-account" className="m-0 text-lg font-bold text-[var(--ml-ink)]">
              Delete account
            </h2>
            <p className="m-0 text-sm text-[var(--ml-ink-2)]">
              Your account will be permanently deleted. Are you sure?
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  setDeletePassword('');
                  setDeleteDialogOpen(true);
                }}
                className="h-10 px-5 rounded-full bg-[#D92D20] hover:bg-[#B42318] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                Delete account
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Delete Account NativeDialog Confirmation */}
      <NativeDialog
        open={deleteDialogOpen}
        onClose={() => {
          if (!deletingAccount) setDeleteDialogOpen(false);
        }}
        title="Delete account permanently?"
        closedBy="closerequest"
        className="w-[420px]"
        bodyClassName="p-6"
      >
        <form onSubmit={(e) => void handleDeleteAccount(e)} className="mt-3 space-y-4">
          <p className="m-0 text-sm text-[var(--ml-ink-2)] leading-[1.6]">
            All of your projects, folders, and response data will be permanently deleted. Enter your password to confirm.
          </p>

          <div>
            <label
              htmlFor="delete-account-password"
              className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
            >
              Current password
            </label>
            <input
              id="delete-account-password"
              type="password"
              required
              autoFocus
              autoComplete="current-password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className="ml-field-input w-full h-11 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={deletingAccount}
              onClick={() => setDeleteDialogOpen(false)}
              className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deletingAccount || !deletePassword}
              className="h-10 px-5 rounded-full bg-[#D92D20] hover:bg-[#B42318] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {deletingAccount ? 'Deleting…' : 'Delete account'}
            </button>
          </div>
        </form>
      </NativeDialog>

      <ToastContainer toast={toast} onDismiss={() => setToast(null)} position="bottom" />
    </div>
  );
}
