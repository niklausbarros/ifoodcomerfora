import type {
  CircadianMode,
  CouponRule,
  DietaryRestriction,
  ExtractedCompanion,
  GuestSplitRow,
  OrderItem,
  OrderMetrics,
  ReturnEconomics,
  TableEconomicsSummary,
  TableGuest,
  TableReview,
  TableSplitSummary,
} from '../types/journey.ts';

export const MAX_GUESTS_PER_TABLE = 10;

export function getGuestDisplayLabel(
  guest: Pick<TableGuest, 'name' | 'isHost'>,
  index: number
): string {
  const clean = guest.name.trim();
  if (clean) return clean;
  if (guest.isHost || index === 0) return 'Você';
  return `Convidado ${index + 1}`;
}

export function getGuestDisplayLabelById(
  tableGuests: TableGuest[],
  guestId: string,
  fallbackName?: string
): string {
  const idx = tableGuests.findIndex((g) => g.id === guestId);
  if (idx >= 0) {
    return getGuestDisplayLabel(tableGuests[idx], idx);
  }
  const cleanFallback = fallbackName?.trim();
  return cleanFallback || 'Você';
}

export function buildInitialTableGuests(
  guestCount: number,
  hostRestrictions: DietaryRestriction[],
  extractedCompanions: ExtractedCompanion[] = []
): TableGuest[] {
  const safeCount = Math.max(1, Math.min(MAX_GUESTS_PER_TABLE, Math.round(guestCount) || 1));
  const list: TableGuest[] = [
    {
      id: 'host',
      name: 'Você',
      isHost: true,
      restrictions: [...hostRestrictions],
    },
  ];

  const usedNames = new Set<string>(['você', 'voce']);

  // 1. Fill seats first with real companions explicitly extracted from the user's search
  for (const companion of extractedCompanions) {
    if (list.length >= safeCount) break;
    const cleanName = companion.name.trim();
    if (!cleanName) continue;
    const key = cleanName.toLocaleLowerCase('pt-BR');
    if (usedNames.has(key)) continue;
    usedNames.add(key);

    list.push({
      id: `guest-${list.length + 1}`,
      name: cleanName,
      isHost: false,
      restrictions: [...companion.restrictions],
    });
  }

  // 2. Leave any remaining seats blank (no hardcoded fictional names)
  while (list.length < safeCount) {
    list.push({
      id: `guest-${list.length + 1}`,
      name: '',
      isHost: false,
      restrictions: [],
    });
  }

  return list;
}

export function addTableGuest(tableGuests: TableGuest[]): TableGuest[] {
  if (tableGuests.length >= MAX_GUESTS_PER_TABLE) return tableGuests;

  // Generate unique guest id
  let nextNum = tableGuests.length + 1;
  const usedIds = new Set(tableGuests.map((g) => g.id));
  while (usedIds.has(`guest-${nextNum}`)) {
    nextNum += 1;
  }

  return [
    ...tableGuests,
    {
      id: `guest-${nextNum}`,
      name: '',
      isHost: false,
      restrictions: [],
    },
  ];
}

export function removeLastIdleGuest(
  tableGuests: TableGuest[],
  orderItems: OrderItem[]
): { guests: TableGuest[]; removed: TableGuest | null; blockedByOrders: boolean } {
  if (tableGuests.length <= 1) {
    return { guests: tableGuests, removed: null, blockedByOrders: false };
  }

  const guestsWithOrders = new Set(
    orderItems.filter((o) => !o.sharedWithTable).map((o) => o.orderedByGuestId)
  );

  // Walk backwards from last non-host guest to find one without individual orders
  for (let i = tableGuests.length - 1; i >= 1; i--) {
    const candidate = tableGuests[i];
    if (!guestsWithOrders.has(candidate.id)) {
      const next = [...tableGuests.slice(0, i), ...tableGuests.slice(i + 1)];
      return { guests: next, removed: candidate, blockedByOrders: false };
    }
  }

  return { guests: tableGuests, removed: null, blockedByOrders: true };
}

