import type { ParsedLiveTable } from '../services/tableSync.ts';
import type {
  TablePaymentRecord,
  VisitHistoryRecord,
} from '../types/journey.ts';
import {
  calculateBirthdayBenefitSummary,
  calculateCouponRule,
  calculateReturnEconomics,
  calculateTableSplit,
  computeTablePaymentStatus,
  computeTableTransparencyAndBirthdayCheckout,
  getPaymentMethodLabel,
} from './metrics.ts';

export type BiTableFilter = 'all' | 'paid' | 'detractors';

export type BiTableClosingType =
  | 'divided'
  | 'full_single'
  | 'mixed_remaining'
  | 'solo';

export const BI_TABLE_CLOSING_LABELS: Record<BiTableClosingType, string> = {
  divided: 'Conta Dividida (Individual)',
  full_single: '1 Pagou a Mesa Toda',
  mixed_remaining: 'Misto (Cobriu Restante)',
  solo: 'Mesa Solo',
};

export interface BiRestaurantOption {
  key: string;
  name: string;
  neighborhood: string;
  tablesCount: number;
}

export interface BiDatasetFilterResult {
  tables: ParsedLiveTable[];
  history: VisitHistoryRecord[];
  statusCounts: {
    all: number;
    paid: number;
    detractors: number;
  };
}

export interface BiTableSummaryRow {
  id: string;
  tableCode: string;
  restaurantKey: string;
  restaurantName: string;
  neighborhood: string;
  participantsCount: number;
  grossConsumption: number;
  birthdayDiscountAmount: number;
  netPaidGmv: number;
  hasPayment: boolean;
  statusCategory: 'settled' | 'partial' | 'open';
  statusBadge: string;
  closingType: BiTableClosingType | null;
  closingTypeLabel: string;
  paymentMethodLabel: string;
  birthdayCourtesyApplied: boolean;
  rating: number | null;
  reviewsCount: number;
  isDetractor: boolean;
  timestampMs: number;
  dateTimeLabel: string;
}

export interface BiMixSlice {
  key: string;
  label: string;
  count: number;
  amount: number;
  percent: number;
  color: string;
}

export interface BiRatingBucket {
  stars: number;
  count: number;
  percent: number;
}

export interface BiTagStat {
  tag: string;
  count: number;
  sentiment: 'positive' | 'alert';
}

export interface BiTopEntityStat {
  key: string;
  name: string;
  subtitle: string;
  gmv: number;
  tablesCount: number;
  avgRating: number | null;
  sharePercent: number;
}

export interface BiDetailRow {
  id: string;
  tableCode: string;
  restaurantName: string;
  neighborhood: string;
  participantsCount: number;
  tableTotal: number;
  grossConsumption: number;
  birthdayDiscountAmount: number;
  netPaidGmv: number;
  paidAmount: number;
  hasPayment: boolean;
  statusCategory: 'settled' | 'partial' | 'open';
  statusBadge: string;
  paymentStatusLabel: string;
  paymentMethodLabel: string;
  paymentScopeLabel: string;
  closingType: BiTableClosingType | null;
  closingTypeLabel: string;
  birthdayCourtesyApplied: boolean;
  evaluatorName: string;
  rating: number | null;
  isDetractor: boolean;
  tags: string[];
  couponCode: string;
  discountPercent: number;
  maxDiscountCap: number;
  estimatedIncrementalRevenue: number;
  timestampMs: number;
  dateTimeLabel: string;
}

export interface BiAnalyticsResult {
  kpis: {
    gmvTotal: number;
    gmvNetPaid: number;
    grossConsumptionTotal: number;
    openPendingAmount: number;
    totalBirthdayCourtesiesAmount: number;
    totalBirthdayCourtesiesCount: number;
    totalTablesCount: number;
    paidTablesCount: number;
    avgTicketPerTable: number;
    avgTicketPerPerson: number;
    totalParticipants: number;
    totalOrganicGuestsPulled: number;
    plgAvgParticipantsPerTable: number;
    plgOrganicGuestsPerBooking: number;
    avgRating: number | null;
    totalReviewsCount: number;
    detractorsInterceptedCount: number;
    promotersCount: number;
    totalMaxCouponCost: number;
    totalEstimatedIncrementalRevenue: number;
    projectedRoiMultiple: number;
  };
  paymentMix: {
    totalPaymentsCount: number;
    totalPaymentsAmount: number;
    totalClassifiedTablesCount: number;
    byMethod: BiMixSlice[];
    byTableClosing: BiMixSlice[];
    byScope: BiMixSlice[];
    birthdayCourtesies: {
      count: number;
      amount: number;
    };
  };
  marginLever: {
    totalCommandRevenue: number;
    sommelierAiRevenue: number;
    drinksDessertsRevenue: number;
    combinedLeverRevenue: number;
    combinedLeverPercent: number;
    sommelierAiPercent: number;
    drinksDessertsOnlyRevenue: number;
    mainDishesRevenue: number;
    totalItemsCount: number;
    leverItemsCount: number;
  };
  experience: {
    ratingDistribution: BiRatingBucket[];
    tagRanking: BiTagStat[];
  };
  topRestaurants: BiTopEntityStat[];
  topNeighborhoods: BiTopEntityStat[];
  rows: BiDetailRow[];
  tableRows: BiTableSummaryRow[];
}

const ALERT_TAG_NORMALIZED = new Set([
  'muito barulho',
  'demorou muito',
  'demora',
  'barulho',
  'atendimento ruim',
  'comida fria',
  'caro demais',
]);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function getBiRestaurantKey(restaurantName: string): string {
  return normalizeText(restaurantName || 'restaurante');
}

function isTableConsideredPaid(table: ParsedLiveTable): boolean {
  if (table.tablePayments.length > 0) return true;
  if (table.tableReviews.length > 0) {
    const split = calculateTableSplit(table.tableItems, table.guests);
    if (split.tableTotal > 0) return true;
  }
  return false;
}

function tableHasDetractor(
  table: ParsedLiveTable,
  detractorHistoryCodes: Set<string>
): boolean {
  if (table.tableReviews.some((r) => r.isDetractor || r.rating <= 3)) {
    return true;
  }
  const codeUpper = table.reservation.code.trim().toUpperCase();
  return codeUpper.length > 0 && detractorHistoryCodes.has(codeUpper);
}

