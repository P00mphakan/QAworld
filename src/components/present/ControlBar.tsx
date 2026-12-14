import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  QrCode,
  MessageSquare,
  Maximize,
  Minimize,
  MoreHorizontal,
  Edit3,
  Keyboard,
  RotateCcw,
  Square,
  Timer,
  CheckCircle2,
  Trophy,
  Flame,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Slide, SlideId, ThemeId } from '../../../shared/types.js';

interface ControlBarProps {
  visible: boolean;
  slides: Slide[];
  activeSlideIndex: number;
  activeSlide: Slide | null;
  votingLocked: boolean;
  resultsHidden: boolean;
  showQr: boolean;
  showFeed: boolean;
  showPinHeatmap: boolean;
  isFullscreen: boolean;
  hasBgm?: boolean;
  bgmPlaying?: boolean;
  theme: ThemeId;
  shortcutsDisabled: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSelectSlide: (slideId: SlideId) => void;
  onToggleLock: () => void;
  onToggleHide: () => void;
  onToggleQr: () => void;
  onOpenFullscreenQr: () => void;
  onToggleFeed: () => void;
  onTogglePinHeatmap: () => void;
  onQuizAction: (action: 'start' | 'reveal' | 'reset_timer') => void;
  onOpenLeaderboard: () => void;
  onToggleFullscreen: () => void;
  onToggleBgm?: () => void;
  onChangeTheme: (theme: ThemeId) => void;
  onResetCurrentSlide: () => void;
  onBackToEditor: () => void;
  onEndPresentation: () => void;
  onToggleShortcutsDisabled: () => void;
  onOpenHelp: () => void;
  onInteract: () => void;
}

