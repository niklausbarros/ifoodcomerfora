import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Users,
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
  extractBiRestaurantOptions,
  filterBiDataset,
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

function slugifyFilename(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

interface RealFinancialDonutProps {
  slices: BiMixSlice[];
  totalCount: number;
  totalAmount: number;
}

function RealFinancialDonut({
  slices,
  totalCount,
  totalAmount,
}: RealFinancialDonutProps) {
  const radius = 44;
  const strokeWidth = 14;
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
    <div
      data-testid="bi-donut-method"
      className="flex flex-col sm:flex-row items-center gap-5"
    >
      <div className="relative w-28 h-28 shrink-0">
        <svg
          viewBox="0 0 120 120"
          className="w-28 h-28 -rotate-90"
          role="img"
          aria-label={`Como o cliente paga: ${slices.map((s) => `${s.label} ${s.percent}%`).join(', ')}`}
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
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
          <span className="font-display text-base font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-none">
            {totalCount}
          </span>
          <span className="text-[10px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 leading-tight">
            {totalCount === 1 ? 'transação' : 'transações'}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full min-w-0 space-y-3.5">
        {slices.map((slice) => (
          <div key={slice.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                <span>{slice.label}</span>
              </span>
              <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums shrink-0">
                {slice.percent}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(0, slice.percent))}%`,
                  backgroundColor: slice.color,
                }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
              <span>
                {slice.count}{' '}
                {slice.count === 1 ? 'pagamento' : 'pagamentos'}
              </span>
              <span className="font-mono font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                {formatBRL(slice.amount)}
              </span>
            </div>
          </div>
        ))}
        <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums pt-1 border-t border-[#E8E6E1]/70 dark:border-[#27272A]/70">
          Total financeiro real (Pix + Cartão):{' '}
          <strong className="font-mono text-[#1A1A1A] dark:text-[#F4F4F5]">
            {formatBRL(totalAmount)}
          </strong>
        </p>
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
  const [selectedRestaurantKey, setSelectedRestaurantKey] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<BiTableFilter>('all');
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

  const rawTables = snapshot?.tables ?? localFallback.tables ?? [];
  const rawHistory = snapshot?.history ?? localFallback.history ?? [];

  // Dynamic list of all restaurants with tables in Firebase (always unfiltered so user can switch freely)
  const restaurantOptions = useMemo(
    () => extractBiRestaurantOptions(rawTables, rawHistory),
    [rawTables, rawHistory]
  );

  // If the selected restaurant is no longer in the dataset after a refresh, safely revert to 'all'
  const effectiveRestaurantKey = useMemo(() => {
    if (selectedRestaurantKey === 'all') return 'all';
    const exists = restaurantOptions.some((r) => r.key === selectedRestaurantKey);
    return exists ? selectedRestaurantKey : 'all';
  }, [selectedRestaurantKey, restaurantOptions]);

  const selectedRestaurant = useMemo(
    () =>
      effectiveRestaurantKey === 'all'
        ? null
        : restaurantOptions.find((r) => r.key === effectiveRestaurantKey) ?? null,
    [effectiveRestaurantKey, restaurantOptions]
  );

  // Filter dataset BEFORE analytics so ALL 4 KPIs, 2 charts, ranking/tags, table, and CSV recalculate together
  const filteredDataset = useMemo(
    () =>
      filterBiDataset(rawTables, rawHistory, {
        restaurantKey: effectiveRestaurantKey,
        statusFilter,
      }),
    [rawTables, rawHistory, effectiveRestaurantKey, statusFilter]
  );

  const analytics = useMemo(
    () => computeBiAnalytics(filteredDataset.tables, filteredDataset.history),
    [filteredDataset.tables, filteredDataset.history]
  );

  const isSingleRestaurantView = selectedRestaurant !== null;

  const handleExportCsv = () => {
    const suffix = selectedRestaurant
      ? `-${slugifyFilename(selectedRestaurant.name)}`
      : '';
    const statusSuffix = statusFilter !== 'all' ? `-${statusFilter}` : '';
    downloadBiCsv(
      analytics.rows,
      `ifood-comer-fora-bi${suffix}${statusSuffix}.csv`
    );
    setCsvFeedback(true);
    setTimeout(() => setCsvFeedback(false), 2400);
  };

  const isFirebaseLive = snapshot?.source === 'firebase' && snapshot.ok;
  const lastUpdatedClock = formatClockTime(snapshot?.fetchedAt ?? null);

  // Partner tags breakdown (positive strengths vs operational alerts)
  const positiveTags = useMemo(
    () =>
      analytics.experience.tagRanking.filter((t) => t.sentiment === 'positive'),
    [analytics.experience.tagRanking]
  );
  const alertTags = useMemo(
    () => analytics.experience.tagRanking.filter((t) => t.sentiment === 'alert'),
    [analytics.experience.tagRanking]
  );
  const maxTagCount = useMemo(
    () =>
      Math.max(
        1,
        ...analytics.experience.tagRanking.map((t) => t.count)
      ),
    [analytics.experience.tagRanking]
  );

  return (
    <div
      data-theme={mode}
      data-testid="bi-executive-dashboard"
      className="min-h-screen bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] transition-colors duration-500"
    >
      {/* Executive Widescreen Header */}
      <header className="sticky top-0 z-30 border-b border-[#E8E6E1] dark:border-[#27272A] bg-white/95 dark:bg-[#18181B]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Left Zone: Brand + Live Firebase Status + Optional Partner Subtitle */}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4 min-w-0">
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

              <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#A1A1AA] flex-wrap">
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

            {selectedRestaurant && (
              <p
                data-testid="bi-partner-subtitle"
                className="text-xs font-medium text-[#EA1D2C] dark:text-red-400 pl-0 sm:pl-[42px]"
              >
                Visão do Parceiro • Desempenho exclusivo de{' '}
                <strong className="font-semibold">
                  {selectedRestaurant.name}
                </strong>
              </p>
            )}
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
        {/* Global Executive Filter Bar: Network vs Partner + Status Pills */}
        <section
          aria-label="Filtros do Painel BI"
          className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0 flex-1">
            <label
              htmlFor="bi-restaurant-select"
              className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA] whitespace-nowrap shrink-0"
            >
              Escopo da análise:
            </label>
            <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xl">
              <select
                id="bi-restaurant-select"
                data-testid="bi-restaurant-select"
                value={effectiveRestaurantKey}
                onChange={(e) => setSelectedRestaurantKey(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] focus:outline-none focus:ring-2 focus:ring-[#EA1D2C]/35 focus:border-[#EA1D2C] transition-colors cursor-pointer"
              >
                <option value="all">
                  🏢 Visão Rede iFood (Todos os restaurantes)
                </option>
                {restaurantOptions.map((rest) => (
                  <option key={rest.key} value={rest.key}>
                    🍽️ {rest.name} — {rest.neighborhood} ({rest.tablesCount}{' '}
                    {rest.tablesCount === 1 ? 'mesa' : 'mesas'})
                  </option>
                ))}
              </select>

              {isSingleRestaurantView && (
                <button
                  type="button"
                  data-testid="bi-reset-restaurant-btn"
                  onClick={() => setSelectedRestaurantKey('all')}
                  className="h-10 px-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C]/50 text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Ver toda a rede
                </button>
              )}
            </div>
          </div>

          {/* Quick Status Filter Pills (recalculates KPIs, charts, table & CSV) */}
          <div
            role="tablist"
            aria-label="Filtrar mesas por status"
            className="inline-flex items-center p-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] self-start md:self-auto shrink-0 overflow-x-auto max-w-full"
          >
            {(
              [
                {
                  key: 'all',
                  label: 'Todas',
                  count: filteredDataset.statusCounts.all,
                },
                {
                  key: 'paid',
                  label: 'Pagas',
                  count: filteredDataset.statusCounts.paid,
                },
                {
                  key: 'detractors',
                  label: 'Com Detratores (≤ 3★)',
                  count: filteredDataset.statusCounts.detractors,
                },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  role="tab"
                  data-testid={`bi-filter-${pill.key}`}
                  aria-selected={active}
                  onClick={() => setStatusFilter(pill.key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-[#EA1D2C] text-white shadow-xs'
                      : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  {pill.label}{' '}
                  <span
                    className={
                      active ? 'text-white/85' : 'text-[#6B7280]/80 dark:text-[#A1A1AA]/80'
                    }
                  >
                    ({pill.count})
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Loading Skeleton (first paint only) */}
        {isInitialLoading && !snapshot && (
          <div
            data-testid="bi-loading-skeleton"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            aria-label="Carregando indicadores ao vivo"
          >
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4 animate-pulse space-y-3"
              >
                <div className="h-3 w-28 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
                <div className="h-7 w-36 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
                <div className="h-3 w-44 rounded bg-[#E8E6E1] dark:bg-[#27272A]" />
              </div>
            ))}
          </div>
        )}

        {/* Section 1: 4 Strategic Executive KPI Cards */}
        {(!isInitialLoading || snapshot) && (
          <section
            aria-label="4 Indicadores Estratégicos Principais"
            data-testid="bi-kpi-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            {/* KPI 1: GMV Líquido Pago */}
            <article
              data-testid="bi-kpi-gmv"
              title="Valor real pago via Pix + Cartão de Crédito nas mesas filtradas, já descontando cortesias de aniversário."
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4.5 flex flex-col justify-between gap-2.5"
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
              <p className="font-display text-2xl sm:text-[26px] font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight leading-none">
                {formatBRL(analytics.kpis.gmvNetPaid)}
              </p>
              <p
                data-testid="bi-kpi-gmv-support"
                className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums leading-snug"
              >
                Cortesias:{' '}
                <strong className="font-semibold text-amber-800 dark:text-amber-300">
                  {formatBRL(analytics.kpis.totalBirthdayCourtesiesAmount)}
                </strong>{' '}
                • Em aberto:{' '}
                <strong className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  {formatBRL(analytics.kpis.openPendingAmount)}
                </strong>
              </p>
            </article>

            {/* KPI 2: Viralidade da Mesa (PLG) */}
            <article
              data-testid="bi-kpi-plg"
              title="Média de participantes por mesa: 1 titular da reserva somado aos convidados puxados organicamente pelo link."
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4.5 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Viralidade da Mesa (PLG)
                </span>
                <Users
                  className="w-4 h-4 text-[#EA1D2C] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl sm:text-[26px] font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight leading-none">
                {formatDecimalPt(analytics.kpis.plgAvgParticipantsPerTable, 1)}{' '}
                <span className="text-sm font-bold text-[#6B7280] dark:text-[#A1A1AA]">
                  pessoas/mesa
                </span>
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums leading-snug">
                {analytics.kpis.totalTablesCount}{' '}
                {analytics.kpis.totalTablesCount === 1 ? 'mesa' : 'mesas'} •{' '}
                <strong className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  {analytics.kpis.totalOrganicGuestsPulled}{' '}
                  {analytics.kpis.totalOrganicGuestsPulled === 1
                    ? 'convidado puxado'
                    : 'convidados puxados'}
                </strong>
              </p>
            </article>

            {/* KPI 3: Upsell & Ticket no Salão */}
            <article
              data-testid="bi-kpi-upsell"
              title="Percentual da receita de comandas vindo de bebidas, sobremesas e sugestões Dica da Casa (IA)."
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4.5 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  Upsell &amp; Ticket no Salão
                </span>
                <Sparkles
                  className="w-4 h-4 text-[#EA1D2C] shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="font-display text-2xl sm:text-[26px] font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight leading-none">
                {formatDecimalPt(analytics.marginLever.combinedLeverPercent, 1)}%
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums leading-snug">
                Ticket médio:{' '}
                <strong className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  {formatBRL(analytics.kpis.avgTicketPerPerson)}/pessoa
                </strong>
              </p>
            </article>

            {/* KPI 4: CRM & Reputação */}
            <article
              data-testid="bi-kpi-crm"
              title="Nota média registrada nas avaliações pós-visita e total de detratores (≤ 3★) interceptados com Cupomzinho de retorno."
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] border-t-2 border-t-[#EA1D2C] bg-white dark:bg-[#18181B] p-4.5 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                  CRM &amp; Reputação
                </span>
                <Star
                  className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0"
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="font-display text-2xl sm:text-[26px] font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums tracking-tight leading-none">
                  {analytics.kpis.avgRating !== null
                    ? `${formatDecimalPt(analytics.kpis.avgRating, 1)} ★`
                    : '—'}
                </p>
                {analytics.kpis.totalReviewsCount > 0 && (
                  <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                    ({analytics.kpis.totalReviewsCount}{' '}
                    {analytics.kpis.totalReviewsCount === 1
                      ? 'avaliação'
                      : 'avaliações'}
                    )
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1 tabular-nums leading-snug">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {analytics.kpis.detractorsInterceptedCount}{' '}
                  {analytics.kpis.detractorsInterceptedCount === 1
                    ? 'detrator (≤ 3★) recuperado com cupom'
                    : 'detratores (≤ 3★) recuperados com cupom'}
                </span>
              </p>
            </article>
          </section>
        )}

        {/* Section 2: Strictly 2 Visual Blocks Side by Side */}
        <section
          aria-label="Análise de Pagamento e Comportamento de Fechamento"
          className="grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          {/* Block 1: Como o cliente paga (Financeiro Real) */}
          <div
            data-testid="bi-chart-payment-mix"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Como o cliente paga (Financeiro Real)
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Proporção entre Pix e Cartão de Crédito — excluindo cortesias R$ 0
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.paymentMix.totalPaymentsCount}{' '}
                {analytics.paymentMix.totalPaymentsCount === 1
                  ? 'pgto real'
                  : 'pgtos reais'}
              </span>
            </div>

            <div className="pt-3 border-t border-[#E8E6E1] dark:border-[#27272A]">
              {analytics.paymentMix.totalPaymentsCount === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Nenhum pagamento financeiro via Pix ou Cartão registrado para
                  este filtro.
                </p>
              ) : (
                <RealFinancialDonut
                  slices={analytics.paymentMix.byMethod}
                  totalCount={analytics.paymentMix.totalPaymentsCount}
                  totalAmount={analytics.paymentMix.totalPaymentsAmount}
                />
              )}
            </div>

            {/* Separate Birthday Courtesies Indicator (never mixed into Pix/Card) */}
            <div
              data-testid="bi-birthday-courtesies-pill"
              className="px-3.5 py-2.5 rounded-lg bg-amber-50/85 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 flex items-center justify-between gap-2 flex-wrap text-xs tabular-nums"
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

          {/* Block 2: Comportamento de Fechamento (por Mesa) */}
          <div
            data-testid="bi-chart-closing-behavior"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 flex flex-col justify-between gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Comportamento de Fechamento (por Mesa)
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Como os grupos quitaram a conta nas mesas filtradas
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.paymentMix.totalClassifiedTablesCount}{' '}
                {analytics.paymentMix.totalClassifiedTablesCount === 1
                  ? 'mesa paga'
                  : 'mesas pagas'}
              </span>
            </div>

            <div className="pt-3 border-t border-[#E8E6E1] dark:border-[#27272A] flex-1 flex flex-col justify-center">
              {analytics.paymentMix.totalClassifiedTablesCount === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Nenhuma mesa paga registrada para classificar neste filtro.
                </p>
              ) : (
                <div data-testid="bi-closing-bars" className="space-y-4">
                  {analytics.paymentMix.byTableClosing.map((slice) => (
                    <div key={slice.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="flex items-center gap-2 font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: slice.color }}
                            aria-hidden="true"
                          />
                          <span>{slice.label}</span>
                        </span>
                        <span className="flex items-baseline gap-2.5 shrink-0 tabular-nums">
                          <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                            {slice.count}{' '}
                            {slice.count === 1 ? 'mesa' : 'mesas'} ·{' '}
                            {formatBRL(slice.amount)}
                          </span>
                          <span className="font-mono font-bold text-[#1A1A1A] dark:text-[#F4F4F5] w-9 text-right">
                            {slice.percent}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width:
                              slice.count > 0
                                ? `${Math.max(3, Math.min(100, slice.percent))}%`
                                : '0%',
                            backgroundColor: slice.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Conditional Block — Top Restaurantes (Rede) vs. Termômetro de Tags do Salão (Parceiro) */}
        {!isSingleRestaurantView ? (
          <section
            aria-label="Top Restaurantes por GMV"
            data-testid="bi-top-restaurants"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-2">
                  <Building2
                    className="w-4 h-4 text-[#EA1D2C] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Top Restaurantes por GMV</span>
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  Clique em qualquer casa para abrir a Visão do Parceiro com
                  métricas e tags exclusivas
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.topRestaurants.length}{' '}
                {analytics.topRestaurants.length === 1
                  ? 'casa no ranking'
                  : 'casas no ranking'}
              </span>
            </div>

            {analytics.topRestaurants.length === 0 ? (
              <p className="py-6 text-center border-t border-[#E8E6E1] dark:border-[#27272A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Nenhum restaurante encontrado para o filtro selecionado.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-[#E8E6E1] dark:border-[#27272A]">
                {analytics.topRestaurants.map((entry, index) => (
                  <button
                    key={entry.key}
                    type="button"
                    data-testid={`bi-top-restaurant-btn-${index}`}
                    onClick={() => setSelectedRestaurantKey(entry.key)}
                    className="group w-full text-left p-3 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C]/60 bg-[#FAF9F6]/60 dark:bg-[#0D0D0F]/50 hover:bg-[#FAF9F6] dark:hover:bg-[#0D0D0F] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-baseline gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] group-hover:text-[#EA1D2C] transition-colors truncate">
                          {entry.name}
                        </span>
                        <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                          · {entry.subtitle}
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
                        <ChevronRight
                          className="w-3.5 h-3.5 text-[#6B7280] group-hover:text-[#EA1D2C] transition-colors"
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#EA1D2C] transition-all duration-300"
                        style={{
                          width: `${Math.max(4, Math.min(100, entry.sharePercent))}%`,
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section
            aria-label="Termômetro de Tags do Salão"
            data-testid="bi-partner-tags-thermometer"
            className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Termômetro de Tags do Salão — {selectedRestaurant.name}
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  O que elogiar na equipe e o que corrigir na operação do salão
                </p>
              </div>
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                {analytics.kpis.promotersCount} promotores ·{' '}
                {analytics.kpis.detractorsInterceptedCount} detratores
              </span>
            </div>

            {analytics.experience.tagRanking.length === 0 ? (
              <p className="py-6 text-center border-t border-[#E8E6E1] dark:border-[#27272A] text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Nenhuma tag de feedback registrada ainda para{' '}
                {selectedRestaurant.name} neste filtro.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-[#E8E6E1] dark:border-[#27272A]">
                {/* Positive Strengths */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Pontos fortes elogiados</span>
                  </p>
                  {positiveTags.length === 0 ? (
                    <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                      Nenhum elogio por tag registrado neste recorte.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {positiveTags.slice(0, 5).map((item) => (
                        <div key={item.tag} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#1A1A1A] dark:text-[#F4F4F5]">
                              {item.tag}
                            </span>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {item.count}x
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                              style={{
                                width: `${Math.max(12, Math.round((item.count / maxTagCount) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Operational Friction Alerts */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#B91C1C] dark:text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Pontos de atenção na operação</span>
                  </p>
                  {alertTags.length === 0 ? (
                    <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                      Nenhum alerta operacional registrado neste recorte.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {alertTags.slice(0, 5).map((item) => (
                        <div key={item.tag} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#1A1A1A] dark:text-[#F4F4F5]">
                              {item.tag}
                            </span>
                            <span className="font-mono font-bold text-[#EA1D2C] tabular-nums">
                              {item.count}x
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#E8E6E1] dark:bg-[#27272A] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#EA1D2C] transition-all duration-300"
                              style={{
                                width: `${Math.max(12, Math.round((item.count / maxTagCount) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Section 4: Lean Table — Últimas Mesas */}
        <section
          aria-label="Últimas Mesas"
          data-testid="bi-detail-table-section"
          className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden"
        >
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E8E6E1] dark:border-[#27272A]">
            <div>
              <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Últimas Mesas
                {selectedRestaurant ? ` · ${selectedRestaurant.name}` : ''}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                {analytics.tableRows.length}{' '}
                {analytics.tableRows.length === 1
                  ? 'mesa exibida'
                  : 'mesas exibidas'}{' '}
                · atualização automática a cada 5s
              </p>
            </div>
          </div>

          {analytics.tableRows.length === 0 ? (
            <div
              data-testid="bi-table-empty"
              className="px-6 py-12 text-center space-y-2"
            >
              <p className="text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Nenhuma mesa encontrada para este filtro
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                {statusFilter === 'detractors'
                  ? 'Ótimo sinal: nenhuma mesa com avaliação detratora (≤ 3★) neste recorte.'
                  : 'Altere o filtro acima ou registre uma nova mesa no app para acompanhar ao vivo.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F]/70 text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                    <th className="py-2.5 px-4 whitespace-nowrap">Mesa</th>
                    {!isSingleRestaurantView && (
                      <th
                        data-testid="bi-col-restaurant"
                        className="py-2.5 px-4 whitespace-nowrap"
                      >
                        Restaurante
                      </th>
                    )}
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Pessoas
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      GMV Pago
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">
                      Fechamento
                    </th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">
                      Nota
                    </th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E6E1]/70 dark:divide-[#27272A]/70 text-xs">
                  {analytics.tableRows.map((row) => (
                    <tr
                      key={row.id}
                      data-testid="bi-table-row"
                      className="hover:bg-[#FAF9F6] dark:hover:bg-[#0D0D0F]/60 transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-[#EA1D2C] block leading-snug">
                          {row.tableCode}
                        </span>
                        <span className="font-mono text-[10px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                          {row.dateTimeLabel}
                        </span>
                      </td>

                      {!isSingleRestaurantView && (
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug">
                            {row.restaurantName}
                          </p>
                          <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                            {row.neighborhood}
                          </p>
                        </td>
                      )}

                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1A1A1A] dark:text-[#F4F4F5]">
                        {row.participantsCount}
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
                        <span className="font-medium text-[#1A1A1A] dark:text-[#F4F4F5] block leading-snug">
                          {row.closingTypeLabel}
                        </span>
                        {row.hasPayment && (
                          <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                            {row.paymentMethodLabel}
                          </span>
                        )}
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
                            {Number.isInteger(row.rating)
                              ? `${row.rating}★`
                              : `${formatDecimalPt(row.rating, 1)}★`}
                          </span>
                        ) : (
                          <span className="text-[#6B7280] dark:text-[#A1A1AA]">
                            —
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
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
                          {row.birthdayCourtesyApplied && (
                            <span
                              data-testid="bi-birthday-courtesy-badge"
                              className="text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                            >
                              🎂 Cortesia aplicada
                            </span>
                          )}
                        </div>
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
