import { useState } from 'react';
import { ImageIcon, CheckCircle2 } from 'lucide-react';
import type {
  PinAggregateItem,
  PinOnImageAggregate,
  PinOnImageSettings,
} from '../../../shared/types.js';
import { formatCount } from '../../lib/format.js';

interface PinOnImageViewProps {
  settings: PinOnImageSettings;
  aggregate?: PinOnImageAggregate;
  answerRevealed?: boolean;
  showHeatmap?: boolean;
  showSample?: boolean;
  showNames?: boolean;
  interactive?: boolean;
}

const SAMPLE_PINS: PinAggregateItem[] = [
  { submissionId: 'p1', participantName: 'ภูมิ', x: 38, y: 44, submittedAt: 1 },
  { submissionId: 'p2', participantName: 'Mint', x: 43, y: 49, submittedAt: 2 },
  { submissionId: 'p3', participantName: 'Ploy', x: 64, y: 58, submittedAt: 3 },
];

export function PinOnImageView({
  settings,
  aggregate,
  answerRevealed = false,
  showHeatmap = false,
  showSample = false,
  showNames = true,
  interactive = true,
}: PinOnImageViewProps) {
  const [hoveredPinIdx, setHoveredPinIdx] = useState<number | null>(null);
  const realPins = aggregate?.pins ?? [];
  const useSample = showSample && realPins.length === 0;
  const pins = useSample ? SAMPLE_PINS : settings.showPinsImmediately || answerRevealed ? realPins : [];
  const tz = settings.targetZone;
  const showZone = Boolean(tz && (answerRevealed || useSample));

  if (!settings.imageUrl) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center text-center rounded-2xl border-2 border-dashed"
        style={{
          borderColor: 'var(--stage-border)',
          color: 'var(--stage-ink-2)',
          gap: 'calc(14 * var(--u))',
        }}
      >
        <ImageIcon
          style={{ width: 'calc(64 * var(--u))', height: 'calc(64 * var(--u))', opacity: 0.55 }}
          aria-hidden="true"
        />
        <div style={{ fontSize: 'calc(28 * var(--u))' }} className="font-medium">
          ยังไม่ได้เลือกรูปภาพ · อัปโหลดรูปภาพได้ในแถบตั้งค่าด้านขวา
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      <div
        className="relative max-w-full max-h-full overflow-hidden rounded-xl border"
        style={{
          borderColor: 'var(--stage-border)',
          backgroundColor: 'var(--stage-track)',
        }}
      >
        <img
          src={settings.imageUrl}
          alt="ภาพสำหรับปักหมุดคำตอบ"
          className="block max-w-full max-h-[calc(620*var(--u))] w-auto h-auto object-contain select-none"
          draggable={false}
        />

        {/* Heatmap overlay */}
        {showHeatmap && pins.length > 0 && (
          <div className="absolute inset-0 pointer-events-none">
            {pins.map((pin, idx) => (
              <div
                key={`heat-${pin.submissionId}-${idx}`}
                style={{
                  position: 'absolute',
                  left: `${pin.x}%`,
                  top: `${pin.y}%`,
                  width: '14%',
                  aspectRatio: '1 / 1',
                  transform: 'translate(-50%, -50%)',
                  background:
                    'radial-gradient(circle, rgba(229,86,106,0.42) 0%, rgba(229,86,106,0.14) 55%, rgba(229,86,106,0) 75%)',
                  borderRadius: '9999px',
                }}
              />
            ))}
          </div>
        )}

        {/* Target Zone overlay when revealed */}
        {showZone && tz && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <circle
              cx={tz.x}
              cy={tz.y}
              r={tz.radius}
              fill="rgba(23, 122, 76, 0.16)"
              stroke="#177A4C"
              strokeWidth="0.9"
              strokeDasharray="2 1.5"
            />
          </svg>
        )}

        {/* Pins */}
        {pins.map((pin, idx) => {
          const isInZone = answerRevealed && pin.inZone;
          const color = isInZone ? '#177A4C' : '#E5566A';
          return (
            <div
              key={`${pin.submissionId}-${idx}`}
              style={{
                position: 'absolute',
                left: `${pin.x}%`,
                top: `${pin.y}%`,
                transform: 'translate(-50%, -100%)',
                opacity: useSample ? 0.65 : 1,
              }}
              onMouseEnter={() => {
                if (interactive && !useSample) setHoveredPinIdx(idx);
              }}
              onMouseLeave={() => setHoveredPinIdx((curr) => (curr === idx ? null : curr))}
            >
              <svg
                viewBox="0 0 24 30"
                style={{
                  width: 'calc(32 * var(--u))',
                  height: 'calc(40 * var(--u))',
                  filter: 'drop-shadow(0 2px 4px rgba(16,24,52,0.35))',
                }}
                aria-hidden="true"
              >
                <path
                  d="M12 1C6.5 1 2 5.5 2 11c0 7.5 10 18 10 18s10-10.5 10-18c0-5.5-4.5-10-10-10z"
                  fill={color}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <circle cx="12" cy="11" r="3.5" fill="#FFFFFF" />
              </svg>

              {hoveredPinIdx === idx && showNames && (
                <div
                  className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap z-20"
                  style={{
                    backgroundColor: 'var(--ml-ink)',
                    color: '#FFFFFF',
                  }}
                >
                  {pin.participantName}
                </div>
              )}
            </div>
          );
        })}

        {/* In-zone summary badge */}
        {answerRevealed && tz && !useSample && aggregate && (
          <div
            className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full font-bold shadow-[var(--shadow-2)]"
            style={{
              backgroundColor: 'var(--ml-success)',
              color: '#FFFFFF',
              fontSize: 'calc(20 * var(--u))',
              padding: 'calc(6 * var(--u)) calc(16 * var(--u))',
            }}
          >
            <CheckCircle2 style={{ width: 'calc(20 * var(--u))', height: 'calc(20 * var(--u))' }} />
            <span>
              ถูกโซน {formatCount(aggregate.inZoneCount)} / {formatCount(aggregate.totalPins)} หมุด
            </span>
          </div>
        )}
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
