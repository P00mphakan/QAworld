import { useEffect, useState } from 'react';
import { clearMeasureCache } from '../wordcloud/measure.js';

/**
 * Waits for Plus Jakarta Sans + Sarabun fonts to be ready before measuring Word Cloud words,
 * and increments a revision counter whenever additional font subsets finish loading.
 */
export function useFontsReady(): number {
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let active = true;

    async function waitFonts() {
      if (typeof document === 'undefined' || !('fonts' in document)) {
        return;
      }
      try {
        await Promise.allSettled([
          document.fonts.ready,
          document.fonts.load('600 64px "Sarabun"', 'กิ่ปั้ญูรู้สึก'),
          document.fonts.load('700 64px "Plus Jakarta Sans"', 'AgMentiLive'),
        ]);
      } catch {
        // fallback cleanly
      }
      if (active) {
        clearMeasureCache();
        setRev((r) => r + 1);
      }
    }

    void waitFonts();

    const onLoadingDone = () => {
      if (active) {
        clearMeasureCache();
        setRev((r) => r + 1);
      }
    };

    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.addEventListener('loadingdone', onLoadingDone);
      return () => {
        active = false;
        document.fonts.removeEventListener('loadingdone', onLoadingDone);
      };
    }

    return () => {
      active = false;
    };
  }, []);

  return rev;
}
