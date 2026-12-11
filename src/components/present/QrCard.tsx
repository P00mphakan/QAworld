import { Maximize2 } from 'lucide-react';
import { formatRoomCode } from '../../../shared/roomCode.js';
import type { RoomCode } from '../../../shared/types.js';
import { QrSvg } from './QrSvg.js';

interface QrCardProps {
  joinUrl: string;
  roomCode: RoomCode;
  onExpand: () => void;
}

export function QrCard({ joinUrl, roomCode, onExpand }: QrCardProps) {
  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label="ขยาย QR Code เต็มหน้าจอ"
      className="group relative w-full text-center transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer border-0"
      style={{
        backgroundColor: 'var(--stage-surface)',
        color: 'var(--stage-ink)',
        borderRadius: 'calc(24 * var(--u))',
        boxShadow: 'var(--stage-shadow-card)',
        padding: 'calc(22 * var(--u))',
        border: '1px solid var(--stage-border)',
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inline-flex items-center justify-center rounded-full opacity-70 group-hover:opacity-100 transition-opacity"
        style={{
          top: 'calc(14 * var(--u))',
          right: 'calc(14 * var(--u))',
          width: 'calc(38 * var(--u))',
          height: 'calc(38 * var(--u))',
          backgroundColor: 'var(--stage-track)',
          color: 'var(--stage-ink-2)',
        }}
      >
        <Maximize2 style={{ width: 'calc(18 * var(--u))', height: 'calc(18 * var(--u))' }} />
      </span>

      <div
        className="mx-auto bg-white overflow-hidden"
        style={{
          width: 'calc(240 * var(--u))',
          height: 'calc(240 * var(--u))',
          borderRadius: 'calc(14 * var(--u))',
          padding: 'calc(10 * var(--u))',
          boxShadow: '0 0 0 1px rgba(16, 24, 52, 0.08)',
        }}
      >
        <QrSvg value={joinUrl} className="w-full h-full" />
      </div>

      <div
        className="font-semibold"
        style={{
          fontSize: 'calc(24 * var(--u))',
          lineHeight: 1.4,
          marginTop: 'calc(14 * var(--u))',
        }}
      >
        สแกนเพื่อร่วมตอบ
      </div>
      <div
        className="font-bold tabular-nums"
        style={{
          fontSize: 'calc(26 * var(--u))',
          lineHeight: 1.35,
          color: 'var(--stage-accent)',
          letterSpacing: '0.06em',
          fontFamily: 'var(--font-num)',
        }}
      >
        รหัส {formatRoomCode(roomCode)}
      </div>
    </button>
  );
}