export function ControlBar({
  visible,
  slides,
  activeSlideIndex,
  activeSlide,
  votingLocked,
  resultsHidden,
  showQr,
  showFeed,
  showPinHeatmap,
  isFullscreen,
  hasBgm = false,
  bgmPlaying = false,
  theme,
  shortcutsDisabled,
  onPrev,
  onNext,
  onSelectSlide,
  onToggleLock,
  onToggleHide,
  onToggleQr,
  onOpenFullscreenQr,
  onToggleFeed,
  onTogglePinHeatmap,
  onQuizAction,
  onOpenLeaderboard,
  onToggleFullscreen,
  onToggleBgm,
  onChangeTheme,
  onResetCurrentSlide,
  onBackToEditor,
  onEndPresentation,
  onToggleShortcutsDisabled,
  onOpenHelp,
  onInteract,
}: ControlBarProps) {
  const [slidePopoverOpen, setSlidePopoverOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const isDark = theme === 'dark';
  const barBg = isDark ? 'bg-[#171A30]/92 text-[#F4F5FA] border-[#2A2E4A]' : 'bg-white/92 text-[var(--ml-ink)] border-[var(--ml-divider)]';
  const hoverBtn = isDark ? 'hover:bg-white/10' : 'hover:bg-[var(--ml-surface-hover)]';

  const isQuiz = activeSlide?.type === 'select_answer' || activeSlide?.type === 'type_answer';
  const isQuizLobby = activeSlide?.state.quizPhase === 'lobby';
  const isPinWithZone =
    activeSlide?.type === 'pin_on_image' && Boolean(activeSlide.settings.targetZone);
  const isPinSlide = activeSlide?.type === 'pin_on_image';
  const hasScoredSlides = slides.some(
    (s) =>
      s.type === 'select_answer' ||
      s.type === 'type_answer' ||
      (s.type === 'multiple_choice' && s.options.some((o) => o.isCorrect)) ||
      (s.type === 'pin_on_image' && Boolean(s.settings.targetZone)),
  );
  const isLastSlideWithScores =
    activeSlideIndex === slides.length - 1 &&
    hasScoredSlides &&
    activeSlide?.type !== 'leaderboard';
  const hasQuizControls = isQuiz || isPinWithZone || isLastSlideWithScores;

  return (
    <div
      onMouseEnter={onInteract}
      onFocus={onInteract}
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[var(--z-control-bar)] transition-all duration-200 ${
        visible || slidePopoverOpen || moreOpen || hasQuizControls
          ? 'opacity-100 translate-y-0'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      {/* Slide Jump Popover */}
      {slidePopoverOpen && (
        <div
          role="dialog"
          aria-label="เลือกสไลด์"
          className={`mb-2 w-72 max-h-64 overflow-y-auto rounded-2xl border shadow-[var(--shadow-2)] p-2 ${
            isDark ? 'bg-[#171A30] border-[#2A2E4A] text-[#F4F5FA]' : 'bg-white border-[var(--ml-divider)] text-[var(--ml-ink)]'
          }`}
        >
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                onSelectSlide(s.id);
                setSlidePopoverOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center gap-2 cursor-pointer ${
                idx === activeSlideIndex
                  ? 'bg-[var(--ml-primary)] text-white font-semibold'
                  : hoverBtn
              }`}
            >
              <span className="tabular-nums opacity-75 w-5">{idx + 1}.</span>
              <span className="truncate flex-1">{s.question || 'ไม่มีคำถาม'}</span>
            </button>
          ))}
        </div>
      )}

      {/* More Menu Popover */}
      {moreOpen && (
        <div
          role="menu"
          className={`mb-2 ml-auto w-64 rounded-2xl border shadow-[var(--shadow-2)] p-2 text-xs ${
            isDark ? 'bg-[#171A30] border-[#2A2E4A] text-[#F4F5FA]' : 'bg-white border-[var(--ml-divider)] text-[var(--ml-ink)]'
          }`}
        >
          <div className="px-2.5 py-1.5 font-semibold opacity-70">ธีมหน้าจอ · Theme</div>
          <div className="grid grid-cols-3 gap-1 px-1 pb-2">
            {(
              [
                { id: 'light', label: 'Light' },
                { id: 'warm', label: 'Warm' },
                { id: 'dark', label: 'Dark' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="menuitemradio"
                aria-checked={theme === t.id}
                onClick={() => onChangeTheme(t.id)}
                className={`h-8 rounded-lg font-semibold cursor-pointer ${
                  theme === t.id
                    ? 'bg-[var(--ml-primary)] text-white'
                    : hoverBtn
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <hr className={`my-1 border-0 border-t ${isDark ? 'border-[#2A2E4A]' : 'border-[var(--ml-divider)]'}`} />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              onOpenFullscreenQr();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between cursor-pointer ${hoverBtn}`}
          >
            <span className="flex items-center gap-2">
              <QrCode className="w-4 h-4" aria-hidden="true" />
              QR เต็มจอ (ตั้งค่า LAN)
            </span>
            <kbd className="opacity-65 font-mono">⇧Q</kbd>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              onResetCurrentSlide();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center gap-2 cursor-pointer text-[var(--ml-danger)] ${hoverBtn}`}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            ล้างผลลัพธ์สไลด์นี้…
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              onBackToEditor();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center gap-2 cursor-pointer ${hoverBtn}`}
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
            กลับไปแก้ไข (Editor)
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              onEndPresentation();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center gap-2 cursor-pointer text-[var(--ml-danger)] font-semibold ${hoverBtn}`}
          >
            <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            จบการนำเสนอ (กลับหน้า Home)
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => onToggleShortcutsDisabled()}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between cursor-pointer ${hoverBtn}`}
          >
            <span>คีย์ลัดตัวอักษรเดียว</span>
            <span className="font-semibold">{shortcutsDisabled ? 'ปิด' : 'เปิด'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMoreOpen(false);
              onOpenHelp();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between cursor-pointer ${hoverBtn}`}
          >
            <span className="flex items-center gap-2">
              <Keyboard className="w-4 h-4" aria-hidden="true" />
              คีย์ลัดทั้งหมด
            </span>
            <kbd className="opacity-65 font-mono">?</kbd>
          </button>
        </div>
      )}

      {/* Main Pill */}
      <div
        role="toolbar"
        aria-label="แผงควบคุมการนำเสนอ"
        className={`h-[52px] px-2 rounded-full border backdrop-blur-md shadow-[var(--shadow-2)] flex items-center gap-1 ${barBg}`}
      >
        <button
          type="button"
          onClick={onPrev}
          disabled={activeSlideIndex <= 0}
          title="สไลด์ก่อนหน้า (←)"
          aria-label="สไลด์ก่อนหน้า"
          aria-keyshortcuts="ArrowLeft PageUp"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-35 cursor-pointer ${hoverBtn}`}
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            setMoreOpen(false);
            setSlidePopoverOpen((v) => !v);
          }}
          aria-label="เลือกสไลด์"
          className={`h-9 px-3 rounded-full text-sm font-semibold tabular-nums cursor-pointer ${hoverBtn}`}
        >
          {slides.length > 0 ? `${activeSlideIndex + 1} / ${slides.length}` : '0 / 0'}
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!isQuizLobby && activeSlideIndex >= slides.length - 1}
          title={isQuizLobby ? 'เริ่มคำถาม (→)' : 'สไลด์ถัดไป (→)'}
          aria-label={isQuizLobby ? 'เริ่มคำถาม' : 'สไลด์ถัดไป'}
          aria-keyshortcuts={isQuizLobby ? 'ArrowRight PageDown Space Enter' : 'ArrowRight PageDown Space'}
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center disabled:opacity-35 cursor-pointer ${hoverBtn}`}
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>

        <span className={`w-px h-5 mx-1 ${isDark ? 'bg-[#2A2E4A]' : 'bg-[var(--ml-divider)]'}`} aria-hidden="true" />

        {isQuiz && (
          <button
            type="button"
            onClick={() => onQuizAction('start')}
            className="h-9 px-3 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Timer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>เริ่มจับเวลา</span>
          </button>
        )}

        {(isQuiz || isPinWithZone) && (
          <button
            type="button"
            onClick={() => onQuizAction('reveal')}
            className="h-9 px-3 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>เฉลยคำตอบ</span>
          </button>
        )}

        {(isQuiz || isLastSlideWithScores) && (
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className={`h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              isLastSlideWithScores
                ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B]/40'
                : hoverBtn
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
            <span>{isLastSlideWithScores ? '🏆 ดู Leaderboard (Top 5)' : 'ดู Leaderboard'}</span>
          </button>
        )}

        {isPinSlide && (
          <button
            type="button"
            onClick={onTogglePinHeatmap}
            aria-pressed={showPinHeatmap}
            title="แสดง Heatmap ความหนาแน่นของหมุด"
            className={`h-9 px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
              showPinHeatmap ? 'bg-[var(--ml-danger-soft)] text-[var(--ml-accent)]' : hoverBtn
            }`}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Heatmap</span>
          </button>
        )}

        {(isQuiz || isPinSlide) && (
          <span className={`w-px h-5 mx-1 ${isDark ? 'bg-[#2A2E4A]' : 'bg-[var(--ml-divider)]'}`} aria-hidden="true" />
        )}

        <button
          type="button"
          onClick={onToggleLock}
          aria-pressed={votingLocked}
          title={votingLocked ? 'เปิดรับคำตอบ (L)' : 'ปิดรับคำตอบ (L)'}
          aria-label="ปิดหรือเปิดรับคำตอบ"
          aria-keyshortcuts="l"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${
            votingLocked ? 'bg-[var(--ml-warning-soft)] text-[var(--ml-warning)]' : hoverBtn
          }`}
        >
          {votingLocked ? (
            <Lock className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Unlock className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleHide}
          aria-pressed={resultsHidden}
          title={resultsHidden ? 'แสดงผลลัพธ์ (H)' : 'ซ่อนผลลัพธ์ (H)'}
          aria-label="ซ่อนหรือแสดงผลลัพธ์"
          aria-keyshortcuts="h"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${
            resultsHidden ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]' : hoverBtn
          }`}
        >
          {resultsHidden ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleQr}
          aria-pressed={showQr}
          title="ซ่อน/แสดง QR (Q) · Shift+Q เต็มจอ"
          aria-label="ซ่อนหรือแสดง QR"
          aria-keyshortcuts="q"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${
            showQr ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]' : hoverBtn
          }`}
        >
          <QrCode className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleFeed}
          aria-pressed={showFeed}
          title="ซ่อน/แสดงฟีดชื่อผู้ตอบ (N)"
          aria-label="ซ่อนหรือแสดงฟีดชื่อ"
          aria-keyshortcuts="n"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${
            showFeed ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]' : hoverBtn
          }`}
        >
          <MessageSquare className="w-4 h-4" aria-hidden="true" />
        </button>

        {hasBgm && onToggleBgm && (
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmPlaying}
            title={bgmPlaying ? 'ปิดเสียงเพลงพื้นหลัง (M)' : 'เปิดเสียงเพลงพื้นหลัง (M)'}
            aria-label={bgmPlaying ? 'ปิดเสียงเพลงพื้นหลัง' : 'เปิดเสียงเพลงพื้นหลัง'}
            aria-keyshortcuts="m"
            className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${
              bgmPlaying ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]' : hoverBtn
            }`}
          >
            {bgmPlaying ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-pressed={isFullscreen}
          title="เต็มจอ (F)"
          aria-label="โหมดเต็มจอ"
          aria-keyshortcuts="f"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${hoverBtn}`}
        >
          {isFullscreen ? (
            <Minimize className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Maximize className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setSlidePopoverOpen(false);
            setMoreOpen((v) => !v);
          }}
          aria-expanded={moreOpen}
          title="เมนูเพิ่มเติม"
          aria-label="เมนูเพิ่มเติม"
          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer ${hoverBtn}`}
        >
          <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className={`w-px h-5 mx-1 ${isDark ? 'bg-[#2A2E4A]' : 'bg-[var(--ml-divider)]'}`} aria-hidden="true" />

        <button
          type="button"
          onClick={onEndPresentation}
          title="จบการนำเสนอและกลับไปหน้า Home"
          className="h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] hover:bg-[var(--ml-danger)] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <Square className="w-3 h-3 fill-current" aria-hidden="true" />
          <span>จบการนำเสนอ</span>
        </button>
      </div>
    </div>
  );
}
