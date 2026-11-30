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
  TablePaymentMethod,
  TablePaymentRecord,
  TableReview,
  TableSplitSummary,
} from '../types/journey.ts';

export const MAX_GUESTS_PER_TABLE = 10;
export const BIRTHDAY_GOAL_GUESTS = 8;
export const DEFAULT_BIRTHDAY_MAX_CAP = 120;

export function detectBirthdayIntent(query: string): boolean {
  const normalized = String(query || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(aniversario|aniversarios|aniversariante|niver|comemorar|comemoracao)\b/.test(
    normalized
  );
}

export interface BirthdayBenefitSummary {
  isActive: boolean;
  confirmedGuests: number;
  targetGuests: number;
  remainingGuests: number;
  isGoalReached: boolean;
  maxCap: number;
  hostGuestId: string;
  hostGrossShare: number;
  discountAmount: number;
  hostNetShare: number;
  netTableTotal: number;
  payingGuestsCount: number;
  payingGuestsGrossRevenue: number;
  courtesyShareOfTablePercent: number;
}

export function calculateBirthdayBenefitSummary(params: {
  isBirthdayReservation?: boolean;
  restaurantBirthdayEligible?: boolean;
  birthdayMaxCap?: number;
  tableGuests: TableGuest[];
  split: TableSplitSummary;
}): BirthdayBenefitSummary {
  const isActive = Boolean(
    params.isBirthdayReservation && params.restaurantBirthdayEligible
  );
  const confirmedGuests = Math.max(1, params.tableGuests.length);
  const remainingGuests = Math.max(0, BIRTHDAY_GOAL_GUESTS - confirmedGuests);
  const isGoalReached = isActive && confirmedGuests >= BIRTHDAY_GOAL_GUESTS;
  const maxCap =
    typeof params.birthdayMaxCap === 'number' && params.birthdayMaxCap > 0
      ? params.birthdayMaxCap
      : DEFAULT_BIRTHDAY_MAX_CAP;

  const hostGuest =
    params.tableGuests.find((g) => g.isHost) ?? params.tableGuests[0];
  const hostGuestId = hostGuest?.id ?? 'host';
  const hostRow =
    params.split.byGuest.find((r) => r.guestId === hostGuestId) ??
    params.split.byGuest.find((r) => r.isHost) ??
    params.split.byGuest[0];
  const hostGrossShare = Number(Math.max(0, hostRow?.totalShare ?? 0).toFixed(2));
  const discountAmount = isGoalReached
    ? Number(Math.min(maxCap, hostGrossShare).toFixed(2))
    : 0;
  const hostNetShare = Number(
    Math.max(0, hostGrossShare - discountAmount).toFixed(2)
  );
  const netTableTotal = Number(
    Math.max(0, params.split.tableTotal - discountAmount).toFixed(2)
  );
  const payingGuestsCount = Math.max(0, confirmedGuests - 1);
  const payingGuestsGrossRevenue = Number(
    Math.max(0, params.split.tableTotal - hostGrossShare).toFixed(2)
  );
  const courtesyShareOfTablePercent =
    params.split.tableTotal > 0 && discountAmount > 0
      ? Number(((discountAmount / params.split.tableTotal) * 100).toFixed(1))
      : 0;

  return {
    isActive,
    confirmedGuests,
    targetGuests: BIRTHDAY_GOAL_GUESTS,
    remainingGuests,
    isGoalReached,
    maxCap,
    hostGuestId,
    hostGrossShare,
    discountAmount,
    hostNetShare,
    netTableTotal,
    payingGuestsCount,
    payingGuestsGrossRevenue,
    courtesyShareOfTablePercent,
  };
}

export function formatBirthdayDayMonthInput(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function isValidBirthdayDayMonth(value: string): boolean {
  const match = value.trim().match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const day = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDayByMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= maxDayByMonth[month - 1];
}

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

function isGenericVoceName(name: string): boolean {
  const normalized = name.trim().toLocaleLowerCase('pt-BR');
  return normalized === '' || normalized === 'você' || normalized === 'voce';
}

/**
 * Perspective-aware participant display name based on the locked session guest.
 * Never shows "Você" to refer to another participant: guests see "Anfitrião" for the host.
 */
export function getDisplayGuestName(
  guest: Pick<TableGuest, 'id' | 'name' | 'isHost'>,
  lockedGuestId: string,
  index = 0,
  options?: { short?: boolean }
): string {
  const clean = guest.name.trim();
  const isSelf = guest.id === lockedGuestId;

  if (isSelf) {
    if (options?.short) {
      if (guest.isHost) {
        return isGenericVoceName(clean) ? 'Você' : clean;
      }
      return clean || `Convidado ${index + 1}`;
    }
    if (guest.isHost) {
      return isGenericVoceName(clean) ? 'Você (titular)' : `${clean} (você)`;
    }
    const baseName = clean || `Convidado ${index + 1}`;
    return `${baseName} (você)`;
  }

  // Another participant (never render "Você"!)
  if (guest.isHost) {
    return isGenericVoceName(clean) ? 'Anfitrião' : clean;
  }
  return clean || `Convidado ${index + 1}`;
}

export function getDisplayGuestInitials(
  guest: Pick<TableGuest, 'id' | 'name' | 'isHost'>,
  lockedGuestId: string
): string {
  const clean = guest.name.trim();
  if (guest.id !== lockedGuestId && guest.isHost && isGenericVoceName(clean)) {
    return 'AN';
  }
  if (guest.id === lockedGuestId && guest.isHost && isGenericVoceName(clean)) {
    return 'VO';
  }
  return getGuestInitials(clean);
}

export function getDisplayGuestNameById(
  tableGuests: TableGuest[],
  guestId: string,
  lockedGuestId: string,
  fallbackName?: string,
  options?: { short?: boolean }
): string {
  const idx = tableGuests.findIndex((g) => g.id === guestId);
  if (idx >= 0) {
    return getDisplayGuestName(tableGuests[idx], lockedGuestId, idx, options);
  }
  const cleanFallback = fallbackName?.trim() ?? '';
  if (
    guestId !== lockedGuestId &&
    (guestId === 'host' || isGenericVoceName(cleanFallback))
  ) {
    return 'Anfitrião';
  }
  if (guestId === lockedGuestId) {
    if (options?.short) {
      return isGenericVoceName(cleanFallback) ? 'Você' : cleanFallback;
    }
    return isGenericVoceName(cleanFallback)
      ? 'Você (titular)'
      : `${cleanFallback} (você)`;
  }
  return cleanFallback || 'Participante';
}

export function canEditOrderItem(
  orderItem: Pick<OrderItem, 'orderedByGuestId'>,
  lockedGuestId: string
): boolean {
  return Boolean(lockedGuestId) && orderItem.orderedByGuestId === lockedGuestId;
}

export function canModifyGuestInInviteModal(
  targetGuest: Pick<TableGuest, 'id' | 'isHost'>,
  lockedGuestId: string,
  isHostSession: boolean
): { canEditName: boolean; canEditRestrictions: boolean } {
  if (isHostSession) {
    return {
      canEditName: !targetGuest.isHost,
      canEditRestrictions: !targetGuest.isHost,
    };
  }
  return {
    canEditName: false,
    canEditRestrictions: targetGuest.id === lockedGuestId,
  };
}

export function getSelectableWelcomeGuests(
  tableGuests: TableGuest[]
): TableGuest[] {
  return tableGuests.filter((g) => !g.isHost && g.name.trim().length > 0);
}

export function isGuestClaimedByOtherSession(
  guest: Pick<TableGuest, 'id' | 'claimedBySessionId'>,
  mySessionId: string
): boolean {
  const claimer = guest.claimedBySessionId?.trim() ?? '';
  if (!claimer) return false;
  return claimer !== mySessionId.trim();
}

export function canSessionClaimGuest(
  guest: Pick<TableGuest, 'id' | 'isHost' | 'claimedBySessionId'>,
  mySessionId: string
): boolean {
  return !guest.isHost && !isGuestClaimedByOtherSession(guest, mySessionId);
}

export function buildGuestOccupiedWarningMessage(guestName: string): string {
  const cleanName = guestName.trim() || 'Este convidado';
  return `${cleanName} já está na mesa em outro aparelho — você não pode clicar neste nome. Escolha o seu nome ou toque em 'Outro nome'.`;
}


export function normalizeGuestNameKey(name: string): string {
  return String(name || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

export function deduplicateCompanionsAgainstHost(
  companions: ExtractedCompanion[],
  hostName?: string
): ExtractedCompanion[] {
  const hostKey = normalizeGuestNameKey(hostName ?? '');
  const seen = new Set<string>(['voce']);
  if (hostKey) seen.add(hostKey);

  const unique: ExtractedCompanion[] = [];
  for (const companion of companions) {
    const cleanName = companion.name.trim();
    if (!cleanName) continue;
    const key = normalizeGuestNameKey(cleanName);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push({
      ...companion,
      name: cleanName,
    });
  }
  return unique;
}

export function buildInitialTableGuests(
  guestCount: number,
  hostRestrictions: DietaryRestriction[],
  extractedCompanions: ExtractedCompanion[] = [],
  options?: {
    hostName?: string;
    isBirthdayPerson?: boolean;
  }
): TableGuest[] {
  const safeCount = Math.max(1, Math.min(MAX_GUESTS_PER_TABLE, Math.round(guestCount) || 1));
  const cleanHostName = options?.hostName?.trim() || '';
  const list: TableGuest[] = [
    {
      id: 'host',
      name: cleanHostName || 'Você',
      isHost: true,
      ...(options?.isBirthdayPerson ? { isBirthdayPerson: true } : {}),
      restrictions: [...hostRestrictions],
    },
  ];

  const dedupedCompanions = deduplicateCompanionsAgainstHost(
    extractedCompanions,
    cleanHostName
  );

  // 1. Fill seats first with real companions explicitly extracted from the user's search
  //    (excluding any duplicate matching the host/birthday person name, case-insensitive)
  for (const companion of dedupedCompanions) {
    if (list.length >= safeCount) break;
    list.push({
      id: `guest-${list.length + 1}`,
      name: companion.name,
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

export interface GuestPaymentStatusRow {
  guestId: string;
  name: string;
  paid: boolean;
  payment: TablePaymentRecord | null;
  coveredByOtherPayment: TablePaymentRecord | null;
  shareAmount: number;
}

export interface TablePaymentStatusSummary {
  fullPayment: TablePaymentRecord | null;
  paidGuestIds: string[];
  individualPaymentsByGuestId: Record<string, TablePaymentRecord>;
  ownPaymentByGuestId: Record<string, TablePaymentRecord>;
  coveredByOtherPaymentByGuestId: Record<string, TablePaymentRecord>;
  hasAnyPayment: boolean;
  totalPaidAmount: number;
  alreadyPaidByIndividuals: number;
  remainingTableAmount: number;
  isTableFullyClosed: boolean;
  isFullySettled: boolean;
  isPartiallyPaid: boolean;
  guestStatuses: GuestPaymentStatusRow[];
}

export interface GuestSessionLockState {
  isTableFullyClosed: boolean;
  isMyPartPaid: boolean;
  isMenuLockedForMe: boolean;
  hasPartialPayment: boolean;
}

/**
 * Separates per-session payment lock (`isMyPartPaid`) from table-wide closure (`isTableFullyClosed`).
 * - An individual payment locks ONLY the paying participant's session (`isMyPartPaid = true`).
 * - Other participants who have not paid yet keep Act 2 completely unlocked for individual orders.
 * - `hasPartialPayment` disables only "Dividir com a mesa" so already-paid shares cannot change retroactively.
 */
export function computeGuestSessionLockState(
  paymentStatus: TablePaymentStatusSummary,
  lockedGuestId: string
): GuestSessionLockState {
  const isTableFullyClosed = paymentStatus.isTableFullyClosed;
  const isMyPartPaid = Boolean(
    lockedGuestId &&
      (paymentStatus.paidGuestIds.includes(lockedGuestId) ||
        paymentStatus.ownPaymentByGuestId[lockedGuestId] ||
        paymentStatus.coveredByOtherPaymentByGuestId[lockedGuestId])
  );
  const isMenuLockedForMe = isTableFullyClosed || isMyPartPaid;
  const hasPartialPayment =
    !isTableFullyClosed && paymentStatus.paidGuestIds.length > 0;
  return {
    isTableFullyClosed,
    isMyPartPaid,
    isMenuLockedForMe,
    hasPartialPayment,
  };
}

export function getPaymentMethodLabel(method: TablePaymentMethod): string {
  if (method === 'birthday_courtesy') return 'Cortesia Aniversário';
  return method === 'pix' ? 'Pix' : 'Cartão';
}

export function computeTablePaymentStatus(
  tablePayments: TablePaymentRecord[],
  tableGuests: TableGuest[],
  split: TableSplitSummary,
  effectiveTableTotalOverride?: number
): TablePaymentStatusSummary {
  const guests: TableGuest[] =
    tableGuests.length > 0
      ? tableGuests
      : [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];

  const fullPayment = tablePayments.find((p) => p.scope === 'full') ?? null;
  const individualPaymentsByGuestId: Record<string, TablePaymentRecord> = {};
  const ownPaymentByGuestId: Record<string, TablePaymentRecord> = {};
  const coveredByOtherPaymentByGuestId: Record<string, TablePaymentRecord> = {};
  const paidGuestIdsSet = new Set<string>();

  for (const payment of tablePayments) {
    if (payment.payerGuestId) {
      ownPaymentByGuestId[payment.payerGuestId] = payment;
      paidGuestIdsSet.add(payment.payerGuestId);
      if (payment.scope !== 'full') {
        individualPaymentsByGuestId[payment.payerGuestId] = payment;
      }
    }

    if (Array.isArray(payment.coveredGuestIds) && payment.coveredGuestIds.length > 0) {
      for (const gid of payment.coveredGuestIds) {
        if (!gid) continue;
        paidGuestIdsSet.add(gid);
        if (gid !== payment.payerGuestId && !ownPaymentByGuestId[gid]) {
          coveredByOtherPaymentByGuestId[gid] = payment;
        }
      }
    } else if (payment.scope === 'full') {
      // Backward compatibility for legacy 'full' records without coveredGuestIds
      for (const g of guests) {
        paidGuestIdsSet.add(g.id);
        if (g.id !== payment.payerGuestId && !ownPaymentByGuestId[g.id]) {
          coveredByOtherPaymentByGuestId[g.id] = payment;
        }
      }
    }
  }

  // Ensure a guest who paid on their own is never flagged as coveredByOther
  for (const gid of Object.keys(ownPaymentByGuestId)) {
    delete coveredByOtherPaymentByGuestId[gid];
  }

  let alreadyPaidByIndividuals = 0;
  let totalPaidAmount = 0;
  const seenPaymentIds = new Set<string>();
  for (const payment of tablePayments) {
    if (seenPaymentIds.has(payment.id)) continue;
    seenPaymentIds.add(payment.id);
    const amt = Math.max(0, Number(payment.amount) || 0);
    totalPaidAmount += amt;
    if (payment.scope !== 'full') {
      alreadyPaidByIndividuals += amt;
    }
  }
  alreadyPaidByIndividuals = Number(alreadyPaidByIndividuals.toFixed(2));
  totalPaidAmount = Number(totalPaidAmount.toFixed(2));

  const guestStatuses: GuestPaymentStatusRow[] = guests.map((g, idx) => {
    const splitRow = split.byGuest.find((r) => r.guestId === g.id);
    const ownPayment = ownPaymentByGuestId[g.id] ?? null;
    const coveredBy = coveredByOtherPaymentByGuestId[g.id] ?? null;
    const paid = paidGuestIdsSet.has(g.id);
    return {
      guestId: g.id,
      name: getGuestDisplayLabel(g, idx),
      paid,
      payment: ownPayment ?? coveredBy,
      coveredByOtherPayment: coveredBy,
      shareAmount: splitRow?.totalShare ?? 0,
    };
  });

  const paidGuestIds = guestStatuses.filter((g) => g.paid).map((g) => g.guestId);
  const hasAnyPayment = tablePayments.length > 0;
  // Table is ONLY fully closed when:
  // 1) Someone paid with scope === 'full'; OR
  // 2) EVERY participant on the table (guests.every) has a recorded payment (as payerGuestId or in coveredGuestIds).
  // Guests still at R$ 0,00 without payment are "Aguardando pedido / Em aberto na mesa", NEVER settled!
  const allGuestsSettled =
    hasAnyPayment &&
    guestStatuses.length > 0 &&
    guestStatuses.every((g) => g.paid);

  const isTableFullyClosed = Boolean(fullPayment) || allGuestsSettled;
  const isFullySettled = isTableFullyClosed;
  const isPartiallyPaid =
    !isTableFullyClosed && hasAnyPayment && paidGuestIds.length > 0;

  const targetTableTotal =
    typeof effectiveTableTotalOverride === 'number' &&
    Number.isFinite(effectiveTableTotalOverride)
      ? Math.max(0, effectiveTableTotalOverride)
      : split.tableTotal;

  const remainingTableAmount = isTableFullyClosed
    ? 0
    : Math.max(
        0,
        Number((targetTableTotal - totalPaidAmount).toFixed(2))
      );

  return {
    fullPayment,
    paidGuestIds,
    individualPaymentsByGuestId,
    ownPaymentByGuestId,
    coveredByOtherPaymentByGuestId,
    hasAnyPayment,
    totalPaidAmount,
    alreadyPaidByIndividuals,
    remainingTableAmount,
    isTableFullyClosed,
    isFullySettled,
    isPartiallyPaid,
    guestStatuses,
  };
}

export interface TableTransparencyPaidRow {
  id: string;
  guestId: string;
  name: string;
  amount: number;
  method: TablePaymentMethod;
  methodLabel: string;
  scope: TablePaymentRecord['scope'];
  coveredGuestIds?: string[];
  isBirthdayCourtesy: boolean;
}

export interface TableTransparencyPendingRow {
  guestId: string;
  name: string;
  amount: number;
  isBirthdayHost: boolean;
  isCourtesyDifference?: boolean;
}

export interface TableTransparencyNotOrderedRow {
  guestId: string;
  name: string;
  isBirthdayHost: boolean;
}

export interface BirthdayHostCheckoutSummary {
  isBirthdayGoalReached: boolean;
  isCurrentUserBirthdayHost: boolean;
  hostGuestId: string;
  hostName: string;
  confirmedGuests: number;
  targetGuests: number;
  maxCap: number;
  hostIndividualTotal: number;
  courtesyAmount: number;
  hostRemainingAfterCourtesy: number;
  otherGuestsPending: TableTransparencyPendingRow[];
  otherGuestsNotOrdered: TableTransparencyNotOrderedRow[];
  allOtherGuestsPaid: boolean;
  hostSettled: boolean;
  birthdayCourtesyConfirmed: boolean;
}

export interface TableTransparencySummary {
  payingGuestsCount: number;
  paidPayingGuestsCount: number;
  allPayingGuestsSettled: boolean;
  paidRows: TableTransparencyPaidRow[];
  pendingRows: TableTransparencyPendingRow[];
  notOrderedRows: TableTransparencyNotOrderedRow[];
  birthdayCheckout: BirthdayHostCheckoutSummary;
}

/**
 * Computes real-time payment transparency ("Já pagaram", "Faltam pagar", and "Ainda não pediram")
 * plus the strict anti-fraud Birthday Host unlock state:
 * - Zero-consumption guests (R$ 0) are tracked separately in `notOrderedRows` / `otherGuestsNotOrdered`
 *   ("Ainda não pediram") and are NEVER treated as settled.
 * - Guests covered by 'full' or 'remaining' payments (via coveredGuestIds) are immediately marked settled.
 * - On an 8+ birthday table, the host's courtesy ONLY unlocks when ALL non-host guests (at least 7)
 *   have BOTH consumption > 0 AND are in `paidGuestIds`.
 */
export function computeTableTransparencyAndBirthdayCheckout(params: {
  tableGuests: TableGuest[];
  split: TableSplitSummary;
  paymentStatus: TablePaymentStatusSummary;
  birthdaySummary: BirthdayBenefitSummary;
  activeGuestId: string;
  isBirthdayReservation?: boolean;
  birthdayHostName?: string;
}): TableTransparencySummary {
  const {
    tableGuests,
    split,
    paymentStatus,
    birthdaySummary,
    activeGuestId,
    isBirthdayReservation,
    birthdayHostName,
  } = params;

  const guests: TableGuest[] =
    tableGuests.length > 0
      ? tableGuests
      : [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];

  const hostIdxRaw = guests.findIndex((g) => g.isHost);
  const hostIdx = hostIdxRaw >= 0 ? hostIdxRaw : 0;
  const hostGuest = guests[hostIdx];
  const activeGuest =
    guests.find((g) => g.id === activeGuestId) ?? hostGuest;

  const isBirthdayGoalReached = birthdaySummary.isGoalReached;
  const isCurrentUserBirthdayHost = Boolean(
    activeGuest.isHost &&
      (activeGuest.isBirthdayPerson || isBirthdayReservation)
  );

  const hostName =
    birthdayHostName?.trim() ||
    (hostGuest.name.trim() && hostGuest.name.trim().toLowerCase() !== 'você'
      ? hostGuest.name.trim()
      : getGuestDisplayLabel(hostGuest, hostIdx));

  const hostIndividualTotal = Number(
    Math.max(0, birthdaySummary.hostGrossShare).toFixed(2)
  );
  const courtesyAmount = isBirthdayGoalReached
    ? Number(Math.min(birthdaySummary.maxCap, hostIndividualTotal).toFixed(2))
    : 0;
  const hostRemainingAfterCourtesy = isBirthdayGoalReached
    ? Number(Math.max(0, hostIndividualTotal - courtesyAmount).toFixed(2))
    : hostIndividualTotal;

  const paidSet = new Set(paymentStatus.paidGuestIds);

  // Classify all non-host guests into:
  // - otherGuestsNotOrdered: R$ 0,00 (haven't ordered yet — blocks 8/8 birthday courtesy!)
  // - otherGuestsPending: consumption > 0 and not yet in paidGuestIds
  // - settled paying peer: consumption > 0 AND in paidGuestIds
  const nonHostGuests = guests
    .map((guest, idx) => ({ guest, idx }))
    .filter(({ guest }) => !guest.isHost);

  const otherGuestsPending: TableTransparencyPendingRow[] = [];
  const otherGuestsNotOrdered: TableTransparencyNotOrderedRow[] = [];
  for (const { guest, idx } of nonHostGuests) {
    const splitRow = split.byGuest.find((r) => r.guestId === guest.id);
    const owed = Number(Math.max(0, splitRow?.totalShare ?? 0).toFixed(2));
    const isPaid = paidSet.has(guest.id);
    if (owed <= 0) {
      // Strictly track zero-consumption peers so they NEVER unlock birthday courtesy prematurely
      otherGuestsNotOrdered.push({
        guestId: guest.id,
        name: getGuestDisplayLabel(guest, idx),
        isBirthdayHost: false,
      });
      continue;
    }
    if (isPaid) continue;
    otherGuestsPending.push({
      guestId: guest.id,
      name: getGuestDisplayLabel(guest, idx),
      amount: owed,
      isBirthdayHost: false,
    });
  }

  // Strict anti-fraud birthday rule: ALL non-host guests (min 7) MUST have consumption > 0 AND be paid
  const allOtherGuestsPaid = isBirthdayGoalReached
    ? nonHostGuests.length >= BIRTHDAY_GOAL_GUESTS - 1 &&
      otherGuestsNotOrdered.length === 0 &&
      otherGuestsPending.length === 0
    : otherGuestsPending.length === 0 && otherGuestsNotOrdered.length === 0;
  const hostOwnPayment = paymentStatus.ownPaymentByGuestId[hostGuest.id] ?? null;
  const hostSettled = paidSet.has(hostGuest.id);
  const birthdayCourtesyConfirmed = Boolean(
    hostOwnPayment?.method === 'birthday_courtesy' ||
      hostOwnPayment?.scope === 'birthday_courtesy' ||
      hostOwnPayment?.scope === 'birthday_excess' ||
      (isBirthdayGoalReached && allOtherGuestsPaid && hostSettled && courtesyAmount > 0)
  );

  // Build "✅ Já pagaram" rows from actual own payments (each real payment transaction shown once)
  const paidRows: TableTransparencyPaidRow[] = [];
  const seenPaymentIds = new Set<string>();
  for (let idx = 0; idx < guests.length; idx++) {
    const g = guests[idx];
    const payment = paymentStatus.ownPaymentByGuestId[g.id];
    if (!payment || seenPaymentIds.has(payment.id)) continue;
    seenPaymentIds.add(payment.id);
    paidRows.push({
      id: payment.id,
      guestId: g.id,
      name: getGuestDisplayLabel(g, idx),
      amount: payment.amount,
      method: payment.method,
      methodLabel: getPaymentMethodLabel(payment.method),
      scope: payment.scope,
      coveredGuestIds: payment.coveredGuestIds,
      isBirthdayCourtesy:
        payment.method === 'birthday_courtesy' ||
        payment.scope === 'birthday_courtesy',
    });
  }

  // Build "⏳ Faltam pagar" rows (strictly consumption > 0 and not yet settled)
  const pendingRows: TableTransparencyPendingRow[] = [];
  if (!isBirthdayGoalReached) {
    if (!hostSettled && hostIndividualTotal > 0) {
      pendingRows.push({
        guestId: hostGuest.id,
        name: getGuestDisplayLabel(hostGuest, hostIdx),
        amount: hostIndividualTotal,
        isBirthdayHost: Boolean(hostGuest.isBirthdayPerson || isBirthdayReservation),
      });
    }
    pendingRows.push(...otherGuestsPending);
  } else {
    pendingRows.push(...otherGuestsPending);
    // Once all other paying guests settled, if birthday host exceeded the cap (> R$ 120),
    // list only the remaining difference for transparency until host settles it
    if (allOtherGuestsPaid && !hostSettled && hostRemainingAfterCourtesy > 0) {
      pendingRows.push({
        guestId: hostGuest.id,
        name: hostName,
        amount: hostRemainingAfterCourtesy,
        isBirthdayHost: true,
        isCourtesyDifference: true,
      });
    }
  }

  // Build "⏳ Ainda não pediram" rows (guests with R$ 0,00 not settled by a full payment)
  const notOrderedRows: TableTransparencyNotOrderedRow[] = [];
  if (!paymentStatus.isTableFullyClosed) {
    if (!isBirthdayGoalReached && !hostSettled && hostIndividualTotal <= 0) {
      notOrderedRows.push({
        guestId: hostGuest.id,
        name: getGuestDisplayLabel(hostGuest, hostIdx),
        isBirthdayHost: Boolean(hostGuest.isBirthdayPerson || isBirthdayReservation),
      });
    }
    for (const row of otherGuestsNotOrdered) {
      if (!paidSet.has(row.guestId)) {
        notOrderedRows.push(row);
      }
    }
  }

  // Paying counters
  let payingGuestsCount: number;
  let paidPayingGuestsCount: number;
  let allPayingGuestsSettled: boolean;

  if (isBirthdayGoalReached) {
    // On an 8+ birthday table, all non-host guests (7+) must consume > 0 and pay
    payingGuestsCount = nonHostGuests.length;
    paidPayingGuestsCount = nonHostGuests.filter(({ guest }) => {
      const row = split.byGuest.find((r) => r.guestId === guest.id);
      return (row?.totalShare ?? 0) > 0 && paidSet.has(guest.id);
    }).length;
    allPayingGuestsSettled = allOtherGuestsPaid && pendingRows.length === 0;
  } else {
    const payingCandidates = guests
      .map((guest, idx) => ({ guest, idx }))
      .filter(({ guest }) => {
        const row = split.byGuest.find((r) => r.guestId === guest.id);
        return (row?.totalShare ?? 0) > 0 || paidSet.has(guest.id);
      });
    payingGuestsCount = payingCandidates.length;
    paidPayingGuestsCount = payingCandidates.filter(({ guest }) =>
      paidSet.has(guest.id)
    ).length;
    allPayingGuestsSettled =
      paymentStatus.isTableFullyClosed ||
      (payingGuestsCount > 0 &&
        paidPayingGuestsCount >= payingGuestsCount &&
        pendingRows.length === 0 &&
        notOrderedRows.length === 0);
  }

  return {
    payingGuestsCount,
    paidPayingGuestsCount,
    allPayingGuestsSettled,
    paidRows,
    pendingRows,
    notOrderedRows,
    birthdayCheckout: {
      isBirthdayGoalReached,
      isCurrentUserBirthdayHost,
      hostGuestId: hostGuest.id,
      hostName,
      confirmedGuests: birthdaySummary.confirmedGuests,
      targetGuests: birthdaySummary.targetGuests,
      maxCap: birthdaySummary.maxCap,
      hostIndividualTotal,
      courtesyAmount,
      hostRemainingAfterCourtesy,
      otherGuestsPending,
      otherGuestsNotOrdered,
      allOtherGuestsPaid,
      hostSettled,
      birthdayCourtesyConfirmed,
    },
  };
}

export type Act3PaymentUiMode =
  | 'covered_by_other'
  | 'own_paid'
  | 'birthday_host_waiting'
  | 'birthday_host_courtesy'
  | 'birthday_host_excess'
  | 'zero_consumption'
  | 'solo_direct'
  | 'last_remaining_payer'
  | 'group_choice_full'
  | 'group_choice_remaining';

export interface Act3PaymentCoherence {
  lockedGuestId: string;
  myGrossShare: number;
  myRemainingAmount: number;
  paidGuestIds: string[];
  hasAnyPayment: boolean;
  pendingPayers: TableTransparencyPendingRow[];
  otherPendingPayers: TableTransparencyPendingRow[];
  otherPendingTotal: number;
  remainingTablePayableAmount: number;
  ownPayment: TablePaymentRecord | null;
  coveredByOtherPayment: TablePaymentRecord | null;
  isAlreadyPaid: boolean;
  isTableFullySettled: boolean;
  uiMode: Act3PaymentUiMode;
  canUnlockRating: boolean;
  otherPendingNamesLabel: string;
}

/**
 * Pure state-coherence machine for Act 3 checkout:
 * Eliminates incoherent buttons ("Vou pagar a conta toda" when only 1 payer remains,
 * radio selector on solo tables, Pix/Card charge for R$ 0 guests, etc.).
 */
export function computeAct3PaymentCoherence(params: {
  tableGuests: TableGuest[];
  split: TableSplitSummary;
  paymentStatus: TablePaymentStatusSummary;
  transparency: TableTransparencySummary;
  birthdaySummary: BirthdayBenefitSummary;
  lockedGuestId: string;
}): Act3PaymentCoherence {
  const {
    tableGuests,
    split,
    paymentStatus,
    transparency,
    birthdaySummary,
    lockedGuestId,
  } = params;

  const guests: TableGuest[] =
    tableGuests.length > 0
      ? tableGuests
      : [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];

  const lockedGuest =
    guests.find((g) => g.id === lockedGuestId) ?? guests[0];
  const resolvedLockedId = lockedGuest.id;
  const paidSet = new Set(paymentStatus.paidGuestIds);

  const ownPayment = paymentStatus.ownPaymentByGuestId[resolvedLockedId] ?? null;
  const coveredByOtherPayment =
    paymentStatus.coveredByOtherPaymentByGuestId[resolvedLockedId] ?? null;
  const isAlreadyPaid = Boolean(ownPayment || coveredByOtherPayment);

  const splitRow = split.byGuest.find((r) => r.guestId === resolvedLockedId);
  const myGrossShare = Number(Math.max(0, splitRow?.totalShare ?? 0).toFixed(2));

  const { birthdayCheckout } = transparency;
  const isBirthdayHost8 =
    birthdayCheckout.isBirthdayGoalReached &&
    birthdayCheckout.isCurrentUserBirthdayHost;

  const myRemainingAmount = isAlreadyPaid
    ? 0
    : isBirthdayHost8
      ? birthdayCheckout.hostRemainingAfterCourtesy
      : myGrossShare;

  const pendingPayers = transparency.pendingRows;
  const otherPendingPayers = pendingPayers.filter(
    (p) => p.guestId !== resolvedLockedId
  );
  const otherPendingTotal = Number(
    otherPendingPayers.reduce((sum, p) => sum + p.amount, 0).toFixed(2)
  );

  // For birthday host still waiting, remaining table payable = otherPendingTotal + hostRemainingAfterCourtesy
  // For non-host on birthday table when host has excess > cap, include host excess in full/remaining cover
  const hostExcessPendingForNonHost =
    birthdayCheckout.isBirthdayGoalReached &&
    !birthdayCheckout.isCurrentUserBirthdayHost &&
    !birthdayCheckout.hostSettled &&
    birthdayCheckout.hostRemainingAfterCourtesy > 0 &&
    !otherPendingPayers.some((p) => p.guestId === birthdayCheckout.hostGuestId)
      ? birthdayCheckout.hostRemainingAfterCourtesy
      : 0;

  const remainingTablePayableAmount = Number(
    Math.max(
      0,
      myRemainingAmount + otherPendingTotal + hostExcessPendingForNonHost
    ).toFixed(2)
  );

  const isTableFullySettled = paymentStatus.isTableFullyClosed;

  const otherPendingDisplayNames = otherPendingPayers.map((p) => {
    const idx = guests.findIndex((g) => g.id === p.guestId);
    if (idx >= 0) {
      return getDisplayGuestName(guests[idx], resolvedLockedId, idx, {
        short: true,
      });
    }
    return p.name;
  });

  const otherPendingNamesLabel =
    otherPendingDisplayNames.length <= 2
      ? otherPendingDisplayNames.join(', ')
      : `${otherPendingDisplayNames.slice(0, 2).join(', ')} +${otherPendingDisplayNames.length - 2}`;

  let uiMode: Act3PaymentUiMode;
  if (ownPayment) {
    uiMode = 'own_paid';
  } else if (coveredByOtherPayment) {
    uiMode = 'covered_by_other';
  } else if (isBirthdayHost8) {
    if (!birthdayCheckout.allOtherGuestsPaid) {
      uiMode = 'birthday_host_waiting';
    } else if (birthdayCheckout.hostRemainingAfterCourtesy <= 0) {
      uiMode = 'birthday_host_courtesy';
    } else {
      uiMode = 'birthday_host_excess';
    }
  } else if (myRemainingAmount <= 0) {
    uiMode = 'zero_consumption';
  } else if (guests.length === 1) {
    uiMode = 'solo_direct';
  } else if (otherPendingPayers.length === 0) {
    uiMode = 'last_remaining_payer';
  } else if (paymentStatus.paidGuestIds.length === 0) {
    uiMode = 'group_choice_full';
  } else {
    uiMode = 'group_choice_remaining';
  }

  const canUnlockRating =
    uiMode === 'own_paid' ||
    uiMode === 'covered_by_other' ||
    uiMode === 'zero_consumption';

  // Ensure birthdaySummary is referenced cleanly (host net calculations already flow via transparency)
  void birthdaySummary;

  return {
    lockedGuestId: resolvedLockedId,
    myGrossShare,
    myRemainingAmount,
    paidGuestIds: Array.from(paidSet),
    hasAnyPayment: paymentStatus.hasAnyPayment,
    pendingPayers,
    otherPendingPayers,
    otherPendingTotal,
    remainingTablePayableAmount,
    ownPayment,
    coveredByOtherPayment,
    isAlreadyPaid,
    isTableFullySettled,
    uiMode,
    canUnlockRating,
    otherPendingNamesLabel,
  };
}

/**
 * Resolves the coupon calculation basis and recorded out-of-pocket spend for a guest:
 * - If the guest paid on their own (solo, individual, full, remaining, birthday_courtesy, birthday_excess),
 *   coupon is based on what they paid (or their share / base welcome tier if R$ 0 courtesy).
 * - If another friend paid ('full' OR 'remaining' covering this guest), the guest earns a welcome/return coupon
 *   with recorded out-of-pocket paidAmount = 0 to prevent double-counting in table financials.
 * - If the guest had zero consumption (R$ 0), they earn a welcome/return coupon with recordedPaidAmount = 0.
 */
export function resolveGuestCouponBasis(params: {
  guestId: string;
  rating: number;
  individualShare: number;
  tableTotal: number;
  payFullTableSelected: boolean;
  isCollaborative: boolean;
  paymentStatus: TablePaymentStatusSummary;
}): {
  couponSpentBasis: number;
  recordedPaidAmount: number;
  coveredByFullPayer: TablePaymentRecord | null;
  ownPayment: TablePaymentRecord | null;
} {
  const {
    guestId,
    rating,
    individualShare,
    tableTotal,
    payFullTableSelected,
    isCollaborative,
    paymentStatus,
  } = params;

  const ownPayment = paymentStatus.ownPaymentByGuestId[guestId] ?? null;
  if (ownPayment) {
    const basis =
      ownPayment.amount > 0
        ? ownPayment.amount
        : individualShare > 0
          ? individualShare
          : rating <= 3
            ? 85
            : 50;
    return {
      couponSpentBasis: Number(basis.toFixed(2)),
      recordedPaidAmount: Number(ownPayment.amount.toFixed(2)),
      coveredByFullPayer: null,
      ownPayment,
    };
  }

  const coveredByOther =
    paymentStatus.coveredByOtherPaymentByGuestId[guestId] ??
    (paymentStatus.fullPayment &&
    paymentStatus.fullPayment.payerGuestId !== guestId
      ? paymentStatus.fullPayment
      : null);

  if (coveredByOther) {
    const baseWelcomeSpent =
      individualShare > 0 ? individualShare : rating <= 3 ? 85 : 50;
    return {
      couponSpentBasis: Number(baseWelcomeSpent.toFixed(2)),
      recordedPaidAmount: 0,
      coveredByFullPayer: coveredByOther,
      ownPayment: null,
    };
  }

  // Zero-consumption guest (R$ 0) evaluating directly without paying
  if (individualShare <= 0 && isCollaborative) {
    const baseWelcomeSpent = rating <= 3 ? 85 : 50;
    return {
      couponSpentBasis: Number(baseWelcomeSpent.toFixed(2)),
      recordedPaidAmount: 0,
      coveredByFullPayer: null,
      ownPayment: null,
    };
  }

  // Pre-payment preview
  const plannedAmount =
    !isCollaborative || payFullTableSelected
      ? paymentStatus.remainingTableAmount > 0
        ? paymentStatus.remainingTableAmount
        : tableTotal
      : individualShare;

  return {
    couponSpentBasis: Number(Math.max(0, plannedAmount).toFixed(2)),
    recordedPaidAmount: Number(Math.max(0, plannedAmount).toFixed(2)),
    coveredByFullPayer: null,
    ownPayment: null,
  };
}

export function calculateTableEconomicsSummary(
  reviews: TableReview[],
  realTableTotal?: number,
  tablePayments: TablePaymentRecord[] = []
): TableEconomicsSummary {
  let summedPaidAmount = 0;
  let totalMaxDiscountCap = 0;
  let totalEstimatedIncrementalRevenue = 0;
  let promoterCount = 0;
  let detractorCount = 0;

  for (const review of reviews) {
    summedPaidAmount += Math.max(0, Number(review.paidAmount) || 0);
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

  const hasCollectivePayment = tablePayments.some(
    (p) => p.scope === 'full' || p.scope === 'remaining'
  );
  const hasRealTotal = typeof realTableTotal === 'number' && realTableTotal > 0;

  let totalPaidAmount = summedPaidAmount;
  if (hasRealTotal) {
    if (hasCollectivePayment || summedPaidAmount > realTableTotal) {
      totalPaidAmount = realTableTotal;
    }
  } else if (hasCollectivePayment) {
    const seenIds = new Set<string>();
    let actualTablePaid = 0;
    for (const p of tablePayments) {
      if (seenIds.has(p.id)) continue;
      seenIds.add(p.id);
      actualTablePaid += Math.max(0, Number(p.amount) || 0);
    }
    if (actualTablePaid > 0) {
      totalPaidAmount = actualTablePaid;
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
