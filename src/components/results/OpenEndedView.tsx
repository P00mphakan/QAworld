import type { OpenEndedAggregate, OpenEndedItem } from '../../../shared/types.js';

const SAMPLE_ITEMS: OpenEndedItem[] = [
  {
    submissionId: 's1',
    participantName: 'ภูมิ',
    text: 'ประทับใจรุ่นพี่ที่ให้คำแนะนำเรื่องการเตรียมตัวสอบเข้าคณะทันตะมากๆ ครับ',
    submittedAt: 1,
  },
  {
    submissionId: 's2',
    participantName: 'Mint',
    text: 'Workshop ทำฟันจำลองสนุกและเห็นภาพการทำงานจริงชัดเจนเลย!',
    submittedAt: 2,
  },
  {
    submissionId: 's3',
    participantName: 'ต้นกล้า',
    text: 'บรรยากาศอบอุ่น อาจารย์และพี่ๆ เป็นกันเองมาก อยากมาเรียนที่นี่เลย',
    submittedAt: 3,
  },
  {
    submissionId: 's4',
    participantName: 'Ploy',
    text: 'ได้ลองจับเครื่องมือทันตกรรมของจริง ตื่นเต้นมากค่ะ',
    submittedAt: 4,
  },
];

interface OpenEndedViewProps {
  aggregate?: OpenEndedAggregate;
  layout: 'grid' | 'flow';
  showSample?: boolean;
  showNames?: boolean;
  joinHintText?: string;
}

export function OpenEndedView({
  aggregate,
  layout,
  showSample = false,
  showNames = true,
  joinHintText,
}: OpenEndedViewProps) {
  const realItems = aggregate?.items ?? [];
  const useSample = showSample && realItems.length === 0;
  const items = useSample ? SAMPLE_ITEMS : realItems;

  if (!useSample && items.length === 0) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center text-center"
        style={{ gap: 'calc(16 * var(--u))' }}
      >
        <p
          className="font-medium m-0"
          style={{ fontSize: 'calc(36 * var(--u))', color: 'var(--stage-ink-2)' }}
        >
          รอคำตอบแรก…
        </p>
        {joinHintText && (
          <p
            className="m-0"
            style={{ fontSize: 'calc(26 * var(--u))', color: 'var(--stage-ink-2)', opacity: 0.85 }}
          >
            {joinHintText}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-y-auto pr-1">
      <div
        className={
          layout === 'flow'
            ? 'flex flex-col'
            : 'grid grid-cols-2 lg:grid-cols-3 content-start'
        }
        style={{ gap: 'calc(18 * var(--u))' }}
        aria-hidden={useSample ? 'true' : undefined}
      >
        {items.slice(0, 30).map((item) => (
          <article
            key={item.submissionId}
            className="flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--stage-surface)',
              border: '1px solid var(--stage-border)',
              boxShadow: 'var(--stage-shadow-item)',
              borderRadius: 'calc(18 * var(--u))',
              padding: 'calc(20 * var(--u)) calc(24 * var(--u))',
              opacity: useSample ? 0.65 : 1,
              gap: 'calc(10 * var(--u))',
            }}
          >
            <p
              className="m-0 break-words"
              style={{
                fontSize: layout === 'flow' ? 'calc(28 * var(--u))' : 'calc(26 * var(--u))',
                lineHeight: 1.55,
                color: 'var(--stage-ink)',
                overflowWrap: 'anywhere',
              }}
            >
              {item.text}
            </p>
            {showNames && item.participantName && (
              <div
                className="font-semibold truncate"
                style={{
                  fontSize: 'calc(20 * var(--u))',
                  color: 'var(--stage-accent)',
                }}
              >
                — {item.participantName}
              </div>
            )}
          </article>
        ))}
      </div>

      {useSample && (
        <div
          className="absolute right-0 bottom-0 rounded-full font-semibold pointer-events-none"
          style={{
            backgroundColor: 'var(--stage-track)',
            color: 'var(--stage-ink-2)',
            fontSize: 'calc(20 * var(--u))',
            padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
          }}
        >
          ตัวอย่าง · Sample
        </div>
      )}
    </div>
  );
}