/**
 * Extracts all distinct restaurants present in Firebase tables/history for the BI header <select>.
 */
export function extractBiRestaurantOptions(
  tables: ParsedLiveTable[],
  history: VisitHistoryRecord[]
): BiRestaurantOption[] {
  const map = new Map<
    string,
    {
      name: string;
      neighborhood: string;
      tableCodes: Set<string>;
    }
  >();

  for (const table of tables) {
    const name = table.reservation.restaurantName.trim();
    if (!name) continue;
    const key = getBiRestaurantKey(name);
    const codeUpper = table.reservation.code.trim().toUpperCase();
    const existing = map.get(key) ?? {
      name,
      neighborhood: table.reservation.neighborhood || 'São Paulo',
      tableCodes: new Set<string>(),
    };
    if (codeUpper) existing.tableCodes.add(codeUpper);
    map.set(key, existing);
  }

  for (const visit of history) {
    const name = visit.restaurantName?.trim();
    if (!name) continue;
    const key = getBiRestaurantKey(name);
    const codeUpper = (
      visit.reservationCode?.trim() || `HIST-${visit.id.slice(-4).toUpperCase()}`
    ).toUpperCase();
    const existing = map.get(key) ?? {
      name,
      neighborhood: visit.neighborhood || 'São Paulo',
      tableCodes: new Set<string>(),
    };
    existing.tableCodes.add(codeUpper);
    map.set(key, existing);
  }

  return Array.from(map.entries())
    .map(([key, entry]) => ({
      key,
      name: entry.name,
      neighborhood: entry.neighborhood,
      tablesCount: Math.max(1, entry.tableCodes.size),
    }))
    .sort((a, b) => b.tablesCount - a.tablesCount || a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * Filters raw BI tables & history by restaurant scope and status filter BEFORE analytics
 * so all KPIs, charts, rankings/tags, table rows, and CSV exports stay 100% synchronized.
 */
export function filterBiDataset(
  tables: ParsedLiveTable[],
  history: VisitHistoryRecord[],
  options: {
    restaurantKey: string;
    statusFilter: BiTableFilter;
  }
): BiDatasetFilterResult {
  const { restaurantKey, statusFilter } = options;

  const scopedTables =
    restaurantKey === 'all'
      ? tables
      : tables.filter(
          (t) => getBiRestaurantKey(t.reservation.restaurantName) === restaurantKey
        );

  const scopedHistory =
    restaurantKey === 'all'
      ? history
      : history.filter(
          (v) => getBiRestaurantKey(v.restaurantName) === restaurantKey
        );

  const scopedTableCodes = new Set(
    scopedTables.map((t) => t.reservation.code.trim().toUpperCase())
  );

  // Orphan history visits (tables not in /mesas)
  const orphanHistoryByCode = new Map<string, VisitHistoryRecord[]>();
  const detractorHistoryCodes = new Set<string>();
  for (const visit of scopedHistory) {
    const codeUpper = (
      visit.reservationCode?.trim() || `HIST-${visit.id.slice(-4).toUpperCase()}`
    ).toUpperCase();
    if (visit.rating <= 3) {
      detractorHistoryCodes.add(codeUpper);
    }
    if (!scopedTableCodes.has(codeUpper)) {
      const arr = orphanHistoryByCode.get(codeUpper) ?? [];
      arr.push(visit);
      orphanHistoryByCode.set(codeUpper, arr);
    }
  }

  const paidTables = scopedTables.filter((t) => isTableConsideredPaid(t));
  const detractorTables = scopedTables.filter((t) =>
    tableHasDetractor(t, detractorHistoryCodes)
  );

  let orphanPaidCount = 0;
  let orphanDetractorCount = 0;
  for (const visits of orphanHistoryByCode.values()) {
    if (visits.some((v) => v.finalTicket > 0)) orphanPaidCount += 1;
    if (visits.some((v) => v.rating <= 3)) orphanDetractorCount += 1;
  }

  const statusCounts = {
    all: scopedTables.length + orphanHistoryByCode.size,
    paid: paidTables.length + orphanPaidCount,
    detractors: detractorTables.length + orphanDetractorCount,
  };

  if (statusFilter === 'paid') {
    const paidCodes = new Set(
      paidTables.map((t) => t.reservation.code.trim().toUpperCase())
    );
    const filteredHistory = scopedHistory.filter((v) => {
      const codeUpper = (
        v.reservationCode?.trim() || `HIST-${v.id.slice(-4).toUpperCase()}`
      ).toUpperCase();
      if (scopedTableCodes.has(codeUpper)) {
        return paidCodes.has(codeUpper);
      }
      return v.finalTicket > 0;
    });
    return {
      tables: paidTables,
      history: filteredHistory,
      statusCounts,
    };
  }

  if (statusFilter === 'detractors') {
    const detractorCodes = new Set(
      detractorTables.map((t) => t.reservation.code.trim().toUpperCase())
    );
    const filteredHistory = scopedHistory.filter((v) => {
      const codeUpper = (
        v.reservationCode?.trim() || `HIST-${v.id.slice(-4).toUpperCase()}`
      ).toUpperCase();
      if (scopedTableCodes.has(codeUpper)) {
        return detractorCodes.has(codeUpper) && v.rating <= 3;
      }
      return v.rating <= 3;
    });
    return {
      tables: detractorTables,
      history: filteredHistory,
      statusCounts,
    };
  }

  return {
    tables: scopedTables,
    history: scopedHistory,
    statusCounts,
  };
}

export function classifyTagSentiment(tag: string): 'positive' | 'alert' {
  const norm = normalizeText(tag);
  if (
    ALERT_TAG_NORMALIZED.has(norm) ||
    norm.includes('demor') ||
    norm.includes('barulh') ||
    norm.includes('ruim') ||
    norm.includes('frio') ||
    norm.includes('fria') ||
    norm.includes('erro')
  ) {
    return 'alert';
  }
  return 'positive';
}

/**
 * Classifies a paid table into 1 of 4 mutually exclusive closing behaviors:
 * - 'solo': 1-person table (guestsCount <= 1 or scope === 'solo')
 * - 'mixed_remaining': table with 'remaining' payment (or legacy mix of 'individual' + 'full')
 * - 'full_single': 2+ person table closed with a single 'full' payment
 * - 'divided': 2+ person table where payments were individual (including birthday_courtesy/excess)
 */
export function classifyTableClosingBehavior(
  guestsCount: number,
  payments: TablePaymentRecord[]
): BiTableClosingType {
  if (guestsCount <= 1 || payments.some((p) => p.scope === 'solo')) {
    return 'solo';
  }
  const hasRemaining = payments.some((p) => p.scope === 'remaining');
  const hasFull = payments.some((p) => p.scope === 'full');
  const hasIndividual = payments.some((p) => p.scope === 'individual');

  if (hasRemaining || (hasFull && hasIndividual)) {
    return 'mixed_remaining';
  }
  if (hasFull) {
    return 'full_single';
  }
  return 'divided';
}

function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function formatDateTimeBr(ms: number, fallbackDate?: string): string {
  if (Number.isFinite(ms) && ms > 0) {
    const d = new Date(ms);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${min}`;
  }
  return fallbackDate?.trim() || 'Recente';
}

function parseIsoOrFallbackMs(iso?: string, fallbackMs = 0): number {
  if (iso) {
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackMs;
}

function computeNormalizedSlicePercents(counts: number[]): number[] {
  const total = counts.reduce((sum, c) => sum + c, 0);
  if (total <= 0) return counts.map(() => 0);

  const exact = counts.map((c) => (c / total) * 100);
  const floors = exact.map((e) => Math.floor(e));
  let remainder = 100 - floors.reduce((sum, f) => sum + f, 0);

  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e), count: counts[i] }))
    .sort((a, b) => b.frac - a.frac || b.count - a.count || a.i - b.i);

  for (const item of order) {
    if (remainder <= 0) break;
    if (item.count > 0) {
      floors[item.i] += 1;
      remainder -= 1;
    }
  }
  return floors;
}

interface NormalizedReviewRecord {
  key: string;
  tableCode: string;
  restaurantName: string;
  neighborhood: string;
  guestName: string;
  rating: number;
  isDetractor: boolean;
  tags: string[];
  couponCode: string;
  discountPercent: number;
  maxDiscountCap: number;
  estimatedIncrementalRevenue: number;
  createdAtMs: number;
  dateLabel: string;
}

/**
 * Computes deduplicated real-time GMV, PLG, Sommelier margin lever, CRM ROI,
 * payment mix (real financial Pix vs Card + mutually exclusive table closing behavior),
 * birthday courtesies, experience thermometer, top rankings, and detail rows.
 */
export function computeBiAnalytics(
  tables: ParsedLiveTable[],
  history: VisitHistoryRecord[]
): BiAnalyticsResult {
  let gmvTotal = 0;
  let grossConsumptionTotal = 0;
  let openPendingAmount = 0;
  let totalBirthdayCourtesiesAmount = 0;
  let totalBirthdayCourtesiesCount = 0;
  let paidTablesCount = 0;
  let paidTablesParticipants = 0;
  let totalParticipants = 0;

  // Real financial payment method accumulators (strictly credit_card | pix with amount > 0)
  let pixCount = 0;
  let pixAmount = 0;
  let cardCount = 0;
  let cardAmount = 0;

  // Mutually exclusive table closing behavior accumulators (1 bucket per paid table)
  const closingCounts: Record<BiTableClosingType, number> = {
    divided: 0,
    full_single: 0,
    mixed_remaining: 0,
    solo: 0,
  };
  const closingAmounts: Record<BiTableClosingType, number> = {
    divided: 0,
    full_single: 0,
    mixed_remaining: 0,
    solo: 0,
  };

  // Sommelier Digital / high-margin lever accumulators
  let totalCommandRevenue = 0;
  let sommelierAiRevenue = 0;
  let drinksDessertsRevenue = 0;
  let combinedLeverRevenue = 0;
  let totalItemsCount = 0;
  let leverItemsCount = 0;

  // Entity accumulators
  const restaurantAgg = new Map<
    string,
    {
      name: string;
      neighborhood: string;
      gmv: number;
      tablesCount: number;
      ratingSum: number;
      ratingCount: number;
    }
  >();
  const neighborhoodAgg = new Map<
    string,
    {
      name: string;
      gmv: number;
      tablesCount: number;
      ratingSum: number;
      ratingCount: number;
    }
  >();

  const seenTableCodes = new Set<string>();
  const seenReviewKeys = new Set<string>();
  const allReviews: NormalizedReviewRecord[] = [];
  const rows: BiDetailRow[] = [];
  const tableRows: BiTableSummaryRow[] = [];

  for (const table of tables) {
    const code = table.reservation.code.trim();
    const codeUpper = code.toUpperCase();
    seenTableCodes.add(codeUpper);

    const guestsCount = Math.max(
      1,
      table.guests.length || table.reservation.guests || 1
    );
    totalParticipants += guestsCount;

    const split = calculateTableSplit(table.tableItems, table.guests);
    const birthdaySummary = calculateBirthdayBenefitSummary({
      isBirthdayReservation: table.reservation.isBirthdayReservation,
      restaurantBirthdayEligible: Boolean(table.restaurant.birthdayFreeFor8),
      birthdayMaxCap:
        table.reservation.birthdayMaxCap ?? table.restaurant.birthdayMaxCap,
      tableGuests: table.guests,
      split,
    });
    const paymentStatus = computeTablePaymentStatus(
      table.tablePayments,
      table.guests,
      split,
      birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : undefined
    );
    const transparency = computeTableTransparencyAndBirthdayCheckout({
      tableGuests: table.guests,
      split,
      paymentStatus,
      birthdaySummary,
      activeGuestId: table.guests[0]?.id ?? 'host',
      isBirthdayReservation: table.reservation.isBirthdayReservation,
      birthdayHostName: table.reservation.birthdayHostName,
    });

    const grossConsumption = roundMoney(split.tableTotal);
    const itemsTotal = roundMoney(
      birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : split.tableTotal
    );

    const isTableSettledByCoherence =
      paymentStatus.isFullySettled ||
      (table.tablePayments.length > 0 && transparency.pendingRows.length === 0);

    const birthdayCourtesyApplied =
      table.tablePayments.some(
        (p) =>
          p.method === 'birthday_courtesy' ||
          p.scope === 'birthday_courtesy' ||
          p.scope === 'birthday_excess'
      ) ||
      (birthdaySummary.isGoalReached &&
        birthdaySummary.discountAmount > 0 &&
        isTableSettledByCoherence);

    const birthdayDiscountAmount = birthdayCourtesyApplied
      ? roundMoney(birthdaySummary.discountAmount)
      : 0;

    if (birthdayCourtesyApplied) {
      totalBirthdayCourtesiesCount += 1;
      totalBirthdayCourtesiesAmount = roundMoney(
        totalBirthdayCourtesiesAmount + birthdayDiscountAmount
      );
    }

    // Sommelier & high-margin items from this table's comanda
    for (const item of table.tableItems) {
      const qty = Math.max(0, item.quantity);
      const lineTotal = roundMoney(item.price * qty);
      if (qty <= 0 || lineTotal <= 0) continue;

      totalCommandRevenue += lineTotal;
      totalItemsCount += qty;

      const isAi = Boolean(item.viaUpsellIA);
      const isDrinkOrDessert =
        item.category === 'Bebida' || item.category === 'Sobremesa';
      if (isAi) sommelierAiRevenue += lineTotal;
      if (isDrinkOrDessert) drinksDessertsRevenue += lineTotal;
      if (isAi || isDrinkOrDessert) {
        combinedLeverRevenue += lineTotal;
        leverItemsCount += qty;
      }
    }

    // Deduplicated payment calculation for this table (zero double-counting!)
    const hasConfirmedPayments = table.tablePayments.length > 0;
    let tableSettledAmount = 0;
    const effectivePayments: TablePaymentRecord[] = [];

    if (hasConfirmedPayments) {
      if (paymentStatus.fullPayment) {
        const fp = paymentStatus.fullPayment;
        const priorIndivs = table.tablePayments.filter(
          (p) => p.scope !== 'full' && p.payerGuestId !== fp.payerGuestId
        );
        const seenPayers = new Set<string>();
        for (const p of priorIndivs) {
          if (seenPayers.has(p.payerGuestId)) continue;
          seenPayers.add(p.payerGuestId);
          effectivePayments.push(p);
        }
        effectivePayments.push(fp);
      } else {
        const seenPayers = new Set<string>();
        for (const p of table.tablePayments) {
          if (seenPayers.has(p.payerGuestId)) continue;
          seenPayers.add(p.payerGuestId);
          effectivePayments.push(p);
        }
      }

      const rawSum = effectivePayments.reduce(
        (s, p) => s + Math.max(0, Number(p.amount) || 0),
        0
      );
      tableSettledAmount =
        itemsTotal > 0 ? roundMoney(Math.min(rawSum, itemsTotal)) : roundMoney(rawSum);

      // Strictly count real financial transactions (credit_card | pix with amount > 0)
      for (const p of effectivePayments) {
        if (
          (p.method === 'pix' || p.method === 'credit_card') &&
          p.amount > 0
        ) {
          if (p.method === 'pix') {
            pixCount += 1;
            pixAmount += p.amount;
          } else {
            cardCount += 1;
            cardAmount += p.amount;
          }
        }
      }
    }

    // Real GMV contribution: confirmed payments if present, otherwise completed legacy table total
    const isCompletedWithoutPayments =
      !hasConfirmedPayments && itemsTotal > 0 && table.tableReviews.length > 0;
    const countsAsPaidTable = hasConfirmedPayments || isCompletedWithoutPayments;
    const tableGmv = hasConfirmedPayments
      ? tableSettledAmount
      : isCompletedWithoutPayments
        ? itemsTotal
        : 0;

    let closingType: BiTableClosingType | null = null;
    if (hasConfirmedPayments) {
      closingType = classifyTableClosingBehavior(guestsCount, effectivePayments);
      closingCounts[closingType] += 1;
      closingAmounts[closingType] = roundMoney(
        closingAmounts[closingType] + tableGmv
      );
    }

    if (countsAsPaidTable && tableGmv > 0) {
      gmvTotal += tableGmv;
      grossConsumptionTotal += grossConsumption > 0 ? grossConsumption : tableGmv;
      paidTablesCount += 1;
      paidTablesParticipants += guestsCount;
    }

    const tableOpenAmount =
      isTableSettledByCoherence || isCompletedWithoutPayments
        ? 0
        : Math.max(0, roundMoney(itemsTotal - tableSettledAmount));
    openPendingAmount = roundMoney(openPendingAmount + tableOpenAmount);

    // Coherent table status badge & method/closing labels
    const realFinancialMethods = Array.from(
      new Set(
        effectivePayments
          .filter((p) => (p.method === 'pix' || p.method === 'credit_card') && p.amount > 0)
          .map((p) => getPaymentMethodLabel(p.method))
      )
    );
    const allMethods = Array.from(
      new Set(effectivePayments.map((p) => getPaymentMethodLabel(p.method)))
    );

    let statusCategory: 'settled' | 'partial' | 'open' = 'open';
    let statusBadge = '⚪ Em aberto';
    let paymentStatusLabel = '⚪ Em aberto';
    let paymentMethodLabel = '—';
    let closingTypeLabel = closingType ? BI_TABLE_CLOSING_LABELS[closingType] : 'Em aberto';

    if (isTableSettledByCoherence) {
      statusCategory = 'settled';
      statusBadge = '🟢 Quitado 100%';
      paymentMethodLabel =
        realFinancialMethods.join(' + ') || allMethods.join(' + ') || 'Confirmado';
      paymentStatusLabel = `🟢 Quitado 100%`;
    } else if (hasConfirmedPayments) {
      statusCategory = 'partial';
      const paidCnt = transparency.paidPayingGuestsCount;
      const totalCnt = Math.max(paidCnt, transparency.payingGuestsCount);
      statusBadge = `🟡 Parcial (${paidCnt}/${totalCnt} pagos)`;
      paymentMethodLabel =
        realFinancialMethods.join(' + ') || allMethods.join(' + ') || 'Parcial';
      paymentStatusLabel = statusBadge;
    } else if (isCompletedWithoutPayments) {
      statusCategory = 'settled';
      statusBadge = '🟢 Quitado 100%';
      paymentStatusLabel = '🟢 Quitado 100%';
      paymentMethodLabel = 'Balcão/Legado';
      closingType = guestsCount <= 1 ? 'solo' : 'divided';
      closingTypeLabel = BI_TABLE_CLOSING_LABELS[closingType];
    }

    const paymentScopeLabel = closingTypeLabel;

    // Aggregate restaurant & neighborhood metrics (keyed by normalized name so ranking & dropdown match 1:1)
    const restKey = getBiRestaurantKey(table.reservation.restaurantName);
    const restEntry = restaurantAgg.get(restKey) ?? {
      name: table.reservation.restaurantName,
      neighborhood: table.reservation.neighborhood,
      gmv: 0,
      tablesCount: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
    restEntry.gmv += tableGmv;
    restEntry.tablesCount += 1;
    restaurantAgg.set(restKey, restEntry);

    const hoodName = table.reservation.neighborhood || 'São Paulo';
    const hoodEntry = neighborhoodAgg.get(hoodName) ?? {
      name: hoodName,
      gmv: 0,
      tablesCount: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
    hoodEntry.gmv += tableGmv;
    hoodEntry.tablesCount += 1;
    neighborhoodAgg.set(hoodName, hoodEntry);

    const latestPaymentMs = table.tablePayments.reduce(
      (max, p) => Math.max(max, parseIsoOrFallbackMs(p.paidAt, 0)),
      0
    );

    if (table.tableReviews.length > 0) {
      for (const rev of table.tableReviews) {
        const revKey = `${codeUpper}|${rev.couponCode.trim().toUpperCase()}`;
        const revGuestKey = `${codeUpper}|GUEST:${normalizeText(rev.guestName)}`;
        seenReviewKeys.add(revKey);
        seenReviewKeys.add(revGuestKey);

        const createdMs = parseIsoOrFallbackMs(
          rev.createdAt,
          latestPaymentMs || table.updatedAt
        );
        allReviews.push({
          key: revKey,
          tableCode: code,
          restaurantName: table.reservation.restaurantName,
          neighborhood: hoodName,
          guestName: rev.guestName,
          rating: rev.rating,
          isDetractor: rev.isDetractor || rev.rating <= 3,
          tags: rev.tags,
          couponCode: rev.couponCode,
          discountPercent: rev.discountPercent,
          maxDiscountCap: rev.maxDiscountCap,
          estimatedIncrementalRevenue: rev.estimatedIncrementalRevenue,
          createdAtMs: createdMs,
          dateLabel: formatDateTimeBr(createdMs, table.reservation.dateLabel),
        });

        restEntry.ratingSum += rev.rating;
        restEntry.ratingCount += 1;
        hoodEntry.ratingSum += rev.rating;
        hoodEntry.ratingCount += 1;

        rows.push({
          id: `${code}-${rev.guestId}-${rev.couponCode}`,
          tableCode: code,
          restaurantName: table.reservation.restaurantName,
          neighborhood: hoodName,
          participantsCount: guestsCount,
          tableTotal: itemsTotal > 0 ? itemsTotal : tableGmv,
          grossConsumption: grossConsumption > 0 ? grossConsumption : tableGmv,
          birthdayDiscountAmount,
          netPaidGmv: tableGmv,
          paidAmount: hasConfirmedPayments ? tableSettledAmount : rev.paidAmount,
          hasPayment: countsAsPaidTable,
          statusCategory,
          statusBadge,
          paymentStatusLabel,
          paymentMethodLabel,
          paymentScopeLabel,
          closingType,
          closingTypeLabel,
          birthdayCourtesyApplied,
          evaluatorName: rev.guestName,
          rating: rev.rating,
          isDetractor: rev.isDetractor || rev.rating <= 3,
          tags: rev.tags,
          couponCode: rev.couponCode,
          discountPercent: rev.discountPercent,
          maxDiscountCap: rev.maxDiscountCap,
          estimatedIncrementalRevenue: rev.estimatedIncrementalRevenue,
          timestampMs: createdMs,
          dateTimeLabel: formatDateTimeBr(createdMs, table.reservation.dateLabel),
        });
      }
    } else {
      const rowMs = latestPaymentMs || table.updatedAt || 0;
      rows.push({
        id: `${code}-open`,
        tableCode: code,
        restaurantName: table.reservation.restaurantName,
        neighborhood: hoodName,
        participantsCount: guestsCount,
        tableTotal: itemsTotal > 0 ? itemsTotal : tableGmv,
        grossConsumption: grossConsumption > 0 ? grossConsumption : tableGmv,
        birthdayDiscountAmount,
        netPaidGmv: tableGmv,
        paidAmount: tableSettledAmount,
        hasPayment: countsAsPaidTable,
        statusCategory,
        statusBadge,
        paymentStatusLabel,
        paymentMethodLabel,
        paymentScopeLabel,
        closingType,
        closingTypeLabel,
        birthdayCourtesyApplied,
        evaluatorName: '—',
        rating: null,
        isDetractor: false,
        tags: [],
        couponCode: '—',
        discountPercent: 0,
        maxDiscountCap: 0,
        estimatedIncrementalRevenue: 0,
        timestampMs: rowMs,
        dateTimeLabel: formatDateTimeBr(rowMs, table.reservation.dateLabel),
      });
    }

    // Build 1 clean summary row per table for the lean "Últimas Mesas" table
    const tableReviewLatestMs = table.tableReviews.reduce(
      (max, r) => Math.max(max, parseIsoOrFallbackMs(r.createdAt, 0)),
      0
    );
    const summaryMs = Math.max(latestPaymentMs, tableReviewLatestMs, table.updatedAt || 0);
    const tableAvgRating =
      table.tableReviews.length > 0
        ? Math.round(
            (table.tableReviews.reduce((s, r) => s + r.rating, 0) /
              table.tableReviews.length) *
              10
          ) / 10
        : null;
    const tableIsDetractor = table.tableReviews.some(
      (r) => r.isDetractor || r.rating <= 3
    );
    tableRows.push({
      id: `table-${code}`,
      tableCode: code,
      restaurantKey: restKey,
      restaurantName: table.reservation.restaurantName,
      neighborhood: hoodName,
      participantsCount: guestsCount,
      grossConsumption: grossConsumption > 0 ? grossConsumption : tableGmv,
      birthdayDiscountAmount,
      netPaidGmv: tableGmv,
      hasPayment: countsAsPaidTable,
      statusCategory,
      statusBadge,
      closingType,
      closingTypeLabel,
      paymentMethodLabel,
      birthdayCourtesyApplied,
      rating: tableAvgRating,
      reviewsCount: table.tableReviews.length,
      isDetractor: tableIsDetractor,
      timestampMs: summaryMs,
      dateTimeLabel: formatDateTimeBr(summaryMs, table.reservation.dateLabel),
    });
  }

  // Merge orphan `/historico` visits that were not already captured via `/mesas`
  const orphanTableCodesCountedForGmv = new Set<string>();
  for (const visit of history) {
    const code = visit.reservationCode?.trim() || `HIST-${visit.id.slice(-4).toUpperCase()}`;
    const codeUpper = code.toUpperCase();
    const couponUpper = (visit.couponCode || '').trim().toUpperCase();
    const revKey = couponUpper ? `${codeUpper}|${couponUpper}` : '';
    const revGuestKey = `${codeUpper}|GUEST:${normalizeText(visit.guestName || 'Você')}`;

    if (
      (revKey && seenReviewKeys.has(revKey)) ||
      (seenTableCodes.has(codeUpper) && seenReviewKeys.has(revGuestKey))
    ) {
      continue;
    }

    if (revKey) seenReviewKeys.add(revKey);
    seenReviewKeys.add(revGuestKey);

    const createdMs = parseIsoOrFallbackMs(visit.createdAt, 0);
    const basisSpent = visit.finalTicket > 0 ? visit.finalTicket : 100;
    const rule = calculateCouponRule(basisSpent, visit.rating);
    const resolvedDiscount =
      visit.discountPercent > 0 ? visit.discountPercent : rule.discountPercent;
    const maxCap = visit.maxCap > 0 ? visit.maxCap : rule.maxCap;
    const economics = calculateReturnEconomics(basisSpent, {
      discountPercent: resolvedDiscount,
      maxCap,
    });
    const estIncremental = economics.estimatedIncrementalReturn;
    const isDetractor = visit.rating <= 3;

    allReviews.push({
      key: revKey || visit.id,
      tableCode: code,
      restaurantName: visit.restaurantName,
      neighborhood: visit.neighborhood || 'São Paulo',
      guestName: visit.guestName || 'Você',
      rating: visit.rating,
      isDetractor,
      tags: visit.feedbackTags ?? [],
      couponCode: visit.couponCode || '—',
      discountPercent: visit.discountPercent || rule.discountPercent,
      maxDiscountCap: maxCap,
      estimatedIncrementalRevenue: estIncremental,
      createdAtMs: createdMs,
      dateLabel: visit.date || formatDateTimeBr(createdMs),
    });

    if (!seenTableCodes.has(codeUpper) && !orphanTableCodesCountedForGmv.has(codeUpper)) {
      orphanTableCodesCountedForGmv.add(codeUpper);
      totalParticipants += 1;
      if (visit.finalTicket > 0) {
        gmvTotal += visit.finalTicket;
        grossConsumptionTotal += visit.finalTicket;
        paidTablesCount += 1;
        paidTablesParticipants += 1;

        const restKey = getBiRestaurantKey(visit.restaurantName);
        const restEntry = restaurantAgg.get(restKey) ?? {
          name: visit.restaurantName,
          neighborhood: visit.neighborhood || 'São Paulo',
          gmv: 0,
          tablesCount: 0,
          ratingSum: 0,
          ratingCount: 0,
        };
        restEntry.gmv += visit.finalTicket;
        restEntry.tablesCount += 1;
        restEntry.ratingSum += visit.rating;
        restEntry.ratingCount += 1;
        restaurantAgg.set(restKey, restEntry);

        const hoodName = visit.neighborhood || 'São Paulo';
        const hoodEntry = neighborhoodAgg.get(hoodName) ?? {
          name: hoodName,
          gmv: 0,
          tablesCount: 0,
          ratingSum: 0,
          ratingCount: 0,
        };
        hoodEntry.gmv += visit.finalTicket;
        hoodEntry.tablesCount += 1;
        hoodEntry.ratingSum += visit.rating;
        hoodEntry.ratingCount += 1;
        neighborhoodAgg.set(hoodName, hoodEntry);
      }

      if (visit.finalTicket > 0 && visit.aiUpsellAmount > 0 && tables.length === 0) {
        totalCommandRevenue += visit.finalTicket;
        sommelierAiRevenue += visit.aiUpsellAmount;
        combinedLeverRevenue += visit.aiUpsellAmount;
      }
    }

    const histPaid = visit.finalTicket > 0;
    const histBadge = histPaid ? '🟢 Quitado 100%' : '⚪ Em aberto';
    rows.push({
      id: `hist-${visit.id}`,
      tableCode: code,
      restaurantName: visit.restaurantName,
      neighborhood: visit.neighborhood || 'São Paulo',
      participantsCount: 1,
      tableTotal: roundMoney(visit.finalTicket),
      grossConsumption: roundMoney(visit.finalTicket),
      birthdayDiscountAmount: 0,
      netPaidGmv: roundMoney(visit.finalTicket),
      paidAmount: roundMoney(visit.finalTicket),
      hasPayment: histPaid,
      statusCategory: histPaid ? 'settled' : 'open',
      statusBadge: histBadge,
      paymentStatusLabel: histBadge,
      paymentMethodLabel: 'Histórico',
      paymentScopeLabel: BI_TABLE_CLOSING_LABELS.solo,
      closingType: histPaid ? 'solo' : null,
      closingTypeLabel: histPaid ? BI_TABLE_CLOSING_LABELS.solo : 'Em aberto',
      birthdayCourtesyApplied: false,
      evaluatorName: visit.guestName || 'Você',
      rating: visit.rating,
      isDetractor,
      tags: visit.feedbackTags ?? [],
      couponCode: visit.couponCode || '—',
      discountPercent: visit.discountPercent || rule.discountPercent,
      maxDiscountCap: maxCap,
      estimatedIncrementalRevenue: estIncremental,
      timestampMs: createdMs,
      dateTimeLabel: visit.date || formatDateTimeBr(createdMs),
    });

    if (!seenTableCodes.has(codeUpper)) {
      tableRows.push({
        id: `table-hist-${visit.id}`,
        tableCode: code,
        restaurantKey: getBiRestaurantKey(visit.restaurantName),
        restaurantName: visit.restaurantName,
        neighborhood: visit.neighborhood || 'São Paulo',
        participantsCount: 1,
        grossConsumption: roundMoney(visit.finalTicket),
        birthdayDiscountAmount: 0,
        netPaidGmv: roundMoney(visit.finalTicket),
        hasPayment: histPaid,
        statusCategory: histPaid ? 'settled' : 'open',
        statusBadge: histBadge,
        closingType: histPaid ? 'solo' : null,
        closingTypeLabel: histPaid ? BI_TABLE_CLOSING_LABELS.solo : 'Em aberto',
        paymentMethodLabel: 'Histórico',
        birthdayCourtesyApplied: false,
        rating: visit.rating,
        reviewsCount: 1,
        isDetractor,
        timestampMs: createdMs,
        dateTimeLabel: visit.date || formatDateTimeBr(createdMs),
      });
    }
  }

  // Final KPI calculations
  const totalTablesCount =
    tables.length + orphanTableCodesCountedForGmv.size;
  const gmvRounded = roundMoney(gmvTotal);
  const grossRounded = roundMoney(grossConsumptionTotal);
  const avgTicketPerTable =
    paidTablesCount > 0 ? roundMoney(gmvRounded / paidTablesCount) : 0;
  const avgTicketPerPerson =
    paidTablesParticipants > 0
      ? roundMoney(gmvRounded / paidTablesParticipants)
      : totalParticipants > 0
        ? roundMoney(gmvRounded / totalParticipants)
        : 0;
  const plgAvgParticipantsPerTable =
    totalTablesCount > 0
      ? Math.round((totalParticipants / totalTablesCount) * 100) / 100
      : 0;
  const plgOrganicGuestsPerBooking = Math.max(
    0,
    Math.round((plgAvgParticipantsPerTable - 1) * 100) / 100
  );
  const totalOrganicGuestsPulled = Math.max(0, totalParticipants - totalTablesCount);

  // Reviews, ratings, detractors, tags, CRM ROI
  const totalReviewsCount = allReviews.length;
  let ratingSum = 0;
  let detractorsInterceptedCount = 0;
  let promotersCount = 0;
  let totalMaxCouponCost = 0;
  let totalEstimatedIncrementalRevenue = 0;

  const starCounts = new Map<number, number>([
    [5, 0],
    [4, 0],
    [3, 0],
    [2, 0],
    [1, 0],
  ]);
  const tagCounts = new Map<string, number>();

  for (const r of allReviews) {
    ratingSum += r.rating;
    const clampedStar = Math.max(1, Math.min(5, Math.round(r.rating)));
    starCounts.set(clampedStar, (starCounts.get(clampedStar) ?? 0) + 1);

    if (r.isDetractor) {
      detractorsInterceptedCount += 1;
    } else {
      promotersCount += 1;
    }

    totalMaxCouponCost += r.maxDiscountCap;
    totalEstimatedIncrementalRevenue += r.estimatedIncrementalRevenue;

    for (const rawTag of r.tags) {
      const clean = rawTag.trim();
      if (!clean) continue;
      tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
    }
  }

  const avgRating =
    totalReviewsCount > 0
      ? Math.round((ratingSum / totalReviewsCount) * 10) / 10
      : null;
  const maxCostRounded = roundMoney(totalMaxCouponCost);
  const incRevRounded = roundMoney(totalEstimatedIncrementalRevenue);
  const projectedRoiMultiple =
    maxCostRounded > 0
      ? Math.round((incRevRounded / maxCostRounded) * 10) / 10
      : 0;

  // Real financial payment method mix (Pix vs Cartão, strictly amount > 0)
  const totalPaymentsCount = pixCount + cardCount;
  const totalPaymentsAmount = roundMoney(pixAmount + cardAmount);
  const methodPcts = computeNormalizedSlicePercents([pixCount, cardCount]);

  const byMethod: BiMixSlice[] = [
    {
      key: 'pix',
      label: 'Pix',
      count: pixCount,
      amount: roundMoney(pixAmount),
      percent: methodPcts[0],
      color: '#10B981',
    },
    {
      key: 'credit_card',
      label: 'Cartão de Crédito',
      count: cardCount,
      amount: roundMoney(cardAmount),
      percent: methodPcts[1],
      color: '#EA1D2C',
    },
  ];

  // Mutually exclusive 4-category table closing behavior (1 category per paid table)
  const closingKeys: BiTableClosingType[] = [
    'divided',
    'full_single',
    'mixed_remaining',
    'solo',
  ];
  const closingColors: Record<BiTableClosingType, string> = {
    divided: '#3B82F6',
    full_single: '#EA1D2C',
    mixed_remaining: '#F59E0B',
    solo: '#8B5CF6',
  };
  const closingCountList = closingKeys.map((k) => closingCounts[k]);
  const totalClassifiedTablesCount = closingCountList.reduce((s, c) => s + c, 0);
  const closingPcts = computeNormalizedSlicePercents(closingCountList);

  const byTableClosing: BiMixSlice[] = closingKeys.map((key, idx) => ({
    key,
    label: BI_TABLE_CLOSING_LABELS[key],
    count: closingCounts[key],
    amount: roundMoney(closingAmounts[key]),
    percent: closingPcts[idx],
    color: closingColors[key],
  }));

  // Sommelier margin lever
  const cmdTotalRounded = roundMoney(totalCommandRevenue);
  const aiRevRounded = roundMoney(sommelierAiRevenue);
  const drinksDessertsRounded = roundMoney(drinksDessertsRevenue);
  const combinedLeverRounded = roundMoney(combinedLeverRevenue);
  const drinksDessertsOnlyRevenue = roundMoney(
    Math.max(0, combinedLeverRounded - aiRevRounded)
  );
  const mainDishesRevenue = roundMoney(
    Math.max(0, cmdTotalRounded - combinedLeverRounded)
  );
  const combinedLeverPercent =
    cmdTotalRounded > 0
      ? Math.round((combinedLeverRounded / cmdTotalRounded) * 1000) / 10
      : 0;
  const sommelierAiPercent =
    cmdTotalRounded > 0
      ? Math.round((aiRevRounded / cmdTotalRounded) * 1000) / 10
      : 0;

  // Rating distribution (5★ -> 1★)
  const ratingDistribution: BiRatingBucket[] = [5, 4, 3, 2, 1].map((stars) => {
    const count = starCounts.get(stars) ?? 0;
    return {
      stars,
      count,
      percent:
        totalReviewsCount > 0
          ? Math.round((count / totalReviewsCount) * 100)
          : 0,
    };
  });

  // Tag ranking
  const tagRanking: BiTagStat[] = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({
      tag,
      count,
      sentiment: classifyTagSentiment(tag),
    }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  // Top Restaurants & Top Neighborhoods
  const maxRestGmv = Math.max(
    1,
    ...Array.from(restaurantAgg.values()).map((r) => r.gmv)
  );
  const topRestaurants: BiTopEntityStat[] = Array.from(restaurantAgg.entries())
    .map(([key, r]) => ({
      key,
      name: r.name,
      subtitle: r.neighborhood,
      gmv: roundMoney(r.gmv),
      tablesCount: r.tablesCount,
      avgRating:
        r.ratingCount > 0
          ? Math.round((r.ratingSum / r.ratingCount) * 10) / 10
          : null,
      sharePercent: r.gmv > 0 ? Math.round((r.gmv / maxRestGmv) * 100) : 0,
    }))
    .sort((a, b) => b.gmv - a.gmv || b.tablesCount - a.tablesCount)
    .slice(0, 6);

  const maxHoodGmv = Math.max(
    1,
    ...Array.from(neighborhoodAgg.values()).map((h) => h.gmv)
  );
  const topNeighborhoods: BiTopEntityStat[] = Array.from(
    neighborhoodAgg.entries()
  )
    .map(([key, h]) => ({
      key,
      name: h.name,
      subtitle: `${h.tablesCount} ${h.tablesCount === 1 ? 'mesa' : 'mesas'}`,
      gmv: roundMoney(h.gmv),
      tablesCount: h.tablesCount,
      avgRating:
        h.ratingCount > 0
          ? Math.round((h.ratingSum / h.ratingCount) * 10) / 10
          : null,
      sharePercent: h.gmv > 0 ? Math.round((h.gmv / maxHoodGmv) * 100) : 0,
    }))
    .sort((a, b) => b.gmv - a.gmv || b.tablesCount - a.tablesCount)
    .slice(0, 6);

  // Sort detail rows & table summary rows newest first
  rows.sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return b.tableCode.localeCompare(a.tableCode);
  });
  tableRows.sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return b.tableCode.localeCompare(a.tableCode);
  });

  return {
    kpis: {
      gmvTotal: gmvRounded,
      gmvNetPaid: gmvRounded,
      grossConsumptionTotal: grossRounded,
      openPendingAmount: roundMoney(openPendingAmount),
      totalBirthdayCourtesiesAmount: roundMoney(totalBirthdayCourtesiesAmount),
      totalBirthdayCourtesiesCount,
      totalTablesCount,
      paidTablesCount,
      avgTicketPerTable,
      avgTicketPerPerson,
      totalParticipants,
      totalOrganicGuestsPulled,
      plgAvgParticipantsPerTable,
      plgOrganicGuestsPerBooking,
      avgRating,
      totalReviewsCount,
      detractorsInterceptedCount,
      promotersCount,
      totalMaxCouponCost: maxCostRounded,
      totalEstimatedIncrementalRevenue: incRevRounded,
      projectedRoiMultiple,
    },
    paymentMix: {
      totalPaymentsCount,
      totalPaymentsAmount,
      totalClassifiedTablesCount,
      byMethod,
      byTableClosing,
      byScope: byTableClosing,
      birthdayCourtesies: {
        count: totalBirthdayCourtesiesCount,
        amount: roundMoney(totalBirthdayCourtesiesAmount),
      },
    },
    marginLever: {
      totalCommandRevenue: cmdTotalRounded,
      sommelierAiRevenue: aiRevRounded,
      drinksDessertsRevenue: drinksDessertsRounded,
      combinedLeverRevenue: combinedLeverRounded,
      combinedLeverPercent,
      sommelierAiPercent,
      drinksDessertsOnlyRevenue,
      mainDishesRevenue,
      totalItemsCount,
      leverItemsCount,
    },
    experience: {
      ratingDistribution,
      tagRanking,
    },
    topRestaurants,
    topNeighborhoods,
    rows,
    tableRows,
  };
}

export function filterBiDetailRows(
  rows: BiDetailRow[],
  filter: BiTableFilter
): BiDetailRow[] {
  if (filter === 'paid') {
    return rows.filter((r) => r.hasPayment);
  }
  if (filter === 'detractors') {
    return rows.filter((r) => r.isDetractor);
  }
  return rows;
}

function escapeCsvField(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatCsvDecimal(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2).replace('.', ',');
}

/**
 * Generates an Excel-friendly Portuguese CSV encoded with UTF-8 BOM (\uFEFF)
 * and semicolon (;) column separators including closing behavior, gross/courtesy/net GMV, and status.
 */
export function buildBiCsvContent(rows: BiDetailRow[]): string {
  const headers = [
    'Código da Mesa',
    'Restaurante',
    'Bairro',
    'Participantes',
    'Tipo_Fechamento_Mesa',
    'Consumo_Bruto',
    'Desconto_Aniversario',
    'GMV_Liquido_Pago',
    'Status_Pagamento',
    'Método Pagamento',
    'Avaliador',
    'Nota',
    'Classificação CRM',
    'Tags',
    'Cupom Gerado',
    'Desconto (%)',
    'Custo Máx. Cupom (R$)',
    'Retorno Estimado (R$)',
    'Data/Hora',
  ];

  const lines = [headers.map(escapeCsvField).join(';')];

  for (const row of rows) {
    const crmLabel =
      row.rating === null
        ? 'Sem avaliação'
        : row.isDetractor
          ? 'Detrator (Recuperação)'
          : 'Promotor (Fidelização)';

    lines.push(
      [
        row.tableCode,
        row.restaurantName,
        row.neighborhood,
        row.participantsCount,
        row.closingTypeLabel,
        formatCsvDecimal(row.grossConsumption),
        formatCsvDecimal(row.birthdayDiscountAmount),
        formatCsvDecimal(row.netPaidGmv),
        row.statusBadge,
        row.paymentMethodLabel,
        row.evaluatorName,
        row.rating !== null ? row.rating : '—',
        crmLabel,
        row.tags.join(' | '),
        row.couponCode,
        row.discountPercent > 0 ? row.discountPercent : 0,
        formatCsvDecimal(row.maxDiscountCap),
        formatCsvDecimal(row.estimatedIncrementalRevenue),
        row.dateTimeLabel,
      ]
        .map(escapeCsvField)
        .join(';')
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function downloadBiCsv(
  rows: BiDetailRow[],
  filename = 'ifood-comer-fora-bi.csv'
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const csv = buildBiCsvContent(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
