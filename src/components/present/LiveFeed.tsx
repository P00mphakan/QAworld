import type { FeedItem, Slide, ThemeId } from '../../../shared/types.js';
import { getWordColor, getMcBarColor } from '../../wordcloud/palette.js';
import { wordKey } from '../../../shared/normalize.js';

interface LiveFeedProps {
  items: FeedItem[];
  activeSlide: Slide | null;
  theme: ThemeId;
  showNames: boolean;
}

function resolveItemAccent(item: FeedItem, activeSlide: Slide | null, theme: ThemeId): string {
  if (
    activeSlide &&
    (activeSlide.type === 'multiple_choice' || activeSlide.type === 'select_answer') &&
    activeSlide.id === item.slideId
  ) {
    const firstPart = item.answer.split(' · ')[0]?.trim();
    const idx = activeSlide.options.findIndex((o) => o.label === firstPart);
    if (idx >= 0) {
      return getMcBarColor(theme, idx, { customColor: activeSlide.options[idx]?.color });
    }
  }
  const firstWord = item.answer.split(',')[0]?.trim() ?? item.answer;
  return getWordColor(wordKey(firstWord) || firstWord, theme);
}

export function LiveFeed({ items, activeSlide, theme, showNames }: LiveFeedProps) {
  // Filter to active slide if available, max 7 visible items
  const visible = (activeSlide ? items.filter((i) => i.slideId === activeSlide.id) : items).slice(
    0,
    7,
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div
        className="flex items-center font-bold shrink-0"
        style={{
          fontSize: 'calc(22 * var(--u))',
          lineHeight: 1.4,
          color: 'var(--stage-ink-2)',
          gap: 'calc(10 * var(--u))',
          marginBottom: 'calc(12 * var(--u))',
        }}
      >
        <span
          className="rounded-full bg-[var(--ml-accent)] animate-ml-pulse-soft"
          style={{ width: 'calc(10 * var(--u))', height: 'calc(10 * var(--u))' }}
          aria-hidden="true"
        />
        <span>{showNames ? 'คำตอบล่าสุด · Live' : 'คำตอบล่าสุด'}</span>
      </div>

      {visible.length === 0 ? (
        <div
          className="flex-1 flex items-center justify-center text-center rounded-2xl border border-dashed"
          style={{
            borderColor: 'var(--stage-border)',
            color: 'var(--stage-ink-2)',
            fontSize: 'calc(22 * var(--u))',
            padding: 'calc(20 * var(--u))',
          }}
        >
          คำตอบและชื่อผู้ร่วมตอบจะแสดงที่นี่
        </div>
      ) : (
        <ul
          role="log"
          aria-live="off"
          aria-label="รายการคำตอบล่าสุด"
          className="feed-mask flex-1 min-h-0 overflow-hidden list-none m-0 p-0 flex flex-col"
          style={{ gap: 'calc(10 * var(--u))' }}
        >
          {visible.map((item) => {
            const accent = resolveItemAccent(item, activeSlide, theme);
            const displayName = showNames && item.name ? item.name : null;

            return (
              <li
                key={item.submissionId}
                className="animate-ml-feed-in shrink-0"
                style={{
                  backgroundColor: 'var(--stage-surface)',
                  border: '1px solid var(--stage-border)',
                  boxShadow: 'var(--stage-shadow-item)',
                  borderRadius: 'calc(16 * var(--u))',
                  padding: 'calc(14 * var(--u)) calc(18 * var(--u))',
                }}
              >
                {displayName ? (
                  <>
                    <div
                      className="thai-truncate font-bold"
                      style={{
                        fontSize: 'calc(24 * var(--u))',
                        color: accent,
                      }}
                    >
                      {displayName}
                      <span className="sr-only">: </span>
                    </div>
                    <div
                      className="thai-truncate"
                      style={{
                        fontSize: 'calc(25 * var(--u))',
                        color: 'var(--stage-ink)',
                      }}
                    >
                      {item.answer}
                    </div>
                  </>
                ) : (
                  <div
                    className="thai-truncate font-medium"
                    style={{
                      fontSize: 'calc(25 * var(--u))',
                      color: 'var(--stage-ink)',
                    }}
                  >
                    {item.answer}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
