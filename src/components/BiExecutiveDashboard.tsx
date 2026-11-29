import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Download,
  RefreshCw,
  Star,
  Sun,
  Moon,
  TrendingUp,
  Users,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Wine,
  CreditCard,
  Building2,
} from 'lucide-react';
import type {
  BiCloudSnapshot,
  BiLocalFallbackInput,
} from '../services/tableSync.ts';
import { fetchBiSnapshot } from '../services/tableSync.ts';
import type { CircadianMode } from '../types/journey.ts';
import {
  computeBiAnalytics,
  downloadBiCsv,
  filterBiDetailRows,
  type BiMixSlice,
  type BiTableFilter,
} from '../utils/biAnalytics.ts';
import { formatBRL } from '../utils/metrics.ts';

interface BiExecutiveDashboardProps {
  mode: CircadianMode;
  onToggleMode: () => void;
  onBackToApp: () => void;
  localFallback: BiLocalFallbackInput;
}

const AUTO_REFRESH_MS = 5000;

function formatDecimalPt(value: number, digits = 1): string {
  return (Number.isFinite(value) ? value : 0)
    .toFixed(digits)
    .replace('.', ',');
}

function formatClockTime(iso: string | null): string {
  if (!iso) return '--:--:--';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '--:--:--';
  const d = new Date(parsed);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

interface SvgDonutChartProps {
  title: string;
  slices: BiMixSlice[];
  centerPrimary: string;
  centerSecondary: string;
  testId: string;
  unitSingular?: string;
  unitPlural?: string;
}

function SvgDonutChart({
  title,
  slices,
  centerPrimary,
  centerSecondary,
  testId,
  unitSingular = 'pgto',
  unitPlural = 'pgtos',
}: SvgDonutChartProps) {
  const totalCount = slices.reduce((sum, s) => sum + s.count, 0);
  const radius = 44;
  const strokeWidth = 13;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const segments =
    totalCount > 0
      ? slices
          .filter((s) => s.count > 0)
          .map((slice) => {
            const fraction = slice.count / totalCount;
            const dashLength = fraction * circumference;
            const dashOffset = -cumulativeFraction * circumference;
            cumulativeFraction += fraction;
            return {
              ...slice,
              dashArray: `${dashLength} ${circumference - dashLength}`,
              dashOffset,
            };
          })
      : [];

  return (
    <div data-testid={testId} className="space-y-3">
      <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
        {title}
      </p>
      <div className="flex items-center gap-3.5">
        <div className="relative w-24 h-24 shrink-0">
          <svg
            viewBox="0 0 120 120"
            className="w-24 h-24 -rotate-90"
            role="img"
            aria-label={`${title}: ${slices.map((s) => `${s.label} ${s.percent}%`).join(', ')}`}
          >
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth={strokeWidth}
              className="text-[#E8E6E1] dark:text-[#27272A]"
            />
            {segments.map((seg) => (
              <circle
                key={seg.key}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                strokeLinecap="butt"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
            <span className="font-display text-sm font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-none">
              {centerPrimary}
            </span>
            <span className="text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 leading-tight px-2">
              {centerSecondary}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-2.5">
          {slices.map((slice) => (
            <div key={slice.key} className="space-y-1">
              <div className="flex items-start justify-between gap-2 text-[11px] leading-snug">
                <span className="flex items-start gap-1.5 min-w-0 text-[#1A1A1A] dark:text-[#F4F4F5] font-medium">
                  <span
                    className="w-2.5 h-2.5 mt-0.5 rounded-xs shrink-0"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span>{slice.label}</span>
                </span>
                <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums shrink-0">
                  {slice.percent}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, slice.percent))}%`,
                    backgroundColor: slice.color,
                  }}
                />
              </div>
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                {slice.count} {slice.count === 1 ? unitSingular : unitPlural} ·{' '}
                {formatBRL(slice.amount)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BiExecutiveDashboard({
  mode,
  onToggleMode,
  onBackToApp,
  localFallback,
}: BiExecutiveDashboardProps) {
  const [snapshot, setSnapshot] = useState<BiCloudSnapshot | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [tableFilter, setTableFilter] = useState<BiTableFilter>('all');
  const [rankingTab, setRankingTab] = useState<'restaurants' | 'neighborhoods'>(
    'restaurants'
  );
  const [csvFeedback, setCsvFeedback] = useState(false);

  const localFallbackRef = useRef(localFallback);
  localFallbackRef.current = localFallback;
  const inFlightRef = useRef(false);

  const refreshBiData = useCallback(async (showSpinner = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (showSpinner) setIsRefreshing(true);
    try {
      const next = await fetchBiSnapshot(localFallbackRef.current);
      setSnapshot(next);
    } finally {
      inFlightRef.current = false;
      setIsInitialLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshBiData(false);
    const interval = setInterval(() => {
      void refreshBiData(false);
    }, AUTO_REFRESH_MS);
    return () => clearInterval(interval);
  }, [refreshBiData]);

  const analytics = useMemo(
    () =>
      computeBiAnalytics(
        snapshot?.tables ?? localFallback.tables ?? [],
        snapshot?.history ?? localFallback.history ?? []
      ),
    [snapshot, localFallback.tables, localFallback.history]
  );

  const filteredRows = useMemo(
    () => filterBiDetailRows(analytics.rows, tableFilter),
    [analytics.rows, tableFilter]
  );

  const filterCounts = useMemo(
    () => ({
      all: analytics.rows.length,
      paid: analytics.rows.filter((r) => r.hasPayment).length,
      detractors: analytics.rows.filter((r) => r.isDetractor).length,
    }),
    [analytics.rows]
  );

  const handleExportCsv = () => {
    downloadBiCsv(analytics.rows, 'ifood-comer-fora-bi.csv');
    setCsvFeedback(true);
    setTimeout(() => setCsvFeedback(false), 2400);
  };

  const isFirebaseLive = snapshot?.source === 'firebase' && snapshot.ok;
  const lastUpdatedClock = formatClockTime(snapshot?.fetchedAt ?? null);

  // Semicircular SVG arc gauge for Sommelier Digital margin lever
  const gaugeRadius = 60;
  const gaugeArcLength = Math.PI * gaugeRadius;
  const gaugeFillLength =
    (Math.min(100, Math.max(0, analytics.marginLever.combinedLeverPercent)) / 100) *
    gaugeArcLength;

  const rankingItems =
    rankingTab === 'restaurants'
      ? analytics.topRestaurants
      : analytics.topNeighborhoods;

  return (
    <div
      data-theme={mode}
      data-testid="bi-executive-dashboard"
      className="min-h-screen bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] transition-colors duration-500"
    >
      {/* Executive Widescreen Header */}
      <header className="sticky top-0 z-30 border-b border-[#E8E6E1] dark:border-[#27272A] bg-white/95 dark:bg-[#18181B]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left Zone: Brand + Live Firebase Telemetry */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-8 h-8 rounded-xl bg-[#EA1D2C] text-white flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <BarChart3 className="w-4 h-4" />
              </span>
              <h1 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                iFood Comer Fora • BI Executivo (Ao Vivo)
              </h1>
            </div>

            <div className="flex items-center gap-2.5 text-xs text-[#6B7280] dark:text-[#A1A1AA] flex-wrap">
              <span
                data-testid="bi-firebase-status"
                className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap ${
                  isFirebaseLive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  {isFirebaseLive && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      isFirebaseLive ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                </span>
                <span>
                  {isFirebaseLive
                    ? 'Conectado ao Firebase'
                    : 'Fallback Local (Offline)'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span
                data-testid="bi-last-updated"
                className="font-mono text-[11px] tabular-nums whitespace-nowrap"
              >
                Atualizado às {lastUpdatedClock}
              </span>
            </div>
          </div>

          {/* Right Zone: Executive Actions */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
            <button
              type="button"
              onClick={onToggleMode}
              data-testid="bi-theme-toggle"
              aria-label={
                mode === 'day'
                  ? 'Alternar BI para Modo Noite'
                  : 'Alternar BI para Modo Dia'
              }
              className="h-9 px-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C]/50 text-xs font-medium text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {mode === 'day' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  <span>Dia</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Noite</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void refreshBiData(true)}
              disabled={isRefreshing}
              data-testid="bi-refresh-btn"
              className="h-9 px-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#EA1D2C]/50 disabled:opacity-60 text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#EA1D2C]' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar agora</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="bi-export-csv-btn"
              className="h-9 px-3.5 rounded-lg bg-[#EA1D2C] hover:bg-[#C81522] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {csvFeedback ? 'CSV exportado!' : 'Exportar CSV (Excel)'}
              </span>
            </button>

            <button
              type="button"
              onClick={onBackToApp}
              data-testid="bi-back-to-app-btn"
              className="h-9 px-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C]/50 text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar para o App</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Executive Workspace */}
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Loading Skeleton Banner (first paint only) */}
        {isInitialLoading && !snapshot && (
          <div
            data-testid="bi-loading-skeleton"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
            aria-label="Carregando indicadores ao vivo"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-32 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 animate-pulse space-y-3"
              >
                <div className="h-3 w-28 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
                <div className="h-7 w-36 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
                <div className="h-3 w-40 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
              </div>
            ))}
          </div>
        )}

        {/* Section 1: 5 Executive KPI Cards (iFood Red Top Accent Border) */}
        {(!isInitialLoading || snapshot) && (
          <section
            aria-label="Indicadores Executivos Principais"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
          >
            {/* KPI 1: GMV Líquido Pago + Cortesias Aplicadas */}
            <article
              data-testid="bi-kpi-gmv"
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  GMV Líquido Pago
                </span>
                <CreditCard
                  className="w-4 h-4 text-[#EA1D2C] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight">
                {formatBRL(analytics.kpis.gmvNetPaid)}
              </p>
              <div className="space-y-0.5 text-xs tabular-nums">
                <p className="text-[#6B7280] dark:text-[#A1A1AA]">
                  {analytics.kpis.totalTablesCount}{' '}
                  {analytics.kpis.totalTablesCount === 1
                    ? 'mesa registrada'
                    : 'mesas registradas'}{' '}
                  · {analytics.kpis.paidTablesCount} pagas
                </p>
                <p
                  data-testid="bi-kpi-courtesies"
                  className="text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                >
                  🎂 Cortesias aplicadas:{' '}
                  {formatBRL(analytics.kpis.totalBirthdayCourtesiesAmount)}
                </p>
              </div>
            </article>

            {/* KPI 2: Ticket Médio / Mesa */}
            <article
              data-testid="bi-kpi-ticket"
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Ticket Médio / Mesa
                </span>
                <TrendingUp
                  className="w-4 h-4 text-[#EA1D2C] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight">
                {formatBRL(analytics.kpis.avgTicketPerTable)}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                Ticket médio por pessoa:{' '}
                <strong className="text-[#1A1A1A] dark:text-[#F4F4F5] font-semibold">
                  {formatBRL(analytics.kpis.avgTicketPerPerson)}
                </strong>
              </p>
            </article>

            {/* KPI 3: Efeito Viral (PLG) */}
            <article
              data-testid="bi-kpi-plg"
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Efeito Viral (PLG)
                </span>
                <Users
                  className="w-4 h-4 text-[#EA1D2C] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight">
                {formatDecimalPt(analytics.kpis.plgAvgParticipantsPerTable, 2)}x
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                +{formatDecimalPt(analytics.kpis.plgOrganicGuestsPerBooking, 1)}{' '}
                convidados orgânicos / reserva ({analytics.kpis.totalParticipants}{' '}
                pessoas)
              </p>
            </article>

            {/* KPI 4: Nota Média & Recuperação CRM */}
            <article
              data-testid="bi-kpi-crm"
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Nota Média &amp; CRM
                </span>
                <Star
                  className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0"
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight">
                  {analytics.kpis.avgRating !== null
                    ? `${formatDecimalPt(analytics.kpis.avgRating, 1)}★`
                    : '—'}
                </p>
                <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                  {analytics.kpis.totalReviewsCount}{' '}
                  {analytics.kpis.totalReviewsCount === 1
                    ? 'avaliação'
                    : 'avaliações'}
                </span>
              </div>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1 tabular-nums">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {analytics.kpis.detractorsInterceptedCount}{' '}
                  {analytics.kpis.detractorsInterceptedCount === 1
                    ? 'detrator (≤ 3★) interceptado'
                    : 'detratores (≤ 3★) interceptados'}
                </span>
              </p>
            </article>

            {/* KPI 5: ROI Projetado do Cupomzinho */}
            <article
              data-testid="bi-kpi-roi"
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  ROI Projetado Cupomzinho
                </span>
                <TrendingUp
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums tracking-tight">
                {analytics.kpis.projectedRoiMultiple > 0
                  ? `${formatDecimalPt(analytics.kpis.projectedRoiMultiple, 1)}x`
                  : '—'}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                Custo máx. {formatBRL(analytics.kpis.totalMaxCouponCost)} vs.
                Retorno {formatBRL(analytics.kpis.totalEstimatedIncrementalRevenue)}
              </p>
            </article>
          </section>
        )}

        {/* Section 2: Analytical Charts Grid (2 Columns, Pure SVG + Tailwind) */}
        <section
          aria-label="Análises de Pagamento, Margem, Experiência e Ranking"
          className="grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          {/* Chart Card 1: Mix de Pagamento & Comportamento de Fechamento */}
          <div
            data-testid="bi-chart-payment-mix"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Mix de Pagamento &amp; Fechamento
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Transações financeiras reais e comportamento de quitação por mesa
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.paymentMix.totalPaymentsCount}{' '}
                {analytics.paymentMix.totalPaymentsCount === 1
                  ? 'transação'
                  : 'transações'}{' '}
                · {analytics.paymentMix.totalClassifiedTablesCount}{' '}
                {analytics.paymentMix.totalClassifiedTablesCount === 1
                  ? 'mesa'
                  : 'mesas'}
              </span>
            </div>

            {analytics.paymentMix.totalPaymentsCount === 0 &&
            analytics.paymentMix.totalClassifiedTablesCount === 0 &&
            analytics.paymentMix.birthdayCourtesies.count === 0 ? (
              <div className="py-8 text-center border-t border-[#E8E6E1] dark:border-[#27272A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Nenhum pagamento simulado registrado em <code>paymentsMap</code>{' '}
                ainda. Conclua um pagamento via Cartão ou Pix no Ato 3 para
                visualizar o mix ao vivo.
              </div>
            ) : (
              <div className="space-y-4 pt-1 border-t border-[#E8E6E1] dark:border-[#27272A]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <SvgDonutChart
                    title="Mix de Meio de Pagamento (Financeiro Real)"
                    slices={analytics.paymentMix.byMethod}
                    centerPrimary={String(analytics.paymentMix.totalPaymentsCount)}
                    centerSecondary={
                      analytics.paymentMix.totalPaymentsCount === 1
                        ? 'transação'
                        : 'transações'
                    }
                    unitSingular="transação"
                    unitPlural="transações"
                    testId="bi-donut-method"
                  />
                  <SvgDonutChart
                    title="Comportamento de Fechamento (por Mesa)"
                    slices={analytics.paymentMix.byTableClosing}
                    centerPrimary={String(
                      analytics.paymentMix.totalClassifiedTablesCount
                    )}
                    centerSecondary={
                      analytics.paymentMix.totalClassifiedTablesCount === 1
                        ? 'mesa paga'
                        : 'mesas pagas'
                    }
                    unitSingular="mesa"
                    unitPlural="mesas"
                    testId="bi-donut-scope"
                  />
                </div>

                {/* Separate Birthday Courtesies Indicator (never mixed into Pix/Card) */}
                <div
                  data-testid="bi-birthday-courtesies-pill"
                  className="px-3.5 py-2.5 rounded-xl bg-amber-50/85 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 flex items-center justify-between gap-2 flex-wrap text-xs tabular-nums"
                >
                  <span className="font-semibold text-amber-950 dark:text-amber-100">
                    🎂 Cortesias de Aniversário aplicadas:{' '}
                    <strong className="font-mono">
                      {analytics.paymentMix.birthdayCourtesies.count}{' '}
                      {analytics.paymentMix.birthdayCourtesies.count === 1
                        ? 'mesa'
                        : 'mesas'}
                    </strong>{' '}
                    •{' '}
                    <strong className="font-mono text-amber-900 dark:text-amber-200">
                      {formatBRL(analytics.paymentMix.birthdayCourtesies.amount)}{' '}
                      abatidos
                    </strong>
                  </span>
                  <span className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                    Fora do mix Pix/Cartão
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Chart Card 2: Alavanca de Margem — Sommelier Digital */}
          <div
            data-testid="bi-chart-sommelier-margin"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-2">
                  <Wine
                    className="w-4 h-4 text-[#EA1D2C] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Alavanca de Margem — Sommelier Digital</span>
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Receita de itens Dica da Casa (IA), bebidas e sobremesas nas
                  comandas
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.marginLever.totalItemsCount} itens
              </span>
            </div>

            {analytics.marginLever.totalCommandRevenue === 0 ? (
              <div className="py-8 text-center border-t border-[#E8E6E1] dark:border-[#27272A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Adicione itens nas comandas do Ato 2 para medir a participação
                do Sommelier Digital e bebidas/sobremesas na margem.
              </div>
            ) : (
              <div className="pt-1 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-4">
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  {/* Semicircular SVG Gauge */}
                  <div className="w-40 shrink-0 flex flex-col items-center">
                    <div className="relative w-40 h-22 flex items-end justify-center">
                      <svg
                        viewBox="0 0 160 88"
                        className="w-40 h-22 overflow-visible"
                        role="img"
                        aria-label={`Participação de margem Sommelier e Bebidas/Sobremesas: ${formatDecimalPt(analytics.marginLever.combinedLeverPercent, 1)}%`}
                      >
                        <path
                          d="M 20 76 A 60 60 0 0 1 140 76"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="13"
                          strokeLinecap="round"
                          className="text-[#E8E6E1] dark:text-[#27272A]"
                        />
                        <path
                          d="M 20 76 A 60 60 0 0 1 140 76"
                          fill="none"
                          stroke="#EA1D2C"
                          strokeWidth="13"
                          strokeLinecap="round"
                          strokeDasharray={`${gaugeFillLength} ${gaugeArcLength}`}
                        />
                      </svg>
                      <div className="absolute bottom-1 inset-x-0 text-center pointer-events-none">
                        <p className="font-display text-2xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-none">
                          {formatDecimalPt(
                            analytics.marginLever.combinedLeverPercent,
                            1
                          )}
                          %
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-1.5 text-center">
                      da receita de comandas
                    </p>
                  </div>

                  {/* Breakdown List */}
                  <div className="flex-1 w-full space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[#1A1A1A] dark:text-[#F4F4F5]">
                        <span
                          className="w-2.5 h-2.5 rounded-xs bg-[#EA1D2C] shrink-0"
                          aria-hidden="true"
                        />
                        <span>Dica da Casa (Upsell IA direto)</span>
                      </span>
                      <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                        {formatBRL(analytics.marginLever.sommelierAiRevenue)} (
                        {formatDecimalPt(
                          analytics.marginLever.sommelierAiPercent,
                          1
                        )}
                        %)
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[#1A1A1A] dark:text-[#F4F4F5]">
                        <span
                          className="w-2.5 h-2.5 rounded-xs bg-amber-500 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Bebidas &amp; Sobremesas (cardápio)</span>
                      </span>
                      <span className="font-mono font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                        {formatBRL(
                          analytics.marginLever.drinksDessertsOnlyRevenue
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[#6B7280] dark:text-[#A1A1AA]">
                        <span
                          className="w-2.5 h-2.5 rounded-xs bg-[#9CA3AF] dark:bg-[#52525B] shrink-0"
                          aria-hidden="true"
                        />
                        <span>Pratos Principais &amp; Entradas</span>
                      </span>
                      <span className="font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                        {formatBRL(analytics.marginLever.mainDishesRevenue)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Stacked Proportional Bar */}
                <div className="space-y-1.5">
                  <div className="h-2.5 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden flex">
                    {analytics.marginLever.sommelierAiRevenue > 0 && (
                      <div
                        style={{
                          width: `${(analytics.marginLever.sommelierAiRevenue / analytics.marginLever.totalCommandRevenue) * 100}%`,
                        }}
                        className="h-full bg-[#EA1D2C]"
                        title="Sommelier IA direto"
                      />
                    )}
                    {analytics.marginLever.drinksDessertsOnlyRevenue > 0 && (
                      <div
                        style={{
                          width: `${(analytics.marginLever.drinksDessertsOnlyRevenue / analytics.marginLever.totalCommandRevenue) * 100}%`,
                        }}
                        className="h-full bg-amber-500"
                        title="Bebidas e Sobremesas"
                      />
                    )}
                    {analytics.marginLever.mainDishesRevenue > 0 && (
                      <div
                        style={{
                          width: `${(analytics.marginLever.mainDishesRevenue / analytics.marginLever.totalCommandRevenue) * 100}%`,
                        }}
                        className="h-full bg-[#9CA3AF]/50 dark:bg-[#52525B]/70"
                        title="Pratos Principais e Entradas"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                    <span>
                      Alavanca combinada:{' '}
                      <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                        {formatBRL(analytics.marginLever.combinedLeverRevenue)}
                      </strong>{' '}
                      ({analytics.marginLever.leverItemsCount} itens)
                    </span>
                    <span>
                      Total pedidos:{' '}
                      {formatBRL(analytics.marginLever.totalCommandRevenue)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Chart Card 3: Termômetro de Experiência & Principais Atritos */}
          <div
            data-testid="bi-chart-experience"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Termômetro de Experiência &amp; Principais Atritos
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Distribuição de notas (5★ a 1★) e ranking das tags citadas
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.kpis.promotersCount} promotores ·{' '}
                {analytics.kpis.detractorsInterceptedCount} detratores
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1 border-t border-[#E8E6E1] dark:border-[#27272A]">
              {/* 5★ down to 1★ horizontal bars */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Distribuição de notas
                </p>
                {analytics.experience.ratingDistribution.map((bucket) => {
                  const isDetractorBar = bucket.stars <= 3;
                  return (
                    <div
                      key={bucket.stars}
                      className="flex items-center gap-2.5 text-xs"
                    >
                      <span className="w-8 font-mono font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums shrink-0">
                        {bucket.stars}★
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isDetractorBar
                              ? 'bg-[#EA1D2C]'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${bucket.percent}%` }}
                        />
                      </div>
                      <span className="w-16 text-right font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums shrink-0">
                        {bucket.count} ({bucket.percent}%)
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Ranked Tags (Positive Strengths vs Operational Alerts) */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Tags mais citadas nas avaliações
                </p>
                {analytics.experience.tagRanking.length === 0 ? (
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] py-4">
                    Nenhuma tag selecionada nas avaliações ainda.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {analytics.experience.tagRanking.slice(0, 6).map((item) => {
                      const isAlert = item.sentiment === 'alert';
                      return (
                        <li
                          key={item.tag}
                          className="flex items-center justify-between gap-2 text-xs py-1 border-b border-[#E8E6E1]/70 dark:border-[#27272A]/70 last:border-b-0"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            {isAlert ? (
                              <AlertTriangle
                                className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <CheckCircle2
                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span
                              className={`font-medium truncate ${
                                isAlert
                                  ? 'text-[#B91C1C] dark:text-red-400'
                                  : 'text-emerald-800 dark:text-emerald-300'
                              }`}
                            >
                              {item.tag}
                            </span>
                          </span>
                          <span className="flex items-center gap-2 shrink-0 text-[11px] tabular-nums">
                            <span
                              className={
                                isAlert
                                  ? 'text-amber-700 dark:text-amber-400 font-medium'
                                  : 'text-[#6B7280] dark:text-[#A1A1AA]'
                              }
                            >
                              {isAlert ? 'Alerta' : 'Ponto forte'}
                            </span>
                            <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5] w-6 text-right">
                              {item.count}x
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Chart Card 4: Top Restaurantes / Bairros por GMV */}
          <div
            data-testid="bi-chart-top-entities"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-2">
                  <Building2
                    className="w-4 h-4 text-[#EA1D2C] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Top Restaurantes &amp; Bairros por GMV</span>
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Receita acumulada e volume de mesas por casa ou polo
                </p>
              </div>

              {/* Segmented Filter Control */}
              <div
                role="tablist"
                aria-label="Agrupar ranking por restaurante ou bairro"
                className="inline-flex items-center p-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] shrink-0 self-start sm:self-auto"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rankingTab === 'restaurants'}
                  onClick={() => setRankingTab('restaurants')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    rankingTab === 'restaurants'
                      ? 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  Restaurantes
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rankingTab === 'neighborhoods'}
                  onClick={() => setRankingTab('neighborhoods')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    rankingTab === 'neighborhoods'
                      ? 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  Bairros
                </button>
              </div>
            </div>

            {rankingItems.length === 0 ? (
              <div className="py-8 text-center border-t border-[#E8E6E1] dark:border-[#27272A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Ainda não há mesas registradas para compor o ranking de GMV.
              </div>
            ) : (
              <div className="space-y-3 pt-1 border-t border-[#E8E6E1] dark:border-[#27272A]">
                {rankingItems.map((entry, index) => (
                  <div key={entry.key} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-baseline gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                          {entry.name}
                        </span>
                        <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                          {entry.subtitle}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                          {entry.tablesCount}{' '}
                          {entry.tablesCount === 1 ? 'mesa' : 'mesas'}
                          {entry.avgRating !== null
                            ? ` · ${formatDecimalPt(entry.avgRating, 1)}★`
                            : ''}
                        </span>
                        <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                          {formatBRL(entry.gmv)}
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#EA1D2C] transition-all duration-300"
                        style={{
                          width: `${Math.max(4, Math.min(100, entry.sharePercent))}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Detailed Live Table + Quick Filters */}
        <section
          aria-label="Últimas Mesas e Avaliações em Tempo Real"
          data-testid="bi-detail-table-section"
          className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden"
        >
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E8E6E1] dark:border-[#27272A]">
            <div>
              <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Últimas Mesas &amp; Avaliações (Tempo Real)
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                Atualização automática a cada 5 segundos diretamente da base em
                nuvem
              </p>
            </div>

            {/* Segmented Table Filters */}
            <div
              role="tablist"
              aria-label="Filtrar mesas e avaliações"
              className="inline-flex items-center p-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] self-start sm:self-auto"
            >
              {(
                [
                  { key: 'all', label: `Todas (${filterCounts.all})` },
                  {
                    key: 'paid',
                    label: `Com Pagamento (${filterCounts.paid})`,
                  },
                  {
                    key: 'detractors',
                    label: `Detratores ≤ 3★ (${filterCounts.detractors})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  data-testid={`bi-filter-${tab.key}`}
                  aria-selected={tableFilter === tab.key}
                  onClick={() => setTableFilter(tab.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    tableFilter === tab.key
                      ? 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] shadow-xs'
                      : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div
              data-testid="bi-table-empty"
              className="px-6 py-12 text-center space-y-2"
            >
              <p className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Nenhum registro encontrado para este filtro
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                {tableFilter === 'detractors'
                  ? 'Ótimo sinal: nenhuma avaliação detratora (≤ 3★) registrada até o momento.'
                  : 'Crie uma reserva ou finalize um pedido no app para ver os registros aparecerem aqui ao vivo.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F]/70 text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Código da Mesa
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Restaurante &amp; Bairro
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Participantes
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Consumo Bruto
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      GMV Líquido Pago
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Status da Mesa
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Nota
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Cupom Gerado
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Data / Hora
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E6E1]/70 dark:divide-[#27272A]/70 text-xs">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.id}
                      data-testid="bi-table-row"
                      className="hover:bg-[#FAF9F6] dark:hover:bg-[#0D0D0F]/60 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-bold text-[#EA1D2C] whitespace-nowrap">
                        {row.tableCode}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug">
                          {row.restaurantName}
                        </p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                          {row.neighborhood}
                          {row.evaluatorName !== '—'
                            ? ` · ${row.evaluatorName}`
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1A1A1A] dark:text-[#F4F4F5]">
                        {row.participantsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6B7280] dark:text-[#A1A1AA] whitespace-nowrap">
                        {formatBRL(row.grossConsumption)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        <span className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                          {formatBRL(row.netPaidGmv)}
                        </span>
                        {row.birthdayDiscountAmount > 0 && (
                          <span className="block text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            -{formatBRL(row.birthdayDiscountAmount)} cortesia
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            data-testid="bi-row-status-badge"
                            className={`font-semibold ${
                              row.statusCategory === 'settled'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : row.statusCategory === 'partial'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#6B7280] dark:text-[#A1A1AA]'
                            }`}
                          >
                            {row.statusBadge}
                          </span>
                          {row.hasPayment && (
                            <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                              {row.closingTypeLabel} · {row.paymentMethodLabel}
                            </span>
                          )}
                          {row.birthdayCourtesyApplied && (
                            <span
                              data-testid="bi-birthday-courtesy-badge"
                              className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800/80 text-[10px] font-bold text-amber-950 dark:text-amber-200"
                            >
                              🎂 Cortesia Aniversariante aplicada
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {row.rating !== null ? (
                          <span
                            className={
                              row.isDetractor
                                ? 'text-[#EA1D2C]'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {row.rating}★
                          </span>
                        ) : (
                          <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                            —
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {row.couponCode !== '—' ? (
                          <span className="font-mono text-[#1A1A1A] dark:text-[#F4F4F5]">
                            {row.couponCode}{' '}
                            <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                              · {row.discountPercent}% OFF
                            </span>
                          </span>
                        ) : (
                          <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                            —
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        {row.dateTimeLabel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
