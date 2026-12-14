import { useEffect, useRef, type ReactNode } from 'react';
import { EyeOff, Lock, Check } from 'lucide-react';
import type {
  DeckId,
  LeaderboardAggregate,
  MultipleChoiceAggregate,
  OpenEndedAggregate,
  PinOnImageAggregate,
  QaAggregate,
  SeasonalThemeId,
  SelectAnswerAggregate,
  Slide,
  SlideAggregate,
  ThemeId,
  TypeAnswerAggregate,
  WordCloudAggregate,
} from '../../../shared/types.js';
import { formatCount } from '../../lib/format.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import { WordCloudView } from './WordCloudView.js';
import { McBarChart } from './McBarChart.js';
import { OpenEndedView } from './OpenEndedView.js';
import { QaView } from './QaView.js';
import { PinOnImageView } from './PinOnImageView.js';
import { SelectAnswerView } from './SelectAnswerView.js';
import { TypeAnswerView } from './TypeAnswerView.js';
import { LeaderboardView } from './LeaderboardView.js';
import { QuizCountdownBadge } from './QuizCountdownBadge.js';
import { SeasonalOverlay } from './SeasonalOverlay.js';

interface SlideStageProps {
  deckId?: DeckId;
  slide: Slide;
  aggregate?: SlideAggregate;
  theme: ThemeId;
  seasonalTheme?: SeasonalThemeId;
  mode: 'editor' | 'thumbnail' | 'present';
  showSample?: boolean;
  showNamesInFeed?: boolean;
  singleColorMc?: boolean;
  showPinHeatmap?: boolean;
  onQuestionChange?: (nextQuestion: string) => void;
  onAggregateUpdated?: (agg: SlideAggregate) => void;
  titleInputRef?: React.RefObject<HTMLTextAreaElement | null>;
  joinHintText?: string;
  /** Present mode overlays */
  joinBar?: ReactNode;
  rightRail?: ReactNode;
  hasRightRail?: boolean;
  className?: string;
}

function getTitleFontU(text: string): number {
  const len = text.length;
  if (len > 140) return 44;
  if (len > 80) return 52;
  return 64;
}

function getStageResponseCount(slide: Slide, aggregate?: SlideAggregate): number {
  if (!aggregate) return 0;
  switch (aggregate.type) {
    case 'wordcloud':
      return (aggregate as WordCloudAggregate).totalEntries;
    case 'multiple_choice':
      return (aggregate as MultipleChoiceAggregate).respondents;
    case 'open_ended':
      return (aggregate as OpenEndedAggregate).totalEntries;
    case 'qa':
      return (aggregate as QaAggregate).totalQuestions;
    case 'pin_on_image':
      return (aggregate as PinOnImageAggregate).totalPins;
    case 'select_answer':
      return (aggregate as SelectAnswerAggregate).respondents;
    case 'type_answer':
      return (aggregate as TypeAnswerAggregate).totalEntries;
    case 'leaderboard':
      return (aggregate as LeaderboardAggregate).totalParticipants;
  }
  return slide.type ? 0 : 0;
}

