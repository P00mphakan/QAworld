import type { SeasonalThemeId } from './types.js';

export interface SeasonalEventMeta {
  id: Exclude<SeasonalThemeId, 'none'>;
  labelTh: string;
  labelEn: string;
  descriptionTh: string;
  windowLabelTh: string;
  /** Month (1-12) and day (1-31) inclusive in Asia/Bangkok (UTC+7). */
  startMonth: number;
  startDay: number;
  endMonth: number;
  endDay: number;
}

/**
 * Seasonal event schedule (Asia/Bangkok UTC+7).
 * Events automatically appear during their date window and disappear afterward.
 */
export const SEASONAL_EVENTS: readonly SeasonalEventMeta[] = [
  {
    id: 'christmas',
    labelTh: 'Christmas',
    labelEn: 'Christmas',
    descriptionTh: 'หิมะตกแบบ Loop • ถุงเท้าแดง • กล่องของขวัญ',
    windowLabelTh: '14–27 ธ.ค.',
    startMonth: 12,
    startDay: 14,
    endMonth: 12,
    endDay: 27,
  },
  {
    id: 'new_year',
    labelTh: 'New Year',
    labelEn: 'New Year',
    descriptionTh: 'ประกายทอง • พลุเบาๆ • ป้าย Happy New Year',
    windowLabelTh: '28 ธ.ค.–5 ม.ค.',
    startMonth: 12,
    startDay: 28,
    endMonth: 1,
    endDay: 5,
  },
] as const;

function getBangkokMonthDay(now: Date = new Date()): { month: number; day: number; year: number } {
  // Shift by UTC+7 so Thailand festival dates match consistently on both browser & Vercel UTC servers
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return {
    month: bkk.getUTCMonth() + 1,
    day: bkk.getUTCDate(),
    year: bkk.getUTCFullYear(),
  };
}

function isWithinMonthDayRange(
  month: number,
  day: number,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number,
): boolean {
  const cur = month * 100 + day;
  const start = startMonth * 100 + startDay;
  const end = endMonth * 100 + endDay;
  if (start <= end) {
    return cur >= start && cur <= end;
  }
  // Wraps across year boundary (e.g., Dec 28 – Jan 5)
  return cur >= start || cur <= end;
}

export function isSeasonalEventActive(
  id: SeasonalThemeId | undefined,
  now: Date = new Date(),
): boolean {
  if (!id || id === 'none') return false;
  const meta = SEASONAL_EVENTS.find((ev) => ev.id === id);
  if (!meta) return false;
  const { month, day } = getBangkokMonthDay(now);
  return isWithinMonthDayRange(month, day, meta.startMonth, meta.startDay, meta.endMonth, meta.endDay);
}

export function getActiveSeasonalEvents(now: Date = new Date()): SeasonalEventMeta[] {
  const { month, day } = getBangkokMonthDay(now);
  return SEASONAL_EVENTS.filter((ev) =>
    isWithinMonthDayRange(month, day, ev.startMonth, ev.startDay, ev.endMonth, ev.endDay),
  );
}

export function resolveActiveSeasonalTheme(
  theme: SeasonalThemeId | undefined,
  now: Date = new Date(),
): SeasonalThemeId {
  if (!theme || theme === 'none') return 'none';
  return isSeasonalEventActive(theme, now) ? theme : 'none';
}

export function getNewYearDisplayYear(now: Date = new Date()): number {
  const { month, year } = getBangkokMonthDay(now);
  return month === 12 ? year + 1 : year;
}
