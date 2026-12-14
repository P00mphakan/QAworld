import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Database,
  Eye,
  FolderKanban,
  Globe2,
  Laptop,
  MapPin,
  MessageSquareText,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trophy,
  UserCheck,
  Users,
} from 'lucide-react';
import { formatRoomCode } from '../../shared/roomCode.js';
import { SLIDE_TYPE_LABELS } from '../../shared/templates.js';
import type { SlideType } from '../../shared/types.js';
import {
  api,
  ApiError,
  type AnalyticsEventKind,
  type DeviceKind,
  type OwnerAnalyticsResponse,
} from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { formatCount } from '../lib/format.js';

const OWNER_EMAIL = 'poomphakan@gmail.com';

const ALL_SLIDE_TYPES: SlideType[] = [
  'wordcloud',
  'multiple_choice',
  'open_ended',
  'qa',
  'pin_on_image',
  'select_answer',
  'type_answer',
  'leaderboard',
];

const EVENT_BADGE: Record<AnalyticsEventKind, { label: string; cls: string }> = {
  visit: { label: 'Visit', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  join: { label: 'Join', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
  submit: { label: 'Submit', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  signup: { label: 'Signup', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
};

function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatShortTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function DeviceIcon({ device }: { device: DeviceKind }) {
  if (device === 'mobile') return <Smartphone className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />;
  if (device === 'tablet') return <Tablet className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />;
  return <Laptop className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />;
}

export default function OwnerAdminPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const isOwner = Boolean(user && user.email.trim().toLowerCase() === OWNER_EMAIL);

  const [data, setData] = useState<OwnerAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!isOwner) {
      navigate('/', { replace: true });
    }
  }, [isOwner, navigate]);

  const fetchAnalytics = useCallback(
    async (silent = false) => {
      if (!isOwner) return;
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await api.getOwnerAnalytics();
        setData(res);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          navigate('/', { replace: true });
          return;
        }
        setError(err instanceof ApiError ? err.message : 'ไม่สามารถโหลดข้อมูลวิเคราะห์ได้');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isOwner, navigate],
  );

  useEffect(() => {
    void fetchAnalytics(false);
  }, [fetchAnalytics]);

  useEffect(() => {
    if (!isOwner || !autoRefresh) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchAnalytics(true);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [isOwner, autoRefresh, fetchAnalytics]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = userSearch.trim().toLowerCase();
    if (!q) return data.recentUsers;
    return data.recentUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q),
    );
  }, [data, userSearch]);

  const slideTypeRows = useMemo(() => {
    const countMap = new Map<SlideType, number>();
    for (const item of data?.slideTypes ?? []) {
      countMap.set(item.type, item.count);
    }
    const rows = ALL_SLIDE_TYPES.map((type) => ({
      type,
      label: SLIDE_TYPE_LABELS[type] ?? type,
      count: countMap.get(type) ?? 0,
    }));
    rows.sort((a, b) => b.count - a.count);
    const maxCount = Math.max(1, ...rows.map((r) => r.count));
    return { rows, maxCount };
  }, [data]);

  const deviceStats = useMemo(() => {
    const d = data?.devices ?? { mobile: 0, tablet: 0, desktop: 0 };
    const total = Math.max(1, d.mobile + d.tablet + d.desktop);
    return {
      ...d,
      total: d.mobile + d.tablet + d.desktop,
      mobilePct: Math.round((d.mobile / total) * 100),
      tabletPct: Math.round((d.tablet / total) * 100),
      desktopPct: Math.round((d.desktop / total) * 100),
    };
  }, [data]);

  if (!isOwner) {
    return null;
  }

  const daily = data?.daily ?? [];
  const chartMax = Math.max(
    1,
    ...daily.map((d) => Math.max(d.visits, d.joins, d.submissions, d.signups)),
  );
  const hoveredDay = hoveredDayIdx !== null ? daily[hoveredDayIdx] ?? null : null;

  return (
    <div className="min-h-dvh bg-[#0F172A] text-slate-100 flex flex-col">
      {/* Executive Dark-Slate Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-bold tracking-wider">
              <ShieldCheck className="w-4 h-4 text-indigo-400" aria-hidden="true" />
              <span>OWNER CONSOLE · PRIVATE</span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-slate-300 text-xs font-medium">
              {OWNER_EMAIL}
            </span>
            {data && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>อัปเดต {formatShortTime(data.generatedAt)}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={autoRefresh}
              onClick={() => setAutoRefresh((v) => !v)}
              className={`h-8 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                autoRefresh
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Auto 30s: {autoRefresh ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              disabled={refreshing || loading}
              onClick={() => void fetchAnalytics(true)}
              className="h-8 px-3 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>รีเฟรช</span>
            </button>

            <Link
              to="/"
              className="h-8 px-3.5 rounded-full bg-white text-slate-900 hover:bg-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 no-underline transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับสู่แอปหลัก</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-3 text-sm text-rose-200 flex items-center justify-between gap-3"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchAnalytics(false)}
              className="px-3 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold cursor-pointer"
            >
              ลองใหม่
            </button>
          </div>
        )}

        {loading && !data ? (
          <div className="py-24 text-center text-sm text-slate-400">
            กำลังโหลดข้อมูลวิเคราะห์ระบบ…
          </div>
        ) : data ? (
          <>
            {/* 1. KPI Overview Grid (6 cards) */}
            <section aria-label="ภาพรวมระบบ" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              {/* Users */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>สมาชิกทั้งหมด</span>
                  <Users className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  {formatCount(data.overview.totalUsers)}
                </div>
                <div className="text-[11px] text-slate-400 space-y-0.5 tabular-nums">
                  <div>
                    วันนี้ +{formatCount(data.overview.newUsersToday)} · 7 วัน +{formatCount(data.overview.newUsers7d)}
                  </div>
                  <div className="text-emerald-400 inline-flex items-center gap-1">
                    <UserCheck className="w-3 h-3" aria-hidden="true" />
                    <span>ยืนยันอีเมลแล้ว {formatCount(data.overview.verifiedUsers)}</span>
                  </div>
                </div>
              </div>

              {/* Decks */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>โปรเจกต์ทั้งหมด</span>
                  <FolderKanban className="w-4 h-4 text-amber-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  {formatCount(data.overview.totalDecks)}
                </div>
                <div className="text-[11px] text-slate-400 space-y-0.5 tabular-nums">
                  <div className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                    <Radio className="w-3 h-3" aria-hidden="true" />
                    <span>LIVE ตอนนี้ {formatCount(data.overview.liveDecksCount)} ห้อง</span>
                  </div>
                  <div>สไลด์รวม {formatCount(data.overview.totalSlides)} สไลด์</div>
                </div>
              </div>

              {/* Responses */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>คำตอบสะสมทั้งหมด</span>
                  <MessageSquareText className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  {formatCount(data.overview.totalResponses)}
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  Tracked submits: {formatCount(data.overview.totalSubmissionsTracked)}
                </div>
              </div>

              {/* Visits & Joins */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>ยอดเข้าชม &amp; เข้าร่วม</span>
                  <Eye className="w-4 h-4 text-sky-400" aria-hidden="true" />
                </div>
                <div className="text-2xl font-bold text-white tabular-nums">
                  {formatCount(data.overview.totalVisits)}
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  Room Joins: <strong className="text-indigo-300">{formatCount(data.overview.totalRoomJoins)}</strong>
                </div>
              </div>

              {/* Devices */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>สัดส่วนอุปกรณ์</span>
                  <Smartphone className="w-4 h-4 text-violet-400" aria-hidden="true" />
                </div>
                <div className="space-y-1 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 inline-flex items-center gap-1.5">
                      <Smartphone className="w-3 h-3 text-sky-400" aria-hidden="true" /> Mobile
                    </span>
                    <span className="font-semibold text-white">{deviceStats.mobilePct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 inline-flex items-center gap-1.5">
                      <Tablet className="w-3 h-3 text-violet-400" aria-hidden="true" /> Tablet
                    </span>
                    <span className="font-semibold text-white">{deviceStats.tabletPct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300 inline-flex items-center gap-1.5">
                      <Laptop className="w-3 h-3 text-emerald-400" aria-hidden="true" /> Desktop
                    </span>
                    <span className="font-semibold text-white">{deviceStats.desktopPct}%</span>
                  </div>
                </div>
              </div>

              {/* System Health */}
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                  <span>สถานะระบบ</span>
                  <Database className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-white uppercase">
                    {data.system.storageMode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      data.system.persistent
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {data.system.persistent ? 'Persistent' : 'Ephemeral'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  Uptime: {formatUptime(data.system.uptimeS)}
                </div>
              </div>
            </section>

            {/* 2. 14-Day Activity Chart */}
            <section
              aria-labelledby="chart-14d-heading"
              className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="chart-14d-heading" className="m-0 text-base font-bold text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                    <span>กราฟแนวโน้มย้อนหลัง 14 วัน (14-Day Activity)</span>
                  </h2>
                  <p className="m-0 text-xs text-slate-400 mt-0.5">
                    Visits, Room Joins, Submissions และ Signups รายวัน
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" /> Visits
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-indigo-400" /> Room Joins
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" /> Submissions
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Signups
                  </span>
                </div>
              </div>

              {hoveredDay && (
                <div className="rounded-xl bg-slate-800/80 border border-slate-700 px-3.5 py-2 text-xs flex flex-wrap items-center gap-4 tabular-nums">
                  <strong className="text-white">{hoveredDay.date}</strong>
                  <span className="text-sky-300">Visits: {formatCount(hoveredDay.visits)}</span>
                  <span className="text-indigo-300">Joins: {formatCount(hoveredDay.joins)}</span>
                  <span className="text-emerald-300">Submits: {formatCount(hoveredDay.submissions)}</span>
                  <span className="text-amber-300">Signups: {formatCount(hoveredDay.signups)}</span>
                </div>
              )}

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 840 230"
                  role="img"
                  aria-label="กราฟแนวโน้มการใช้งานย้อนหลัง 14 วัน"
                  className="w-full min-w-[600px] h-[220px]"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 185 - ratio * 155;
                    const val = Math.round(chartMax * ratio);
                    return (
                      <g key={ratio}>
                        <line
                          x1={42}
                          x2={826}
                          y1={y}
                          y2={y}
                          stroke="#1E293B"
                          strokeWidth={1}
                        />
                        <text
                          x={36}
                          y={y + 4}
                          textAnchor="end"
                          fill="#64748B"
                          fontSize="10"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {daily.map((d, idx) => {
                    const slotW = (826 - 48) / Math.max(1, daily.length);
                    const gx = 48 + idx * slotW;
                    const barW = Math.max(4, Math.min(10, (slotW - 12) / 4));
                    const series = [
                      { val: d.visits, color: '#38BDF8' },
                      { val: d.joins, color: '#818CF8' },
                      { val: d.submissions, color: '#34D399' },
                      { val: d.signups, color: '#FBBF24' },
                    ];
                    const groupTotalW = barW * 4 + 6;
                    const startX = gx + (slotW - groupTotalW) / 2;

                    return (
                      <g
                        key={d.date}
                        onMouseEnter={() => setHoveredDayIdx(idx)}
                        onMouseLeave={() => setHoveredDayIdx(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={gx}
                          y={20}
                          width={slotW}
                          height={190}
                          fill={hoveredDayIdx === idx ? 'rgba(148,163,184,0.08)' : 'transparent'}
                          rx={6}
                        />
                        {series.map((s, sIdx) => {
                          const h = Math.max(s.val > 0 ? 3 : 0, (s.val / chartMax) * 155);
                          const x = startX + sIdx * (barW + 2);
                          const y = 185 - h;
                          return (
                            <rect
                              key={sIdx}
                              x={x}
                              y={y}
                              width={barW}
                              height={h}
                              rx={2}
                              fill={s.color}
                            />
                          );
                        })}
                        <text
                          x={gx + slotW / 2}
                          y={205}
                          textAnchor="middle"
                          fill={hoveredDayIdx === idx ? '#F8FAFC' : '#94A3B8'}
                          fontSize="10"
                        >
                          {formatShortDate(d.date)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* 3. Geo Distribution + 4. Slide Type Usage */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Top Countries */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                  <Globe2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <span>Top Countries (ประเทศผู้ใช้งาน)</span>
                </h2>
                {data.geo.byCountry.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-4">ยังไม่มีข้อมูลพื้นที่</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.geo.byCountry.slice(0, 8).map((c) => (
                      <div key={c.country} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-200">{c.country}</span>
                          <span className="text-slate-400 tabular-nums">
                            {formatCount(c.count)} ({c.pct}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sky-400"
                            style={{ width: `${Math.max(4, Math.min(100, c.pct))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Top Cities / Provinces */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>Top Cities / Provinces (จังหวัด / เมือง)</span>
                </h2>
                {data.geo.byCity.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-4">ยังไม่มีข้อมูลเมือง/จังหวัด</p>
                ) : (
                  <div className="space-y-2.5">
                    {data.geo.byCity.slice(0, 8).map((c) => {
                      const label = [c.city, c.region, c.country].filter(Boolean).join(', ');
                      return (
                        <div key={`${c.country}-${c.region}-${c.city}`} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-200 truncate">{label}</span>
                            <span className="text-slate-400 tabular-nums shrink-0">
                              {formatCount(c.count)} ({c.pct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-400"
                              style={{ width: `${Math.max(4, Math.min(100, c.pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Slide Type Usage */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                  <span>ความนิยมของประเภทสไลด์ (8 Types)</span>
                </h2>
                <div className="space-y-2.5">
                  {slideTypeRows.rows.map((row) => {
                    const pct = Math.round((row.count / slideTypeRows.maxCount) * 100);
                    return (
                      <div key={row.type} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-200">{row.label}</span>
                          <span className="text-slate-400 tabular-nums">{formatCount(row.count)}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-indigo-400"
                            style={{ width: `${row.count > 0 ? Math.max(4, pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* 5. Live Rooms & Top 10 Projects */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Live Rooms */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                    <Radio className="w-4 h-4 text-rose-400" aria-hidden="true" />
                    <span>ห้องที่กำลังนำเสนอสด (Live Rooms · {data.liveRooms.length})</span>
                  </h2>
                </div>
                {data.liveRooms.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-6 text-center">
                    ยังไม่มีห้องที่กำลังนำเสนอสดในขณะนี้
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
                    {data.liveRooms.map((room) => (
                      <div key={room.deckId} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{room.title}</div>
                          <div className="text-xs text-slate-400 truncate">
                            โดย {room.ownerName} · รหัส {formatRoomCode(room.roomCode)} · {room.slideCount} สไลด์
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-xs font-bold text-emerald-300">
                            {formatCount(room.responseCount)} คำตอบ
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTime(room.updatedAt)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Top 10 Projects */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  <span>Top 10 โปรเจกต์ที่มีคำตอบสูงสุด</span>
                </h2>
                {data.topProjects.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-6 text-center">ยังไม่มีโปรเจกต์ในระบบ</p>
                ) : (
                  <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto">
                    {data.topProjects.slice(0, 10).map((p, i) => (
                      <div key={p.deckId} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-slate-800 text-slate-300 text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
                            {i + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white truncate">{p.title}</span>
                              {p.isLive && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold shrink-0">
                                  LIVE
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {p.ownerName} · รหัส {formatRoomCode(p.roomCode)} · {p.slideCount} สไลด์
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-xs font-bold text-indigo-300">
                            {formatCount(p.responseCount)} คำตอบ
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* 6. Registered Users & Recent Geo Activity Stream */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Registered Users */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                    <span>ผู้สมัครใช้งานล่าสุด ({filteredUsers.length})</span>
                  </h2>
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="ค้นหาชื่อ / อีเมล…"
                      aria-label="ค้นหาผู้ใช้งาน"
                      className="h-8 pl-8 pr-3 rounded-full bg-slate-800 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400 w-48"
                    />
                  </div>
                </div>

                {filteredUsers.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-6 text-center">ไม่พบผู้ใช้งานที่ตรงเงื่อนไข</p>
                ) : (
                  <div className="overflow-x-auto max-h-80 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-semibold">ผู้ใช้</th>
                          <th className="py-2 pr-3 font-semibold">สถานะ</th>
                          <th className="py-2 pr-3 font-semibold text-right">โปรเจกต์</th>
                          <th className="py-2 font-semibold text-right">สมัครเมื่อ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-800/40">
                            <td className="py-2.5 pr-3">
                              <div className="font-semibold text-white truncate max-w-[200px]">
                                {u.displayName}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                                {u.email} · @{u.username}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {u.emailVerified ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                  Verified
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 text-[10px] font-semibold">
                                  Unverified
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-right tabular-nums text-slate-200 font-semibold">
                              {formatCount(u.deckCount)}
                            </td>
                            <td className="py-2.5 text-right tabular-nums text-slate-400 whitespace-nowrap">
                              {formatDateTime(u.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Recent Geo Activity Stream */}
              <section className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 text-sm font-bold text-white flex items-center gap-2">
                    <Activity className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                    <span>กิจกรรมพื้นที่ล่าสุด (Recent Geo Stream)</span>
                  </h2>
                  <span className="text-[11px] text-slate-400">PDPA-safe · ไม่เก็บ IP</span>
                </div>

                {data.recentGeoEvents.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400 py-6 text-center">ยังไม่มีกิจกรรมล่าสุด</p>
                ) : (
                  <div className="divide-y divide-slate-800/70 max-h-80 overflow-y-auto">
                    {data.recentGeoEvents.map((ev, idx) => {
                      const badge = EVENT_BADGE[ev.event];
                      const place = [ev.city, ev.region, ev.country].filter(Boolean).join(', ');
                      return (
                        <div
                          key={`${ev.at}-${idx}`}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <div className="min-w-0">
                              <div className="text-slate-200 font-medium truncate">{place || 'Unknown'}</div>
                              {ev.path && (
                                <div className="text-[11px] text-slate-500 truncate">{ev.path}</div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0 text-slate-400 tabular-nums">
                            <DeviceIcon device={ev.device} />
                            <span className="text-[11px]">{formatShortTime(ev.at)}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
