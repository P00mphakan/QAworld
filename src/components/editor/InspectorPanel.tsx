import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Search,
  Trash2,
  Download,
  RotateCcw,
  Sparkles,
  Plus,
  X,
  GripVertical,
  Info,
  Check,
} from 'lucide-react';
import { LIMITS } from '../../../shared/constants.js';
import { graphemeLength } from '../../../shared/normalize.js';
import type {
  ChoiceOption,
  Deck,
  MultipleChoiceAggregate,
  Slide,
  SlideAggregate,
  SlideType,
  SubmissionId,
  SubmissionRecord,
  WordCloudAggregate,
} from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { formatCount, formatTimeShort } from '../../lib/format.js';
import { shortId } from '../../lib/id.js';
import { getMcBarColor } from '../../wordcloud/palette.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface InspectorPanelProps {
  deck: Deck;
  slide: Slide;
  aggregate?: SlideAggregate;
  onlineParticipants: number;
  singleColorMc: boolean;
  onToggleSingleColorMc: (next: boolean) => void;
  onUpdateSlide: (patch: {
    question?: string;
    description?: string;
    options?: ChoiceOption[];
    settings?: Record<string, unknown>;
  }) => void;
  onChangeSlideType: (nextType: SlideType) => void;
  onUpdateDeckSettings: (patch: Partial<Deck['settings']>) => void;
  onToggleLock: () => void;
  onToggleHideResults: () => void;
  onResetSlide: () => Promise<void>;
  onInjectDemo: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
  refreshToken: number;
}