export function SlideStage({
  deckId,
  slide,
  aggregate,
  theme,
  seasonalTheme,
  mode,
  showSample = false,
  showNamesInFeed = true,
  singleColorMc = false,
  showPinHeatmap = false,
  onQuestionChange,
  onAggregateUpdated,
  titleInputRef,
  joinHintText,
  joinBar,
  rightRail,
  hasRightRail = false,
  className = '',
}: SlideStageProps) {
  const localTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = titleInputRef ?? localTextareaRef;

  const isThumb = mode === 'thumbnail';
  const isEditor = mode === 'editor';
  const isPresent = mode === 'present';
  const interactive = !isThumb;

  const titleSizeU = getTitleFontU(slide.question);
  const resultsHidden = isPresent && slide.state.resultsHidden;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el || !isEditor) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [slide.question, titleSizeU, isEditor, textareaRef]);

  const responseCount = getStageResponseCount(slide, aggregate);
  const wcRespondents =
    slide.type === 'wordcloud' && aggregate?.type === 'wordcloud'
      ? (aggregate as WordCloudAggregate).respondents
      : 0;

  const contentWidthU = hasRightRail ? 1350 : 1776;
  const contentHeightU = isPresent ? 660 : 720;
  const isQuiz = slide.type === 'select_answer' || slide.type === 'type_answer';

  const slideImageUrl =
    slide.type === 'multiple_choice' ||
    slide.type === 'select_answer' ||
    slide.type === 'type_answer'
      ? (slide.settings.imageUrl ?? null)
      : null;
  const slideImageLayout =
    slide.type === 'multiple_choice' ||
    slide.type === 'select_answer' ||
    slide.type === 'type_answer'
      ? (slide.settings.imageLayout ?? 'center')
      : 'center';
  const hasQuestionImage = Boolean(slideImageUrl);
  const isSideImage = hasQuestionImage && (slideImageLayout === 'left' || slideImageLayout === 'right');
  const isCenterImage = hasQuestionImage && slideImageLayout === 'center';

  const renderSlideWithImageLayout = (chartContent: ReactNode) => {
    if (!slideImageUrl) return chartContent;

    const imagePanel = (
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          borderRadius: 'calc(18 * var(--u))',
          backgroundColor: 'var(--stage-surface)',
          border: '1px solid var(--stage-border)',
          boxShadow: 'var(--stage-shadow-card)',
          padding: 'calc(12 * var(--u))',
          ...(isSideImage
            ? { width: '46%', height: '100%', flexShrink: 0 }
            : { height: '46%', maxWidth: '72%', marginInline: 'auto', flexShrink: 0 }),
        }}
      >
        <img
          src={slideImageUrl}
          alt={slide.question || 'ภาพประกอบคำถาม'}
          className="w-full h-full object-contain"
          style={{ borderRadius: 'calc(10 * var(--u))' }}
        />
      </div>
    );

    if (isSideImage) {
      return (
        <div
          className={`w-full h-full flex items-stretch ${
            slideImageLayout === 'right' ? 'flex-row-reverse' : 'flex-row'
          }`}
          style={{ gap: 'calc(40 * var(--u))' }}
        >
          {imagePanel}
          <div className="flex-1 min-w-0 h-full">{chartContent}</div>
        </div>
      );
    }

    return (
      <div
        className="w-full h-full flex flex-col items-stretch"
        style={{ gap: 'calc(20 * var(--u))' }}
      >
        {imagePanel}
        <div className="flex-1 min-h-0 w-full">{chartContent}</div>
      </div>
    );
  };

  return (
    <div
      data-theme={theme}
      className={`slide-stage relative overflow-hidden w-full h-full flex flex-col ${className}`}
    >
      <SeasonalOverlay theme={theme} seasonalTheme={seasonalTheme} compact={isThumb} />
      {joinBar && <div className="shrink-0 w-full relative z-10">{joinBar}</div>}

      <div
        className="flex-1 min-h-0 flex relative z-10"
        style={{
          paddingLeft: 'calc(72 * var(--u))',
          paddingRight: hasRightRail ? 'calc(48 * var(--u))' : 'calc(72 * var(--u))',
          paddingTop: joinBar ? 'calc(40 * var(--u))' : 'calc(56 * var(--u))',
          paddingBottom: isPresent ? 'calc(76 * var(--u))' : 'calc(56 * var(--u))',
          gap: hasRightRail ? 'calc(44 * var(--u))' : '0px',
        }}
      >
        {!joinBar && (
          <div
            className="absolute pointer-events-none"
            style={{
              top: 'calc(40 * var(--u))',
              right: 'calc(56 * var(--u))',
            }}
          >
            <BrandLogo size="calc(44 * var(--u))" stageThemed />
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col relative">
          {/* Question Title */}
          <div
            className="shrink-0"
            style={{
              maxWidth: joinBar ? '100%' : 'calc(1540 * var(--u))',
              marginBottom: 'calc(20 * var(--u))',
            }}
          >
            {isEditor && onQuestionChange ? (
              <textarea
                ref={textareaRef}
                value={slide.question}
                onChange={(e) => onQuestionChange(e.target.value)}
                rows={1}
                placeholder="พิมพ์คำถามของคุณ… · Type your question…"
                aria-label="คำถามของสไลด์"
                className="w-full resize-none bg-transparent border border-transparent hover:border-[var(--ml-primary-ring)] focus:border-2 focus:border-[var(--ml-primary)] focus:outline-none transition-colors"
                style={{
                  fontSize: `calc(${titleSizeU} * var(--u))`,
                  lineHeight: 1.35,
                  fontWeight: 500,
                  color: 'var(--stage-ink)',
                  borderRadius: 'calc(16 * var(--u))',
                  padding: 'calc(12 * var(--u)) calc(18 * var(--u))',
                  marginLeft: 'calc(-18 * var(--u))',
                  overflow: 'hidden',
                }}
              />
            ) : (
              <h1
                className="m-0 font-medium thai-clamp-3"
                style={{
                  fontSize: `calc(${titleSizeU} * var(--u))`,
                  lineHeight: 1.35,
                  color: 'var(--stage-ink)',
                }}
              >
                {slide.question || 'คำถามยังไม่ได้ตั้งชื่อ'}
              </h1>
            )}

            {/* Subtitles / Quiz countdown badge */}
            {!isThumb && (
              <div className="flex flex-wrap items-center" style={{ gap: 'calc(12 * var(--u))', marginTop: 'calc(8 * var(--u))' }}>
                {slide.type === 'multiple_choice' && slide.settings.allowMultipleSelection && (
                  <p
                    className="m-0"
                    style={{ fontSize: 'calc(24 * var(--u))', lineHeight: 1.45, color: 'var(--stage-ink-2)' }}
                  >
                    เลือกได้สูงสุด {slide.settings.maxSelections} ข้อ
                    {!showSample && responseCount > 0 ? ` · ${formatCount(responseCount)} คนตอบ` : ''}
                  </p>
                )}
                {isQuiz && (
                  <QuizCountdownBadge
                    timerSeconds={slide.settings.timerSeconds}
                    quizStartedAt={slide.state.quizStartedAt}
                    quizEndsAt={slide.state.quizEndsAt}
                    answerRevealed={slide.state.answerRevealed}
                    votingLocked={slide.state.votingLocked}
                  />
                )}
              </div>
            )}
          </div>

          {/* Chart / Content Area */}
          <div className="flex-1 min-h-0 relative">
            {resultsHidden ? (
              <div className="w-full h-full flex items-center justify-center">
                <div
                  className="flex flex-col items-center text-center"
                  style={{
                    backgroundColor: 'var(--stage-surface)',
                    border: '1px solid var(--stage-border)',
                    boxShadow: 'var(--stage-shadow-card)',
                    borderRadius: 'calc(24 * var(--u))',
                    padding: 'calc(44 * var(--u)) calc(64 * var(--u))',
                    gap: 'calc(14 * var(--u))',
                  }}
                >
                  <EyeOff
                    style={{
                      width: 'calc(56 * var(--u))',
                      height: 'calc(56 * var(--u))',
                      color: 'var(--stage-ink-2)',
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="font-semibold"
                    style={{ fontSize: 'calc(34 * var(--u))', lineHeight: 1.4 }}
                  >
                    ผลลัพธ์ถูกซ่อนไว้ · Results hidden
                  </div>
                  <div
                    className="tabular-nums"
                    style={{ fontSize: 'calc(26 * var(--u))', color: 'var(--stage-ink-2)' }}
                  >
                    {formatCount(responseCount)} คำตอบ
                  </div>
                </div>
              </div>
            ) : slide.type === 'wordcloud' ? (
              <WordCloudView
                deckId={deckId}
                slideId={slide.id}
                aggregate={aggregate?.type === 'wordcloud' ? aggregate : undefined}
                theme={theme}
                widthUnits={contentWidthU}
                heightUnits={contentHeightU}
                showSample={showSample}
                showNamesInFeed={showNamesInFeed}
                interactive={interactive}
                joinHintText={joinHintText}
              />
            ) : slide.type === 'multiple_choice' ? (
              renderSlideWithImageLayout(
                <McBarChart
                  options={slide.options}
                  aggregate={aggregate?.type === 'multiple_choice' ? aggregate : undefined}
                  theme={theme}
                  showPercentages={slide.settings.showPercentages}
                  showSample={showSample}
                  singleColor={singleColorMc}
                  interactive={interactive}
                  orientation={isSideImage ? 'horizontal' : 'vertical'}
                  compact={isCenterImage}
                />,
              )
            ) : slide.type === 'open_ended' ? (
              <OpenEndedView
                aggregate={aggregate?.type === 'open_ended' ? aggregate : undefined}
                layout={slide.settings.layout}
                showSample={showSample}
                showNames={showNamesInFeed}
                joinHintText={joinHintText}
              />
            ) : slide.type === 'qa' ? (
              <QaView
                deckId={deckId}
                slideId={slide.id}
                aggregate={aggregate?.type === 'qa' ? aggregate : undefined}
                showSample={showSample}
                showNames={showNamesInFeed}
                interactive={interactive}
                joinHintText={joinHintText}
                onAggregateUpdated={(agg) => onAggregateUpdated?.(agg)}
              />
            ) : slide.type === 'pin_on_image' ? (
              <PinOnImageView
                settings={slide.settings}
                aggregate={aggregate?.type === 'pin_on_image' ? aggregate : undefined}
                answerRevealed={Boolean(slide.state.answerRevealed)}
                showHeatmap={showPinHeatmap}
                showSample={showSample}
                showNames={showNamesInFeed}
                interactive={interactive}
              />
            ) : slide.type === 'select_answer' ? (
              renderSlideWithImageLayout(
                <SelectAnswerView
                  options={slide.options}
                  settings={slide.settings}
                  aggregate={aggregate?.type === 'select_answer' ? aggregate : undefined}
                  theme={theme}
                  answerRevealed={Boolean(slide.state.answerRevealed)}
                  showSample={showSample}
                  orientation={isSideImage ? 'horizontal' : 'vertical'}
                  compact={isCenterImage}
                />,
              )
            ) : slide.type === 'type_answer' ? (
              renderSlideWithImageLayout(
                <TypeAnswerView
                  deckId={deckId}
                  slideId={slide.id}
                  settings={slide.settings}
                  aggregate={aggregate?.type === 'type_answer' ? aggregate : undefined}
                  answerRevealed={Boolean(slide.state.answerRevealed)}
                  showSample={showSample}
                  interactive={interactive}
                  joinHintText={joinHintText}
                  onApproved={(agg) => onAggregateUpdated?.(agg)}
                />,
              )
            ) : (
              <LeaderboardView
                aggregate={aggregate?.type === 'leaderboard' ? aggregate : undefined}
                settings={slide.settings}
                mode="stage"
                isPresent={isPresent}
                showSample={showSample}
              />
            )}
          </div>

          {/* Bottom counters & status chips (Present mode) */}
          {isPresent && (
            <div
              className="absolute left-0 right-0 flex items-center justify-between pointer-events-none"
              style={{ bottom: 'calc(-46 * var(--u))' }}
            >
              <div
                className="inline-flex items-center font-semibold tabular-nums"
                style={{
                  fontSize: 'calc(24 * var(--u))',
                  lineHeight: 1.4,
                  color: 'var(--stage-ink-2)',
                  gap: 'calc(10 * var(--u))',
                }}
              >
                <Check
                  style={{ width: 'calc(24 * var(--u))', height: 'calc(24 * var(--u))' }}
                  aria-hidden="true"
                />
                <span>{formatCount(responseCount)} คำตอบ</span>
                {slide.type === 'wordcloud' &&
                  slide.settings.allowMultipleSubmissions &&
                  wcRespondents > 0 && <span>· {formatCount(wcRespondents)} คน</span>}
              </div>

              <div className="flex items-center" style={{ gap: 'calc(12 * var(--u))' }}>
                {slide.state.votingLocked && (
                  <span
                    className="inline-flex items-center rounded-full font-semibold"
                    style={{
                      backgroundColor: 'var(--ml-warning-soft)',
                      color: 'var(--ml-warning)',
                      fontSize: 'calc(22 * var(--u))',
                      padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
                      gap: 'calc(8 * var(--u))',
                    }}
                  >
                    <Lock
                      style={{ width: 'calc(20 * var(--u))', height: 'calc(20 * var(--u))' }}
                      aria-hidden="true"
                    />
                    ปิดรับคำตอบแล้ว
                  </span>
                )}
                {slide.state.resultsHidden && (
                  <span
                    className="inline-flex items-center rounded-full font-semibold"
                    style={{
                      backgroundColor: 'var(--stage-track)',
                      color: 'var(--stage-ink-2)',
                      fontSize: 'calc(22 * var(--u))',
                      padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
                      gap: 'calc(8 * var(--u))',
                    }}
                  >
                    <EyeOff
                      style={{ width: 'calc(20 * var(--u))', height: 'calc(20 * var(--u))' }}
                      aria-hidden="true"
                    />
                    ซ่อนผลอยู่
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {hasRightRail && rightRail && (
          <div
            className="shrink-0 flex flex-col min-h-0"
            style={{ width: 'calc(400 * var(--u))', gap: 'calc(20 * var(--u))' }}
          >
            {rightRail}
          </div>
        )}
      </div>
    </div>
  );
}
