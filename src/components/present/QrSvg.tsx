import { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrSvgProps {
  value: string;
  className?: string;
  label?: string;
}

/**
 * Pure React SVG QR code rendered directly from QRCode.create() BitMatrix
 * (no dangerouslySetInnerHTML). Always dark #101834 on pure #FFFFFF quiet zone.
 */
export function QrSvg({ value, className = '', label }: QrSvgProps) {
  const { size, pathD } = useMemo(() => {
    try {
      const qr = QRCode.create(value || 'https://mentilive', {
        errorCorrectionLevel: 'M',
      });
      const n = qr.modules.size;
      const parts: string[] = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (qr.modules.get(r, c)) {
            parts.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { size: n, pathD: parts.join('') };
    } catch {
      return { size: 21, pathD: '' };
    }
  }, [value]);

  const margin = 2;
  const total = size + margin * 2;

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={label ?? `QR Code สำหรับ ${value}`}
      shapeRendering="crispEdges"
      className={`block bg-white ${className}`}
    >
      <rect x="0" y="0" width={total} height={total} fill="#FFFFFF" />
      <g transform={`translate(${margin}, ${margin})`}>
        <path d={pathD} fill="#101834" />
      </g>
    </svg>
  );
}