export function getGuestInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function buildTableInviteUrl(reservationCode: string, origin?: string): string {
  const base =
    origin && origin.startsWith('http')
      ? origin.replace(/\/$/, '')
      : typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin.replace(/\/$/, '')
        : 'https://comerfora.ifood.com.br';
  return `${base}/?mesa=${encodeURIComponent(reservationCode)}`;
}

export function calculateTableSplit(
  orderItems: OrderItem[],
  tableGuests: TableGuest[]
): TableSplitSummary {
  const guests: TableGuest[] =
    tableGuests.length > 0
      ? tableGuests
      : [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];

  const guestCount = guests.length;
  let tableTotal = 0;
  let sharedTotal = 0;

  const individualTotals = new Map<string, number>();
  const individualCounts = new Map<string, number>();
  for (const g of guests) {
    individualTotals.set(g.id, 0);
    individualCounts.set(g.id, 0);
  }

  let sharedItemsCount = 0;
  for (const item of orderItems) {
    const lineTotal = item.price * item.quantity;
    tableTotal += lineTotal;

    if (item.sharedWithTable && guestCount > 1) {
      sharedTotal += lineTotal;
      sharedItemsCount += item.quantity;
    } else {
      const targetId = individualTotals.has(item.orderedByGuestId)
        ? item.orderedByGuestId
        : guests[0].id;
      individualTotals.set(targetId, (individualTotals.get(targetId) ?? 0) + lineTotal);
      individualCounts.set(targetId, (individualCounts.get(targetId) ?? 0) + item.quantity);
    }
  }

  const sharedPerGuest = guestCount > 0 ? Number((sharedTotal / guestCount).toFixed(2)) : 0;

  const byGuest: GuestSplitRow[] = guests.map((g, idx) => {
    const individualTotal = Number((individualTotals.get(g.id) ?? 0).toFixed(2));
    const sharedPortion = guestCount > 1 ? sharedPerGuest : 0;
    return {
      guestId: g.id,
      name: getGuestDisplayLabel(g, idx),
      isHost: g.isHost,
      individualTotal,
      sharedPortion,
      totalShare: Number((individualTotal + sharedPortion).toFixed(2)),
      itemsCount: (individualCounts.get(g.id) ?? 0) + (sharedItemsCount > 0 ? sharedItemsCount : 0),
    };
  });

  return {
    tableTotal: Number(tableTotal.toFixed(2)),
    sharedTotal: Number(sharedTotal.toFixed(2)),
    sharedPerGuest,
    byGuest,
  };
}

export function calculateOrderMetrics(orderItems: OrderItem[]): OrderMetrics {
  let baseTicket = 0;
  let aiUpsellAmount = 0;
  let totalItems = 0;
  let aiItemCount = 0;
  let mainDishCount = 0;

  for (const item of orderItems) {
    const lineTotal = item.price * item.quantity;
    totalItems += item.quantity;
    if (item.category === 'Prato' || item.category === 'Destaque') {
      mainDishCount += item.quantity;
    }
    if (item.viaUpsellIA) {
      aiUpsellAmount += lineTotal;
      aiItemCount += item.quantity;
    } else {
      baseTicket += lineTotal;
    }
  }

  const finalTicket = baseTicket + aiUpsellAmount;
  const aiUpsellPercent =
    baseTicket > 0
      ? Math.round((aiUpsellAmount / baseTicket) * 100)
      : aiUpsellAmount > 0
        ? 100
        : 0;

  return {
    baseTicket,
    aiUpsellAmount,
    finalTicket,
    aiUpsellPercent,
    totalItems,
    aiItemCount,
    mainDishCount,
  };
}

/**
 * Deterministic coupon business rule protecting restaurant margin:
 * - Promotor (rating 4-5): <=80 -> 10% (cap 20), 81..180 -> 12% (cap 35), >180 -> 15% (cap 55)
 * - Detrator (rating 1-3): <=80 -> 15% (cap 20), 81..180 -> 20% (cap 40), >180 -> 25% (cap 65)
 */