export function InspectorPanel({
  deck,
  slide,
  aggregate,
  onlineParticipants,
  singleColorMc,
  onToggleSingleColorMc,
  onUpdateSlide,
  onChangeSlideType,
  onUpdateDeckSettings,
  onToggleLock,
  onToggleHideResults,
  onResetSlide,
  onInjectDemo,
  onNotify,
  refreshToken,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<'content' | 'responses'>('content');
  const [searchQuery, setSearchQuery] = useState('');
  const [responses, setResponses] = useState<SubmissionRecord[]>([]);
  const [responsesTotal, setResponsesTotal] = useState(0);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [typeChangeTarget, setTypeChangeTarget] = useState<SlideType | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const optionInputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const cancelResetBtnRef = useRef<HTMLButtonElement>(null);

  const responseCount =
    slide.type === 'wordcloud'
      ? ((aggregate as WordCloudAggregate | undefined)?.totalEntries ?? 0)
      : ((aggregate as MultipleChoiceAggregate | undefined)?.respondents ?? 0);

  const loadResponses = useCallback(async () => {
    setLoadingResponses(true);
    try {
      const res = await api.getResponses(deck.id, {
        slideId: slide.id,
        q: searchQuery.trim() || undefined,
        limit: 80,
      });
      setResponses(res.items);
      setResponsesTotal(res.total);
    } catch {
      // keep existing rows if poll fails momentarily
    } finally {
      setLoadingResponses(false);
    }
  }, [deck.id, slide.id, searchQuery]);

  useEffect(() => {
    if (activeTab === 'responses') {
      void loadResponses();
    }
  }, [activeTab, loadResponses, refreshToken, responseCount]);

  const optionLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    if (slide.type === 'multiple_choice') {
      for (const o of slide.options) {
        map.set(o.id, o.label);
      }
    }
    return map;
  }, [slide]);

  const handleDeleteSubmission = async (submissionId: SubmissionId) => {
    try {
      await api.deleteResponse(deck.id, submissionId);
      setResponses((prev) => prev.filter((r) => r.id !== submissionId));
      setResponsesTotal((n) => Math.max(0, n - 1));
      onNotify('ลบคำตอบแล้ว', 'success');
    } catch {
      onNotify('ลบคำตอบไม่สำเร็จ', 'danger');
    }
  };

  const handleTypeSelect = (nextType: SlideType) => {
    if (nextType === slide.type) return;
    if (responseCount > 0) {
      setTypeChangeTarget(nextType);
    } else {
      onChangeSlideType(nextType);
    }
  };

  const questionLen = graphemeLength(slide.question);

  const handleAddOption = (focusNew = true) => {
    if (slide.type !== 'multiple_choice' || slide.options.length >= LIMITS.mcOptionsMax) return;
    const nextIdx = slide.options.length;
    const nextOptions: ChoiceOption[] = [
      ...slide.options,
      { id: shortId(), label: `ตัวเลือก ${nextIdx + 1}` },
    ];
    onUpdateSlide({ options: nextOptions });
    if (focusNew) {
      window.setTimeout(() => {
        optionInputsRef.current[nextIdx]?.focus();
        optionInputsRef.current[nextIdx]?.select();
      }, 20);
    }
  };

  const handleRemoveOption = (idx: number, focusPrev = false) => {
    if (slide.type !== 'multiple_choice' || slide.options.length <= LIMITS.mcOptionsMin) return;
    const nextOptions = slide.options.filter((_, i) => i !== idx);
    onUpdateSlide({ options: nextOptions });
    if (focusPrev) {
      window.setTimeout(() => {
        optionInputsRef.current[Math.max(0, idx - 1)]?.focus();
      }, 20);
    }
  };

  const handleMoveOption = (idx: number, delta: -1 | 1) => {
    if (slide.type !== 'multiple_choice') return;
    const target = idx + delta;
    if (target < 0 || target >= slide.options.length) return;
    const next = [...slide.options];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved!);
    onUpdateSlide({ options: next });
  };

  const topWords =
    slide.type === 'wordcloud'
      ? ((aggregate as WordCloudAggregate | undefined)?.top.slice(0, 12) ?? [])
      : [];

  return (
    <aside
      aria-label="ตัวตรวจสอบ"
      className="w-full lg:w-[344px] shrink-0 bg-[var(--ml-canvas)] border-l border-[var(--ml-divider)] flex flex-col min-h-0"
    >
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="แท็บตั้งค่าสไลด์"
        className="h-12 shrink-0 border-b border-[var(--ml-divider)] grid grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'content'}
          onClick={() => setActiveTab('content')}
          className={`relative flex items-center justify-center gap-1.5 text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'content'
              ? 'text-[var(--ml-ink)]'
              : 'text-[var(--ml-muted)] hover:text-[var(--ml-ink)]'
          }`}
        >
          <span>เนื้อหา · Content</span>
          {activeTab === 'content' && (
            <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-[var(--ml-primary)] rounded-full" />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'responses'}
          onClick={() => setActiveTab('responses')}
          className={`relative flex items-center justify-center gap-1.5 text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'responses'
              ? 'text-[var(--ml-ink)]'
              : 'text-[var(--ml-muted)] hover:text-[var(--ml-ink)]'
          }`}
        >
          <span>คำตอบ</span>
          <span className="inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-xs font-semibold tabular-nums bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]">
            {formatCount(responseCount)}
          </span>
          {activeTab === 'responses' && (
            <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-[var(--ml-primary)] rounded-full" />
          )}
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {activeTab === 'content' ? (
          <>
            {/* Slide Type */}
            <div>
              <label
                htmlFor="inspector-slide-type"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                ประเภทสไลด์ · Slide type
              </label>
              <select
                id="inspector-slide-type"
                value={slide.type}
                onChange={(e) => handleTypeSelect(e.target.value as SlideType)}
                className="ml-field-input w-full text-sm font-medium cursor-pointer"
              >
                <option value="wordcloud">☁ Word Cloud (เมฆคำ)</option>
                <option value="multiple_choice">📊 Multiple Choice (หลายตัวเลือก)</option>
              </select>
            </div>

            {/* Question */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="inspector-question"
                  className="text-sm font-semibold text-[var(--ml-ink)]"
                >
                  คำถาม · Question
                </label>
                <span
                  className={`text-xs tabular-nums ${
                    questionLen > LIMITS.questionMax
                      ? 'text-[var(--ml-danger)] font-semibold'
                      : 'text-[var(--ml-muted)]'
                  }`}
                >
                  {questionLen}/{LIMITS.questionMax}
                </span>
              </div>
              <textarea
                id="inspector-question"
                rows={3}
                value={slide.question}
                onChange={(e) => onUpdateSlide({ question: e.target.value })}
                placeholder="พิมพ์คำถามของคุณ…"
                className="ml-field-input w-full text-sm resize-y"
              />
            </div>

            <hr className="border-0 border-t border-[var(--ml-divider)]" />

            {/* Type-specific settings */}
            {slide.type === 'wordcloud' ? (
              <div className="space-y-4">
                <div>
                  <span className="block text-sm font-semibold text-[var(--ml-ink)] mb-2">
                    จำนวนคำต่อการส่ง · Words per submission
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="จำนวนคำต่อการส่ง"
                    className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--ml-workspace)]"
                  >
                    {([1, 2, 3] as const).map((n) => {
                      const active = slide.settings.wordsPerSubmission === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onUpdateSlide({ settings: { wordsPerSubmission: n } })}
                          className={`h-8 rounded-lg text-sm font-semibold tabular-nums transition-all cursor-pointer ${
                            active
                              ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
                              : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                    ส่งได้หลายครั้ง · Multiple submissions
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="ml-switch"
                    checked={slide.settings.allowMultipleSubmissions}
                    onChange={(e) =>
                      onUpdateSlide({
                        settings: { allowMultipleSubmissions: e.target.checked },
                      })
                    }
                  />
                </label>

                <p className="m-0 flex items-center gap-1.5 text-xs text-[var(--ml-muted)] leading-[1.5]">
                  <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>แต่ละคำยาวได้ไม่เกิน {slide.settings.maxWordLength} ตัวอักษร</span>
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-[var(--ml-ink)]">
                      ตัวเลือก · Options ({slide.options.length}/{LIMITS.mcOptionsMax})
                    </span>
                  </div>

                  <div className="space-y-2">
                    {slide.options.map((opt, idx) => {
                      const dotColor = getMcBarColor(deck.settings.theme, idx, {
                        singleColor: singleColorMc,
                        customColor: opt.color,
                      });
                      return (
                        <div key={opt.id} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Alt+↑ / Alt+↓ เพื่อย้ายตำแหน่ง"
                            aria-label={`ย้ายตัวเลือก ${idx + 1}`}
                            onKeyDown={(e) => {
                              if (e.altKey && e.key === 'ArrowUp') {
                                e.preventDefault();
                                handleMoveOption(idx, -1);
                              } else if (e.altKey && e.key === 'ArrowDown') {
                                e.preventDefault();
                                handleMoveOption(idx, 1);
                              }
                            }}
                            className="p-1 text-[var(--ml-muted)] hover:text-[var(--ml-ink)] cursor-grab"
                          >
                            <GripVertical className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                            aria-hidden="true"
                          />

                          <input
                            ref={(el) => {
                              optionInputsRef.current[idx] = el;
                            }}
                            type="text"
                            value={opt.label}
                            placeholder={`ตัวเลือก ${idx + 1}`}
                            aria-label={`ตัวเลือก ${idx + 1}`}
                            onChange={(e) => {
                              const next = slide.options.map((o, i) =>
                                i === idx ? { ...o, label: e.target.value } : o,
                              );
                              onUpdateSlide({ options: next });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && idx === slide.options.length - 1) {
                                e.preventDefault();
                                handleAddOption(true);
                              } else if (
                                e.key === 'Backspace' &&
                                opt.label === '' &&
                                slide.options.length > LIMITS.mcOptionsMin
                              ) {
                                e.preventDefault();
                                handleRemoveOption(idx, true);
                              }
                            }}
                            className="ml-field-input flex-1 min-w-0 text-sm"
                          />

                          <button
                            type="button"
                            aria-pressed={Boolean(opt.isCorrect)}
                            title={opt.isCorrect ? 'เฉลย: คำตอบที่ถูก' : 'ตั้งเป็นเฉลย (Correct)'}
                            aria-label={`ตั้งตัวเลือก ${idx + 1} เป็นเฉลย`}
                            onClick={() => {
                              const next = slide.options.map((o, i) =>
                                i === idx ? { ...o, isCorrect: !o.isCorrect } : o,
                              );
                              onUpdateSlide({ options: next });
                            }}
                            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                              opt.isCorrect
                                ? 'bg-[var(--ml-success-soft)] border-[var(--ml-success)] text-[var(--ml-success)]'
                                : 'bg-white border-transparent text-[var(--ml-muted)] hover:bg-[var(--ml-surface-hover)] hover:text-[var(--ml-ink)]'
                            }`}
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={slide.options.length <= LIMITS.mcOptionsMin}
                            onClick={() => handleRemoveOption(idx, false)}
                            aria-label={`ลบตัวเลือก ${idx + 1}`}
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ml-muted)] hover:bg-[var(--ml-surface-hover)] hover:text-[var(--ml-danger)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={slide.options.length >= LIMITS.mcOptionsMax}
                    onClick={() => handleAddOption(true)}
                    className="mt-2.5 w-full h-9 rounded-full border border-[var(--ml-divider)] text-sm font-medium text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    เพิ่มตัวเลือก
                  </button>
                </div>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                    เลือกได้หลายข้อ · Multiple selection
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="ml-switch"
                    checked={slide.settings.allowMultipleSelection}
                    onChange={(e) =>
                      onUpdateSlide({
                        settings: {
                          allowMultipleSelection: e.target.checked,
                          maxSelections: e.target.checked
                            ? Math.max(2, slide.settings.maxSelections || 2)
                            : 1,
                        },
                      })
                    }
                  />
                </label>

                {slide.settings.allowMultipleSelection && (
                  <div className="flex items-center justify-between gap-3 pl-2">
                    <span className="text-sm text-[var(--ml-ink-2)]">เลือกได้สูงสุด</span>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={slide.settings.maxSelections <= 2}
                        onClick={() =>
                          onUpdateSlide({
                            settings: {
                              maxSelections: Math.max(2, slide.settings.maxSelections - 1),
                            },
                          })
                        }
                        className="w-7 h-7 rounded-full border border-[var(--ml-divider)] hover:bg-[var(--ml-surface-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-sm font-semibold tabular-nums w-6 text-center">
                        {slide.settings.maxSelections}
                      </span>
                      <button
                        type="button"
                        disabled={slide.settings.maxSelections >= slide.options.length}
                        onClick={() =>
                          onUpdateSlide({
                            settings: {
                              maxSelections: Math.min(
                                slide.options.length,
                                slide.settings.maxSelections + 1,
                              ),
                            },
                          })
                        }
                        className="w-7 h-7 rounded-full border border-[var(--ml-divider)] hover:bg-[var(--ml-surface-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                      <span className="text-sm text-[var(--ml-ink-2)]">ข้อ</span>
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                    เปลี่ยนคำตอบได้ · Allow change answer
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="ml-switch"
                    checked={slide.settings.allowChangeAnswer}
                    onChange={(e) =>
                      onUpdateSlide({ settings: { allowChangeAnswer: e.target.checked } })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                    แสดงเป็นเปอร์เซ็นต์ · Show %
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="ml-switch"
                    checked={slide.settings.showPercentages}
                    onChange={(e) =>
                      onUpdateSlide({ settings: { showPercentages: e.target.checked } })
                    }
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                    ใช้สีเดียว · Single colour bars
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="ml-switch"
                    checked={singleColorMc}
                    onChange={(e) => onToggleSingleColorMc(e.target.checked)}
                  />
                </label>
              </div>
            )}

            <hr className="border-0 border-t border-[var(--ml-divider)]" />

            {/* Display settings */}
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ml-muted)]">
                การแสดงผล · Display
              </div>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-sm text-[var(--ml-ink)] leading-[1.5]">
                  แสดงชื่อผู้ตอบในฟีด · Show names
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="ml-switch"
                  checked={deck.settings.showNamesInFeed}
                  onChange={(e) =>
                    onUpdateDeckSettings({ showNamesInFeed: e.target.checked })
                  }
                />
              </label>
            </div>
          </>
        ) : (
          /* Responses Tab */
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--ml-workspace)] p-3 space-y-2.5">
              <div className="text-xs font-semibold text-[var(--ml-ink-2)] tabular-nums">
                {formatCount(responseCount)} คำตอบ · {formatCount(onlineParticipants)} คนออนไลน์
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onToggleLock}
                  aria-pressed={slide.state.votingLocked}
                  className={`h-9 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    slide.state.votingLocked
                      ? 'bg-[var(--ml-warning-soft)] border-[var(--ml-warning)] text-[var(--ml-warning)]'
                      : 'bg-white border-[var(--ml-divider)] text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                  }`}
                >
                  {slide.state.votingLocked ? (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {slide.state.votingLocked ? 'เปิดรับคำตอบ' : 'ปิดรับคำตอบ'}
                </button>

                <button
                  type="button"
                  onClick={onToggleHideResults}
                  aria-pressed={slide.state.resultsHidden}
                  className={`h-9 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    slide.state.resultsHidden
                      ? 'bg-[var(--ml-primary-soft)] border-[var(--ml-primary)] text-[var(--ml-primary)]'
                      : 'bg-white border-[var(--ml-divider)] text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                  }`}
                >
                  {slide.state.resultsHidden ? (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {slide.state.resultsHidden ? 'แสดงผล' : 'ซ่อนผล'}
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--ml-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อหรือคำตอบ…"
                aria-label="ค้นหาชื่อหรือคำตอบ"
                className="ml-field-input w-full pl-9 text-sm"
              />
            </div>

            {/* Top words filter chips for WC */}
            {slide.type === 'wordcloud' && topWords.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-[var(--ml-muted)] mb-1.5">
                  คำยอดนิยม · Top words
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topWords.map((w) => {
                    const active = searchQuery === w.text;
                    return (
                      <button
                        key={w.key}
                        type="button"
                        onClick={() => setSearchQuery(active ? '' : w.text)}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--ml-primary)] text-white'
                            : 'bg-[var(--ml-workspace)] text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                        }`}
                      >
                        {w.text} <span className="opacity-75 tabular-nums">{w.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Responses list */}
            <div className="rounded-xl border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] max-h-[300px] overflow-y-auto">
              {loadingResponses && responses.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--ml-muted)]">
                  กำลังโหลดคำตอบ…
                </div>
              ) : responses.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--ml-muted)]">
                  ยังไม่มีคำตอบในสไลด์นี้
                </div>
              ) : (
                responses.map((rec) => {
                  const answerText =
                    rec.words?.map((w) => w.text).join(', ') ??
                    rec.choiceIds?.map((id) => optionLabelMap.get(id) ?? id).join(' · ') ??
                    '';
                  return (
                    <div
                      key={rec.id}
                      className={`px-3 py-2 flex items-start justify-between gap-2 text-xs ${
                        rec.replaced ? 'opacity-50' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[var(--ml-muted)] tabular-nums shrink-0">
                            {formatTimeShort(rec.submittedAt)}
                          </span>
                          <span className="font-semibold text-[var(--ml-ink)] truncate">
                            {rec.participantName}
                          </span>
                        </div>
                        <div className="text-[var(--ml-ink-2)] mt-0.5 break-words leading-[1.5]">
                          {answerText}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSubmission(rec.id)}
                        aria-label={`ลบคำตอบของ ${rec.participantName}`}
                        className="p-1.5 rounded-lg text-[var(--ml-muted)] hover:bg-[var(--ml-danger-soft)] hover:text-[var(--ml-danger)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {responsesTotal > responses.length && (
              <div className="text-xs text-center text-[var(--ml-muted)]">
                แสดง {responses.length} จาก {formatCount(responsesTotal)} รายการล่าสุด
              </div>
            )}

            {/* Actions: +20 Demo, Export CSV, Reset */}
            <div className="pt-2 border-t border-[var(--ml-divider)] space-y-2">
              <button
                type="button"
                disabled={demoLoading}
                onClick={async () => {
                  setDemoLoading(true);
                  try {
                    await onInjectDemo();
                  } finally {
                    setDemoLoading(false);
                  }
                }}
                className="w-full h-9 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] hover:bg-[var(--ml-primary-ring)]/60 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {demoLoading ? 'กำลังสร้างตัวอย่าง…' : '+20 Demo (จำลองคำตอบ)'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={api.exportCsvUrl(deck.id, 'responses', slide.id)}
                  download
                  className="h-9 rounded-full border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] inline-flex items-center justify-center gap-1.5 no-underline"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  ส่งออก CSV
                </a>

                <button
                  type="button"
                  onClick={() => setResetDialogOpen(true)}
                  className="h-9 rounded-full border border-[var(--ml-danger)]/40 text-xs font-semibold text-[var(--ml-danger)] hover:bg-[var(--ml-danger-soft)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  ล้างผลลัพธ์…
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirm reset dialog (closedBy="closerequest" so backdrop doesn't dismiss destructive prompt) */}
      <NativeDialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        title="ล้างผลลัพธ์ของสไลด์นี้?"
        closedBy="closerequest"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <p className="mt-3 text-sm text-[var(--ml-ink-2)] leading-[1.6]">
          คำตอบทั้งหมด ({formatCount(responseCount)} รายการ) ในสไลด์นี้จะถูกลบถาวรและไม่สามารถกู้คืนได้
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelResetBtnRef}
            type="button"
            autoFocus
            onClick={() => setResetDialogOpen(false)}
            className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={resetLoading}
            onClick={async () => {
              setResetLoading(true);
              try {
                await onResetSlide();
                setResetDialogOpen(false);
                setResponses([]);
                setResponsesTotal(0);
              } finally {
                setResetLoading(false);
              }
            }}
            className="h-10 px-5 rounded-full bg-[var(--ml-danger)] text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {resetLoading ? 'กำลังล้าง…' : 'ล้างผลลัพธ์'}
          </button>
        </div>
      </NativeDialog>

      {/* Confirm slide type switch when responses exist */}
      <NativeDialog
        open={typeChangeTarget !== null}
        onClose={() => setTypeChangeTarget(null)}
        title="เปลี่ยนประเภทสไลด์?"
        closedBy="closerequest"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <p className="mt-3 text-sm text-[var(--ml-ink-2)] leading-[1.6]">
          สไลด์นี้มีคำตอบอยู่ {formatCount(responseCount)} รายการ การเปลี่ยนประเภทสไลด์จะล้างคำตอบเดิมของสไลด์นี้
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setTypeChangeTarget(null)}
            className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeChangeTarget) {
                onChangeSlideType(typeChangeTarget);
              }
              setTypeChangeTarget(null);
            }}
            className="h-10 px-5 rounded-full bg-[var(--ml-primary)] text-white text-sm font-semibold hover:bg-[var(--ml-primary-hover)] cursor-pointer"
          >
            เปลี่ยนประเภท
          </button>
        </div>
      </NativeDialog>
    </aside>
  );
}
