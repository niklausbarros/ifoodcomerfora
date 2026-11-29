import type { ParsedLiveTable } from '../services/tableSync.ts';
import type { VisitHistoryRecord } from '../types/journey.ts';
import {
  calculateBirthdayBenefitSummary,
  calculateCouponRule,
  calculateReturnEconomics,
  calculateTableSplit,
  computeTablePaymentStatus,
  getPaymentMethodLabel,
} from './metrics.ts';

export type BiTableFilter = 'all' | 'paid' | 'detractors';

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
  paidAmount: number;
  hasPayment: boolean;
  paymentStatusLabel: string;
  paymentMethodLabel: string;
  paymentScopeLabel: string;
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
    totalTablesCount: number;
    paidTablesCount: number;
    avgTicketPerTable: number;
    avgTicketPerPerson: number;
    totalParticipants: number;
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
    byMethod: BiMixSlice[];
    byScope: BiMixSlice[];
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
 * payment mix, experience thermometer, top rankings, and detail rows from
 * Firebase RTDB tables (`/mesas`) and visit history (`/historico`).
 */
export function computeBiAnalytics(
  tables: ParsedLiveTable[],
  history: VisitHistoryRecord[]
): BiAnalyticsResult {
  let gmvTotal = 0;
  let paidTablesCount = 0;
  let paidTablesParticipants = 0;
  let totalParticipants = 0;

  // Payment mix accumulators (deduplicated per table)
  let pixCount = 0;
  let pixAmount = 0;
  let cardCount = 0;
  let cardAmount = 0;
  let individualCount = 0;
  let individualAmount = 0;
  let fullCount = 0;
  let fullAmount = 0;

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
    const itemsTotal = roundMoney(
      birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : split.tableTotal
    );
    const birthdayCourtesyApplied =
      table.tablePayments.some((p) => p.method === 'birthday_courtesy') ||
      (birthdaySummary.isGoalReached &&
        birthdaySummary.discountAmount > 0 &&
        paymentStatus.isFullySettled);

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
    const effectivePayments = [] as typeof table.tablePayments;

    if (hasConfirmedPayments) {
      if (paymentStatus.fullPayment) {
        const fp = paymentStatus.fullPayment;
        // Include only prior individual payments from other guests + the single full payment
        const priorIndivs = table.tablePayments.filter(
          (p) => p.scope === 'individual' && p.payerGuestId !== fp.payerGuestId
        );
        const seenIndivPayers = new Set<string>();
        for (const p of priorIndivs) {
          if (seenIndivPayers.has(p.payerGuestId)) continue;
          seenIndivPayers.add(p.payerGuestId);
          effectivePayments.push(p);
        }
        effectivePayments.push(fp);
        const rawSum = effectivePayments.reduce((s, p) => s + p.amount, 0);
        // Never double-count above real table total when items are present
        tableSettledAmount =
          itemsTotal > 0 ? roundMoney(Math.min(rawSum, itemsTotal)) : roundMoney(rawSum);
      } else {
        const seenIndivPayers = new Set<string>();
        for (const p of table.tablePayments) {
          if (seenIndivPayers.has(p.payerGuestId)) continue;
          seenIndivPayers.add(p.payerGuestId);
          effectivePayments.push(p);
        }
        const rawSum = effectivePayments.reduce((s, p) => s + p.amount, 0);
        tableSettledAmount =
          itemsTotal > 0 ? roundMoney(Math.min(rawSum, itemsTotal)) : roundMoney(rawSum);
      }

      for (const p of effectivePayments) {
        if (p.method === 'birthday_courtesy') {
          // Valid R$ 0,00 settlement — do not inflate GMV or credit card counts
          continue;
        }
        if (p.method === 'pix') {
          pixCount += 1;
          pixAmount += p.amount;
        } else {
          cardCount += 1;
          cardAmount += p.amount;
        }
        if (p.scope === 'full') {
          fullCount += 1;
          fullAmount += p.amount;
        } else {
          individualCount += 1;
          individualAmount += p.amount;
        }
      }
    }

    // Real GMV contribution: confirmed payments if present, otherwise completed legacy table total (never double-counted!)
    const isCompletedWithoutPayments =
      !hasConfirmedPayments && itemsTotal > 0 && table.tableReviews.length > 0;
    const countsAsPaidTable = hasConfirmedPayments || isCompletedWithoutPayments;
    const tableGmv = hasConfirmedPayments
      ? tableSettledAmount
      : isCompletedWithoutPayments
        ? itemsTotal
        : 0;

    if (countsAsPaidTable && tableGmv > 0) {
      gmvTotal += tableGmv;
      paidTablesCount += 1;
      paidTablesParticipants += guestsCount;
    }

    // Payment display status for table rows
    let paymentStatusLabel = 'Aguardando pagamento';
    let paymentMethodLabel = '—';
    let paymentScopeLabel = '—';

    if (paymentStatus.fullPayment) {
      const mLabel = getPaymentMethodLabel(paymentStatus.fullPayment.method);
      paymentStatusLabel = `Quitada (${mLabel})`;
      paymentMethodLabel = mLabel;
      paymentScopeLabel = 'Conta toda';
    } else if (paymentStatus.isFullySettled) {
      const methods = Array.from(
        new Set(effectivePayments.map((p) => getPaymentMethodLabel(p.method)))
      );
      paymentMethodLabel = methods.join(' + ') || 'Confirmado';
      paymentStatusLabel = `Quitada (${paymentMethodLabel})`;
      paymentScopeLabel = 'Individual';
    } else if (paymentStatus.isPartiallyPaid) {
      const methods = Array.from(
        new Set(effectivePayments.map((p) => getPaymentMethodLabel(p.method)))
      );
      paymentMethodLabel = methods.join(' + ') || 'Parcial';
      paymentStatusLabel = `Parcial (${paymentMethodLabel})`;
      paymentScopeLabel = 'Individual';
    } else if (isCompletedWithoutPayments) {
      paymentStatusLabel = 'Finalizada (legado)';
      paymentMethodLabel = 'Balcão/Legado';
      paymentScopeLabel = guestsCount > 1 ? 'Mesa' : 'Individual';
    }

    // Aggregate restaurant & neighborhood metrics
    const restKey = table.restaurant.id || table.reservation.restaurantName;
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
          paidAmount: hasConfirmedPayments ? tableSettledAmount : rev.paidAmount,
          hasPayment: countsAsPaidTable,
          paymentStatusLabel,
          paymentMethodLabel,
          paymentScopeLabel,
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
        paidAmount: tableSettledAmount,
        hasPayment: countsAsPaidTable,
        paymentStatusLabel,
        paymentMethodLabel,
        paymentScopeLabel,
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

    // If this table code wasn't in `/mesas` at all, count its real ticket once (no double-counting!)
    if (!seenTableCodes.has(codeUpper) && !orphanTableCodesCountedForGmv.has(codeUpper)) {
      orphanTableCodesCountedForGmv.add(codeUpper);
      totalParticipants += 1;
      if (visit.finalTicket > 0) {
        gmvTotal += visit.finalTicket;
        paidTablesCount += 1;
        paidTablesParticipants += 1;

        const restKey = visit.restaurantId || visit.restaurantName;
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

    rows.push({
      id: `hist-${visit.id}`,
      tableCode: code,
      restaurantName: visit.restaurantName,
      neighborhood: visit.neighborhood || 'São Paulo',
      participantsCount: 1,
      tableTotal: roundMoney(visit.finalTicket),
      paidAmount: roundMoney(visit.finalTicket),
      hasPayment: visit.finalTicket > 0,
      paymentStatusLabel: visit.finalTicket > 0 ? 'Histórico finalizado' : 'Registrada',
      paymentMethodLabel: 'Histórico',
      paymentScopeLabel: 'Individual',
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
  }

  // Final KPI calculations
  const totalTablesCount =
    tables.length + orphanTableCodesCountedForGmv.size;
  const gmvRounded = roundMoney(gmvTotal);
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

  // Payment mix slices
  const totalPaymentsCount = pixCount + cardCount;
  const totalPaymentsAmount = roundMoney(pixAmount + cardAmount);
  const calcMixPct = (part: number, whole: number) =>
    whole > 0 ? Math.round((part / whole) * 100) : 0;

  const byMethod: BiMixSlice[] = [
    {
      key: 'pix',
      label: 'Pix',
      count: pixCount,
      amount: roundMoney(pixAmount),
      percent: calcMixPct(pixCount, totalPaymentsCount),
      color: '#10B981',
    },
    {
      key: 'credit_card',
      label: 'Cartão de Crédito',
      count: cardCount,
      amount: roundMoney(cardAmount),
      percent: totalPaymentsCount > 0 ? 100 - calcMixPct(pixCount, totalPaymentsCount) : 0,
      color: '#EA1D2C',
    },
  ];

  const scopeTotalCount = individualCount + fullCount;
  const byScope: BiMixSlice[] = [
    {
      key: 'full',
      label: 'Pagou a Conta Toda',
      count: fullCount,
      amount: roundMoney(fullAmount),
      percent: calcMixPct(fullCount, scopeTotalCount),
      color: '#EA1D2C',
    },
    {
      key: 'individual',
      label: 'Conta Individual',
      count: individualCount,
      amount: roundMoney(individualAmount),
      percent:
        scopeTotalCount > 0 ? 100 - calcMixPct(fullCount, scopeTotalCount) : 0,
      color: '#3B82F6',
    },
  ];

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

  // Sort detail rows newest first
  rows.sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return b.tableCode.localeCompare(a.tableCode);
  });

  return {
    kpis: {
      gmvTotal: gmvRounded,
      totalTablesCount,
      paidTablesCount,
      avgTicketPerTable,
      avgTicketPerPerson,
      totalParticipants,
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
      byMethod,
      byScope,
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
 * and semicolon (;) column separators so accents and columns open cleanly.
 */
export function buildBiCsvContent(rows: BiDetailRow[]): string {
  const headers = [
    'Código da Mesa',
    'Restaurante',
    'Bairro',
    'Participantes',
    'Total da Mesa (R$)',
    'Valor Pago (R$)',
    'Status Pagamento',
    'Método Pagamento',
    'Modalidade',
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
        formatCsvDecimal(row.tableTotal),
        formatCsvDecimal(row.paidAmount),
        row.paymentStatusLabel,
        row.paymentMethodLabel,
        row.paymentScopeLabel,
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
