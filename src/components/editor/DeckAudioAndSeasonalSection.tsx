import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Music,
  Play,
  Square,
  Upload,
  Trash2,
  Volume2,
  Snowflake,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { LIMITS } from '../../../shared/constants.js';
import { getActiveSeasonalEvents } from '../../../shared/seasonal.js';
import type { BgmTrackId, Deck, SeasonalThemeId } from '../../../shared/types.js';
import { api, ApiError } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.js';
import { BUILT_IN_BGM_TRACKS, bgmEngine } from '../../lib/bgmEngine.js';

interface DeckAudioAndSeasonalSectionProps {
  deck: Deck;
  onUpdateDeckSettings: (patch: Partial<Deck['settings']>) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DeckAudioAndSeasonalSection({
  deck,
  onUpdateDeckSettings,
  onNotify,
}: DeckAudioAndSeasonalSectionProps) {
  const { user, setUser } = useAuth();
  const [previewTrack, setPreviewTrack] = useState<BgmTrackId | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTrack: BgmTrackId = deck.settings.bgmTrack ?? 'none';
  const bgmVolume = deck.settings.bgmVolume ?? 0.6;
  const selectedSeason: SeasonalThemeId = deck.settings.seasonalTheme ?? 'none';
  const customAudio = user?.customAudio ?? null;

  const activeSeasonalEvents = useMemo(() => getActiveSeasonalEvents(), []);

  useEffect(() => {
    const unsubscribe = bgmEngine.subscribe((state) => {
      if (!state.playing) {
        setPreviewTrack(null);
      } else {
        setPreviewTrack(state.track === 'none' ? null : state.track);
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        bgmEngine.stop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      bgmEngine.stop();
    };
  }, []);

  const handleTogglePreview = async (trackId: BgmTrackId) => {
    if (previewTrack === trackId) {
      bgmEngine.stop();
      setPreviewTrack(null);
      return;
    }
    const ok = await bgmEngine.play(trackId, {
      customUrl: customAudio?.url ?? null,
      volume: bgmVolume,
      muted: false,
    });
    if (ok) {
      setPreviewTrack(trackId);
    } else {
      setPreviewTrack(null);
      onNotify('ไม่สามารถเล่นตัวอย่างเสียงได้', 'warning');
    }
  };

  const handleSelectTrack = (trackId: BgmTrackId) => {
    if (trackId === 'none') {
      bgmEngine.stop();
      setPreviewTrack(null);
    }
    onUpdateDeckSettings({ bgmTrack: trackId });
  };

  const handleVolumeChange = (nextVol: number) => {
    bgmEngine.setVolume(nextVol);
    onUpdateDeckSettings({ bgmVolume: nextVol });
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > LIMITS.customAudioMaxBytes) {
      onNotify('ขนาดไฟล์เสียงต้องไม่เกิน 4 MB', 'warning');
      return;
    }
    if (file.type && !file.type.startsWith('audio/')) {
      onNotify('กรุณาเลือกไฟล์เสียง (MP3, M4A, OGG, WAV)', 'warning');
      return;
    }

    setUploading(true);
    try {
      const res = await api.uploadCustomBgm(file);
      setUser(res.user);
      onUpdateDeckSettings({ bgmTrack: 'custom' });
      onNotify('อัปโหลดเสียงพื้นหลังสำเร็จ', 'success');
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'อัปโหลดไฟล์เสียงไม่สำเร็จ กรุณาลองใหม่';
      onNotify(msg, 'danger');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteCustom = async () => {
    setDeleting(true);
    try {
      if (previewTrack === 'custom') {
        bgmEngine.stop();
        setPreviewTrack(null);
      }
      const res = await api.deleteCustomBgm();
      setUser(res.user);
      if (selectedTrack === 'custom') {
        onUpdateDeckSettings({ bgmTrack: 'none' });
      }
      onNotify('ลบไฟล์เสียงส่วนตัวแล้ว', 'info');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'ลบไฟล์เสียงไม่สำเร็จ';
      onNotify(msg, 'danger');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <hr className="border-0 border-t border-[var(--ml-divider)]" />

      {/* Background Music (BGM) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ml-muted)] inline-flex items-center gap-1.5">
            <Music className="w-3.5 h-3.5 text-[var(--ml-primary)]" aria-hidden="true" />
            <span>เพลงพื้นหลัง · BGM</span>
          </div>
          {selectedTrack !== 'none' && (
            <button
              type="button"
              onClick={() => handleSelectTrack('none')}
              className="text-xs font-medium text-[var(--ml-muted)] hover:text-[var(--ml-danger)] cursor-pointer"
            >
              ปิดเพลง
            </button>
          )}
        </div>

        {/* Built-in 3 Approved Tracks */}
        <div className="space-y-1.5">
          {BUILT_IN_BGM_TRACKS.map((track) => {
            const isSelected = selectedTrack === track.id;
            const isPreviewing = previewTrack === track.id;
            return (
              <div
                key={track.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/60'
                    : 'border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectTrack(track.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[var(--ml-ink)] truncate">
                    {track.name}
                  </div>
                  <div className="text-[11px] text-[var(--ml-muted)] truncate">
                    {track.subtitle}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleTogglePreview(track.id)}
                  aria-label={isPreviewing ? `หยุดตัวอย่าง ${track.name}` : `ฟังตัวอย่าง ${track.name}`}
                  title={isPreviewing ? 'หยุดฟัง' : 'ฟังตัวอย่าง'}
                  className={`w-7 h-7 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    isPreviewing
                      ? 'bg-[var(--ml-primary)] text-white'
                      : 'bg-[var(--ml-workspace)] text-[var(--ml-ink-2)] hover:bg-[var(--ml-primary-soft)] hover:text-[var(--ml-primary)]'
                  }`}
                >
                  {isPreviewing ? (
                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            );
          })}

          {/* Custom User Audio Slot (1 per user, <= 4 MB via Vercel Blob) */}
          <div
            className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
              selectedTrack === 'custom' && customAudio
                ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/60'
                : 'border-dashed border-[var(--ml-divider)] bg-[var(--ml-workspace)]/50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--ml-ink)]">
                เสียงส่วนตัว (1 ไฟล์/บัญชี)
              </div>
              <span className="text-[11px] text-[var(--ml-muted)]">≤ 4 MB</span>
            </div>

            {customAudio ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectTrack('custom')}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="text-xs font-medium text-[var(--ml-ink)] truncate">
                    {customAudio.fileName}
                  </div>
                  <div className="text-[11px] text-[var(--ml-muted)]">
                    {formatBytesMb(customAudio.sizeBytes)}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTogglePreview('custom')}
                    aria-label={previewTrack === 'custom' ? 'หยุดฟังเสียงส่วนตัว' : 'ฟังตัวอย่างเสียงส่วนตัว'}
                    title={previewTrack === 'custom' ? 'หยุดฟัง' : 'ฟังตัวอย่าง'}
                    className={`w-7 h-7 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
                      previewTrack === 'custom'
                        ? 'bg-[var(--ml-primary)] text-white'
                        : 'bg-white border border-[var(--ml-divider)] text-[var(--ml-ink-2)] hover:text-[var(--ml-primary)]'
                    }`}
                  >
                    {previewTrack === 'custom' ? (
                      <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-3 h-3 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title="เปลี่ยนไฟล์เสียง"
                    aria-label="เปลี่ยนไฟล์เสียง"
                    className="w-7 h-7 rounded-full bg-white border border-[var(--ml-divider)] text-[var(--ml-ink-2)] hover:text-[var(--ml-primary)] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteCustom()}
                    title="ลบไฟล์เสียง"
                    aria-label="ลบไฟล์เสียง"
                    className="w-7 h-7 rounded-full bg-white border border-[var(--ml-divider)] text-[var(--ml-muted)] hover:text-[var(--ml-danger)] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-8 px-3 rounded-lg bg-white hover:bg-[var(--ml-surface-hover)] border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {uploading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>กำลังอัปโหลด…</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5 text-[var(--ml-primary)]" aria-hidden="true" />
                    <span>อัปโหลดเสียงเอง (MP3 / M4A)</span>
                  </>
                )}
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/ogg,audio/wav,audio/aac,audio/webm"
              className="hidden"
              onChange={(e) => void handleUploadFile(e)}
            />
          </div>
        </div>

        {/* Volume Slider */}
        {selectedTrack !== 'none' && (
          <div className="flex items-center gap-2 pt-1">
            <Volume2 className="w-3.5 h-3.5 text-[var(--ml-muted)] shrink-0" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(bgmVolume * 100)}
              onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
              aria-label="ระดับเสียงเพลงพื้นหลัง"
              className="flex-1 accent-[var(--ml-primary)] cursor-pointer"
            />
            <span className="text-xs font-mono tabular-nums text-[var(--ml-muted)] w-9 text-right">
              {Math.round(bgmVolume * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Seasonal Event Theme (only visible during active festival windows) */}
      {activeSeasonalEvents.length > 0 && (
        <>
          <hr className="border-0 border-t border-[var(--ml-divider)]" />
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ml-muted)] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--ml-primary)]" aria-hidden="true" />
              <span>ธีมเทศกาลพิเศษ · Seasonal Event</span>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onUpdateDeckSettings({ seasonalTheme: 'none' })}
                className={`w-full px-2.5 py-2 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                  selectedSeason === 'none'
                    ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/60 text-[var(--ml-ink)] font-semibold'
                    : 'border-[var(--ml-divider)] bg-white text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)]/60'
                }`}
              >
                ปกติ (ไม่ใช้เอฟเฟกต์เทศกาล)
              </button>

              {activeSeasonalEvents.map((ev) => {
                const isSelected = selectedSeason === ev.id;
                const Icon = ev.id === 'christmas' ? Snowflake : Sparkles;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onUpdateDeckSettings({ seasonalTheme: ev.id })}
                    className={`w-full px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? ev.id === 'christmas'
                          ? 'border-[#dc2626] bg-[#fef2f2]'
                          : 'border-[#d97706] bg-[#fffbeb]'
                        : 'border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center gap-1.5">
                        <Icon
                          className={`w-3.5 h-3.5 ${
                            ev.id === 'christmas' ? 'text-[#dc2626]' : 'text-[#d97706]'
                          }`}
                          aria-hidden="true"
                        />
                        {ev.labelTh}
                      </span>
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-full bg-black/5 text-[var(--ml-muted)]">
                        {ev.windowLabelTh}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--ml-muted)] mt-0.5">
                      {ev.descriptionTh}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