export function calculateCouponRule(finalSpent: number, rating: number): CouponRule {
  const safeSpent = Math.max(0, finalSpent);
  const isPromoter = rating >= 4;

  if (isPromoter) {
    if (safeSpent <= 80) {
      return {
        discountPercent: 10,
        maxCap: 20,
        tierLabel: 'Fidelidade (até R$ 80)',
        tipo: 'fidelizacao',
      };
    }
    if (safeSpent <= 180) {
      return {
        discountPercent: 12,
        maxCap: 35,
        tierLabel: 'Fidelidade (R$ 81 a R$ 180)',
        tipo: 'fidelizacao',
      };
    }
    return {
      discountPercent: 15,
      maxCap: 55,
      tierLabel: 'Fidelidade Premium (> R$ 180)',
      tipo: 'fidelizacao',
    };
  }

  if (safeSpent <= 80) {
    return {
      discountPercent: 15,
      maxCap: 20,
      tierLabel: 'Recuperação (até R$ 80)',
      tipo: 'recuperacao',
    };
  }
  if (safeSpent <= 180) {
    return {
      discountPercent: 20,
      maxCap: 40,
      tierLabel: 'Recuperação (R$ 81 a R$ 180)',
      tipo: 'recuperacao',
    };
  }
  return {
    discountPercent: 25,
    maxCap: 65,
    tierLabel: 'Recuperação Prioritária (> R$ 180)',
    tipo: 'recuperacao',
  };
}

export function calculateReturnEconomics(
  finalSpent: number,
  rule: Pick<CouponRule, 'discountPercent' | 'maxCap'>
): ReturnEconomics {
  const spentToday = Math.max(0, Number(finalSpent.toFixed(2)));
  const rawDiscount = (spentToday * rule.discountPercent) / 100;
  const expectedDiscountOnReturn = Number(
    Math.min(rule.maxCap, rawDiscount).toFixed(2)
  );
  const estimatedIncrementalReturn = Number(
    Math.max(0, spentToday - expectedDiscountOnReturn).toFixed(2)
  );

  return {
    spentToday,
    discountPercent: rule.discountPercent,
    maxCouponCost: rule.maxCap,
    expectedDiscountOnReturn,
    estimatedIncrementalReturn,
  };
}

export function calculateTableEconomicsSummary(
  reviews: TableReview[]
): TableEconomicsSummary {
  let totalPaidAmount = 0;
  let totalMaxDiscountCap = 0;
  let totalEstimatedIncrementalRevenue = 0;
  let promoterCount = 0;
  let detractorCount = 0;

  for (const review of reviews) {
    totalPaidAmount += Math.max(0, Number(review.paidAmount) || 0);
    totalMaxDiscountCap += Math.max(0, Number(review.maxDiscountCap) || 0);
    totalEstimatedIncrementalRevenue += Math.max(
      0,
      Number(review.estimatedIncrementalRevenue) || 0
    );
    if (review.isDetractor) {
      detractorCount += 1;
    } else {
      promoterCount += 1;
    }
  }

  return {
    totalPaidAmount: Number(totalPaidAmount.toFixed(2)),
    totalMaxDiscountCap: Number(totalMaxDiscountCap.toFixed(2)),
    totalEstimatedIncrementalRevenue: Number(
      totalEstimatedIncrementalRevenue.toFixed(2)
    ),
    promoterCount,
    detractorCount,
  };
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getCircadianModeFromHour(hour: number): CircadianMode {
  return hour >= 6 && hour < 18 ? 'day' : 'night';
}

export function generateReservationCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `IFD-${num}`;
}

export function generateCouponCode(prefix: string): string {
  const clean =
    prefix
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z]/g, '')
      .slice(0, 6) || 'VOLTE';
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${clean}${suffix}`;
}
