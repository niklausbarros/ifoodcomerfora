import { getMenuByRestaurantId, getRestaurantById } from '../data/mockData.ts';
import type {
  BirthdayCrmOptIn,
  BookingBenefit,
  DietaryRestriction,
  MealPeriod,
  MenuCategory,
  OrderItem,
  Reservation,
  Restaurant,
  SeatingArea,
  TableGuest,
  TablePaymentMethod,
  TablePaymentRecord,
  TablePaymentScope,
  TableReview,
  VisitHistoryRecord,
} from '../types/journey.ts';
import { inferMealPeriodFromTimeSlot } from '../utils/mealIntent.ts';
import { getGuestDisplayLabel } from '../utils/metrics.ts';
import {
  getBookingBenefitForRestaurant,
  getUpcomingReservationDays,
  SEATING_AREAS,
} from '../utils/tableInvite.ts';

// Configurable Firebase Realtime Database REST endpoint (no trailing slash)
export const FIREBASE_DB_URL =
  'https://ifood-comer-fora-mvp-default-rtdb.firebaseio.com'.replace(/\/+$/, '');

const REQUEST_TIMEOUT_MS = 4500;

const VALID_RESTRICTIONS = new Set<DietaryRestriction>([
  'Sem glúten',
  'Sem lactose',
  'Vegano',
  'Vegetariano',
]);

const VALID_CATEGORIES = new Set<MenuCategory>([
  'Destaque',
  'Prato',
  'Entrada',
  'Sobremesa',
  'Bebida',
]);

const VALID_PAYMENT_SCOPES = new Set<TablePaymentScope>([
  'solo',
  'individual',
  'full',
  'remaining',
  'birthday_courtesy',
  'birthday_excess',
]);

export interface CloudGuestRecord {
  id: string;
  name: string;
  isHost: boolean;
  isBirthdayPerson?: boolean;
  restrictions: DietaryRestriction[];
  claimedBySessionId?: string;
  claimedAt?: string;
  orderIndex?: number;
  updatedAt?: number;
}

export interface CloudOrderItemRecord {
  id: string;
  menuItemId: number;
  name: string;
  category: MenuCategory;
  price: number;
  quantity: number;
  viaUpsellIA: boolean;
  orderedByGuestId: string;
  orderedByName: string;
  sharedWithTable: boolean;
  updatedAt?: number;
}

export interface CloudTablePayload {
  rid: string;
  code: string;
  date: string;
  dateIso: string;
  time: string;
  mealPeriod?: MealPeriod;
  seatingArea: SeatingArea;
  specialNote: string;
  bookingBenefit: BookingBenefit;
  isBirthdayReservation?: boolean;
  birthdayMaxCap?: number;
  birthdayHostName?: string;
  guestsMap: Record<string, CloudGuestRecord>;
  itemsMap: Record<string, CloudOrderItemRecord>;
  reviewsMap?: Record<string, TableReview>;
  paymentsMap?: Record<string, TablePaymentRecord>;
  birthdayOptInsMap?: Record<string, BirthdayCrmOptIn>;
  updatedAt: number;
}

export interface ParsedLiveTable {
  reservation: Reservation;
  restaurant: Restaurant;
  guests: TableGuest[];
  tableItems: OrderItem[];
  tableReviews: TableReview[];
  tablePayments: TablePaymentRecord[];
  birthdayOptIns: BirthdayCrmOptIn[];
  updatedAt: number;
}

export interface FetchLiveTableResult {
  ok: boolean;
  table: ParsedLiveTable | null;
}

/**
 * Firebase RTDB keys cannot contain '.', '#', '$', '[', ']', or '/'.
 */
export function sanitizeRtdbKey(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[.#$[\]/\s]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'unknown';
}

/**
 * Generates a deterministic, collision-free RTDB key for an OrderItem so
 * two phones adding items concurrently never overwrite each other.
 */
export function getCloudOrderItemKey(item: {
  orderedByGuestId: string;
  menuItemId: number;
  sharedWithTable?: boolean;
  viaUpsellIA?: boolean;
}): string {
  const guestPart = sanitizeRtdbKey(item.orderedByGuestId || 'host');
  const scopePart = item.sharedWithTable ? 'shared' : 'indiv';
  const upsellSuffix = item.viaUpsellIA ? '_ia' : '';
  return `${guestPart}_${item.menuItemId}_${scopePart}${upsellSuffix}`;
}

export function toCloudGuestRecord(
  guest: TableGuest,
  orderIndex = 0
): CloudGuestRecord {
  const claimedBySessionId = guest.claimedBySessionId?.trim();
  const claimedAt = guest.claimedAt?.trim();
  return {
    id: guest.id,
    name: guest.name,
    isHost: Boolean(guest.isHost),
    ...(guest.isBirthdayPerson ? { isBirthdayPerson: true } : {}),
    restrictions: Array.isArray(guest.restrictions) ? [...guest.restrictions] : [],
    ...(claimedBySessionId ? { claimedBySessionId } : {}),
    ...(claimedAt ? { claimedAt } : {}),
    orderIndex,
    updatedAt: Date.now(),
  };
}

export function toCloudOrderItemRecord(item: OrderItem): CloudOrderItemRecord {
  return {
    id: getCloudOrderItemKey(item),
    menuItemId: item.menuItemId,
    name: item.name,
    category: item.category,
    price: item.price,
    quantity: Math.max(1, Math.round(item.quantity)),
    viaUpsellIA: Boolean(item.viaUpsellIA),
    orderedByGuestId: item.orderedByGuestId,
    orderedByName: item.orderedByName,
    sharedWithTable: Boolean(item.sharedWithTable),
    updatedAt: Date.now(),
  };
}

export function buildCloudTablePayload(
  reservation: Reservation,
  orderItems: OrderItem[],
  tableReviews: TableReview[] = [],
  tablePayments: TablePaymentRecord[] = [],
  birthdayOptIns: BirthdayCrmOptIn[] = []
): CloudTablePayload {
  const guestsMap: Record<string, CloudGuestRecord> = {};
  const guests = reservation.tableGuests ?? [];
  guests.forEach((guest, index) => {
    const key = sanitizeRtdbKey(guest.id);
    guestsMap[key] = toCloudGuestRecord(guest, index);
  });

  const itemsMap: Record<string, CloudOrderItemRecord> = {};
  for (const item of orderItems) {
    const record = toCloudOrderItemRecord(item);
    itemsMap[record.id] = record;
  }

  const reviewsMap: Record<string, TableReview> = {};
  for (const review of tableReviews) {
    const key = sanitizeRtdbKey(review.guestId);
    reviewsMap[key] = { ...review };
  }

  const paymentsMap: Record<string, TablePaymentRecord> = {};
  for (const payment of tablePayments) {
    const key = sanitizeRtdbKey(payment.id);
    const coveredGuestIds = Array.isArray(payment.coveredGuestIds)
      ? payment.coveredGuestIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
      : undefined;
    paymentsMap[key] = {
      ...payment,
      ...(coveredGuestIds && coveredGuestIds.length > 0 ? { coveredGuestIds } : {}),
    };
  }

  const birthdayOptInsMap: Record<string, BirthdayCrmOptIn> = {};
  for (const optIn of birthdayOptIns) {
    const key = sanitizeRtdbKey(optIn.guestId);
    birthdayOptInsMap[key] = { ...optIn };
  }

  return {
    rid: reservation.restaurantId,
    code: reservation.code,
    date: reservation.dateLabel,
    dateIso: reservation.dateIso,
    time: reservation.timeSlot,
    mealPeriod: reservation.mealPeriod,
    seatingArea: reservation.seatingArea,
    specialNote: reservation.specialNote ?? '',
    bookingBenefit: reservation.bookingBenefit,
    ...(reservation.isBirthdayReservation
      ? {
          isBirthdayReservation: true,
          birthdayMaxCap: reservation.birthdayMaxCap ?? 120,
          ...(reservation.birthdayHostName?.trim()
            ? { birthdayHostName: reservation.birthdayHostName.trim() }
            : {}),
        }
      : {}),
    guestsMap,
    itemsMap,
    ...(Object.keys(reviewsMap).length > 0 ? { reviewsMap } : {}),
    ...(Object.keys(paymentsMap).length > 0 ? { paymentsMap } : {}),
    ...(Object.keys(birthdayOptInsMap).length > 0 ? { birthdayOptInsMap } : {}),
    updatedAt: Date.now(),
  };
}

function sanitizeRestrictions(raw: unknown): DietaryRestriction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is DietaryRestriction =>
      typeof entry === 'string' && VALID_RESTRICTIONS.has(entry as DietaryRestriction)
  );
}

/**
 * Pure parser that converts raw Firebase Realtime Database JSON back into
 * normalized Reservation, TableGuest[], and OrderItem[] arrays.
 */
export function parseCloudTablePayload(raw: unknown): ParsedLiveTable | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rid = typeof obj.rid === 'string' ? obj.rid.trim() : '';
  const code = typeof obj.code === 'string' ? obj.code.trim() : '';
  if (!rid || !code) return null;

  const restaurant = getRestaurantById(rid);
  if (!restaurant) return null;

  const guestsRaw =
    obj.guestsMap && typeof obj.guestsMap === 'object'
      ? Object.values(obj.guestsMap as Record<string, unknown>)
      : [];

  const parsedGuestEntries: Array<{ guest: TableGuest; orderIndex: number }> = [];
  for (const entry of guestsRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const g = entry as Record<string, unknown>;
    const id = typeof g.id === 'string' ? g.id.trim() : '';
    const name = typeof g.name === 'string' ? g.name.trim() : '';
    if (!id) continue;
    const isHost = Boolean(g.isHost) || id === 'host';
    const orderIndex =
      typeof g.orderIndex === 'number' && Number.isFinite(g.orderIndex)
        ? g.orderIndex
        : isHost
          ? -1
          : 999;
    const claimedBySessionId =
      typeof g.claimedBySessionId === 'string' && g.claimedBySessionId.trim()
        ? g.claimedBySessionId.trim()
        : undefined;
    const claimedAt =
      typeof g.claimedAt === 'string' && g.claimedAt.trim()
        ? g.claimedAt.trim()
        : undefined;
    const isBirthdayPerson = Boolean(g.isBirthdayPerson);
    parsedGuestEntries.push({
      guest: {
        id,
        name: isHost ? name || 'Você' : name,
        isHost,
        ...(isBirthdayPerson ? { isBirthdayPerson: true } : {}),
        restrictions: sanitizeRestrictions(g.restrictions),
        ...(claimedBySessionId ? { claimedBySessionId } : {}),
        ...(claimedAt ? { claimedAt } : {}),
      },
      orderIndex,
    });
  }

  parsedGuestEntries.sort((a, b) => {
    if (a.guest.isHost && !b.guest.isHost) return -1;
    if (!a.guest.isHost && b.guest.isHost) return 1;
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.guest.id.localeCompare(b.guest.id);
  });

  const guests: TableGuest[] =
    parsedGuestEntries.length > 0
      ? parsedGuestEntries.map((entry) => entry.guest)
      : [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];

  const menu = getMenuByRestaurantId(restaurant.id);
  const menuById = new Map(menu.map((m) => [m.id, m]));

  const itemsRaw =
    obj.itemsMap && typeof obj.itemsMap === 'object'
      ? Object.values(obj.itemsMap as Record<string, unknown>)
      : [];

  const parsedItems: Array<{ item: OrderItem; sortKey: string }> = [];
  for (const entry of itemsRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const it = entry as Record<string, unknown>;
    const menuItemId = Number(it.menuItemId);
    const quantity = Math.max(0, Math.round(Number(it.quantity) || 0));
    if (!Number.isFinite(menuItemId) || quantity <= 0) continue;

    const menuRef = menuById.get(menuItemId);
    const rawCat = typeof it.category === 'string' ? it.category : '';
    const category: MenuCategory = VALID_CATEGORIES.has(rawCat as MenuCategory)
      ? (rawCat as MenuCategory)
      : menuRef?.category ?? 'Prato';

    const name =
      typeof it.name === 'string' && it.name.trim()
        ? it.name.trim()
        : menuRef?.name ?? 'Prato da casa';
    const price =
      typeof it.price === 'number' && Number.isFinite(it.price) && it.price >= 0
        ? it.price
        : menuRef?.price ?? 0;

    const rawGuestId =
      typeof it.orderedByGuestId === 'string' && it.orderedByGuestId.trim()
        ? it.orderedByGuestId.trim()
        : guests[0].id;
    const ownerIdx = guests.findIndex((g) => g.id === rawGuestId);
    const owner = ownerIdx >= 0 ? guests[ownerIdx] : undefined;
    const orderedByName =
      (owner && owner.name.trim()) ||
      (typeof it.orderedByName === 'string' && it.orderedByName.trim()) ||
      (owner ? getGuestDisplayLabel(owner, ownerIdx) : getGuestDisplayLabel(guests[0], 0));

    const item: OrderItem = {
      menuItemId,
      name,
      category,
      price,
      quantity,
      viaUpsellIA: Boolean(it.viaUpsellIA),
      orderedByGuestId: rawGuestId,
      orderedByName,
      sharedWithTable: Boolean(it.sharedWithTable),
    };

    parsedItems.push({
      item,
      sortKey: getCloudOrderItemKey(item),
    });
  }

  parsedItems.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  const tableItems = parsedItems.map((entry) => entry.item);

  const today = getUpcomingReservationDays()[0];
  const resolvedTime =
    typeof obj.time === 'string' && obj.time.trim() ? obj.time.trim() : '20:00';
  const rawMealPeriod = typeof obj.mealPeriod === 'string' ? obj.mealPeriod : undefined;
  const mealPeriod: MealPeriod =
    rawMealPeriod === 'almoco' ||
    rawMealPeriod === 'happy_hour' ||
    rawMealPeriod === 'jantar'
      ? rawMealPeriod
      : inferMealPeriodFromTimeSlot(resolvedTime);

  const rawArea = typeof obj.seatingArea === 'string' ? obj.seatingArea : 'Principal';
  const seatingArea: SeatingArea = SEATING_AREAS.includes(rawArea as SeatingArea)
    ? (rawArea as SeatingArea)
    : 'Principal';

  const rawBenefit =
    obj.bookingBenefit && typeof obj.bookingBenefit === 'object'
      ? (obj.bookingBenefit as Record<string, unknown>)
      : null;
  const bookingBenefit: BookingBenefit =
    rawBenefit &&
    typeof rawBenefit.badge === 'string' &&
    typeof rawBenefit.rule === 'string'
      ? { badge: rawBenefit.badge, rule: rawBenefit.rule }
      : getBookingBenefitForRestaurant(restaurant, mealPeriod);

  const hostRestrictions = guests.find((g) => g.isHost)?.restrictions ?? guests[0].restrictions;

  const isBirthdayReservation =
    Boolean(obj.isBirthdayReservation) && Boolean(restaurant.birthdayFreeFor8);
  const birthdayMaxCap =
    typeof obj.birthdayMaxCap === 'number' && obj.birthdayMaxCap > 0
      ? obj.birthdayMaxCap
      : restaurant.birthdayMaxCap ?? 120;
  const hostEntry = guests.find((g) => g.isHost) ?? guests[0];
  const birthdayHostName =
    typeof obj.birthdayHostName === 'string' && obj.birthdayHostName.trim()
      ? obj.birthdayHostName.trim()
      : isBirthdayReservation &&
          hostEntry &&
          hostEntry.name.trim() &&
          hostEntry.name.trim().toLowerCase() !== 'você'
        ? hostEntry.name.trim()
        : undefined;

  if (isBirthdayReservation && hostEntry) {
    hostEntry.isBirthdayPerson = true;
  }

  const reservation: Reservation = {
    code,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    neighborhood: restaurant.neighborhood,
    cuisine: restaurant.cuisine,
    dateIso:
      typeof obj.dateIso === 'string' && obj.dateIso.trim()
        ? obj.dateIso.trim()
        : today.iso,
    dateLabel:
      typeof obj.date === 'string' && obj.date.trim()
        ? obj.date.trim()
        : today.shortDate,
    timeSlot: resolvedTime,
    mealPeriod,
    guests: guests.length,
    seatingArea,
    specialNote: typeof obj.specialNote === 'string' ? obj.specialNote : '',
    bookingBenefit,
    restrictions: [...hostRestrictions],
    tableGuests: guests,
    ...(isBirthdayReservation
      ? {
          isBirthdayReservation: true,
          birthdayMaxCap,
          ...(birthdayHostName ? { birthdayHostName } : {}),
        }
      : {}),
    createdAt: new Date().toISOString(),
  };

  const reviewsRaw =
    obj.reviewsMap && typeof obj.reviewsMap === 'object'
      ? Object.values(obj.reviewsMap as Record<string, unknown>)
      : [];

  const tableReviews: TableReview[] = [];
  for (const entry of reviewsRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const rev = entry as Record<string, unknown>;
    const guestId = typeof rev.guestId === 'string' ? rev.guestId.trim() : '';
    const couponCode =
      typeof rev.couponCode === 'string' ? rev.couponCode.trim() : '';
    if (!guestId || !couponCode) continue;

    const ownerIdx = guests.findIndex((g) => g.id === guestId);
    const owner = ownerIdx >= 0 ? guests[ownerIdx] : undefined;
    const guestName =
      (typeof rev.guestName === 'string' && rev.guestName.trim()) ||
      (owner ? getGuestDisplayLabel(owner, ownerIdx) : 'Participante');
    const rating = Math.max(
      1,
      Math.min(5, Math.round(Number(rev.rating) || 5))
    );
    const tags = Array.isArray(rev.tags)
      ? rev.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
    const isDetractor =
      typeof rev.isDetractor === 'boolean' ? rev.isDetractor : rating <= 3;
    const paidAmount = Math.max(0, Number(rev.paidAmount) || 0);
    const discountPercent = Math.max(0, Number(rev.discountPercent) || 0);
    const maxDiscountCap = Math.max(0, Number(rev.maxDiscountCap) || 0);
    const estimatedIncrementalRevenue = Math.max(
      0,
      Number(rev.estimatedIncrementalRevenue) || 0
    );
    const message = typeof rev.message === 'string' ? rev.message : '';
    const createdAt =
      typeof rev.createdAt === 'string' && rev.createdAt.trim()
        ? rev.createdAt.trim()
        : new Date(0).toISOString();

    tableReviews.push({
      guestId,
      guestName,
      rating,
      tags,
      isDetractor,
      paidAmount,
      couponCode,
      discountPercent,
      maxDiscountCap,
      estimatedIncrementalRevenue,
      message,
      createdAt,
    });
  }

  tableReviews.sort((a, b) => {
    const tA = Date.parse(a.createdAt);
    const tB = Date.parse(b.createdAt);
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return tA - tB;
    }
    return a.createdAt.localeCompare(b.createdAt) || a.guestId.localeCompare(b.guestId);
  });

  const paymentsRaw =
    obj.paymentsMap && typeof obj.paymentsMap === 'object'
      ? Object.values(obj.paymentsMap as Record<string, unknown>)
      : [];

  const tablePayments: TablePaymentRecord[] = [];
  for (const entry of paymentsRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const pay = entry as Record<string, unknown>;
    const id = typeof pay.id === 'string' ? pay.id.trim() : '';
    const payerGuestId =
      typeof pay.payerGuestId === 'string' ? pay.payerGuestId.trim() : '';
    if (!id || !payerGuestId) continue;

    const ownerIdx = guests.findIndex((g) => g.id === payerGuestId);
    const owner = ownerIdx >= 0 ? guests[ownerIdx] : undefined;
    const payerName =
      (typeof pay.payerName === 'string' && pay.payerName.trim()) ||
      (owner ? getGuestDisplayLabel(owner, ownerIdx) : 'Participante');

    const rawScope = typeof pay.scope === 'string' ? pay.scope.trim() : '';
    const scope: TablePaymentScope = VALID_PAYMENT_SCOPES.has(
      rawScope as TablePaymentScope
    )
      ? (rawScope as TablePaymentScope)
      : 'individual';
    const method: TablePaymentMethod =
      pay.method === 'birthday_courtesy'
        ? 'birthday_courtesy'
        : pay.method === 'credit_card'
          ? 'credit_card'
          : 'pix';
    const amount = Math.max(0, Number(pay.amount) || 0);
    const coveredGuestIds = Array.isArray(pay.coveredGuestIds)
      ? Array.from(
          new Set(
            pay.coveredGuestIds
              .filter(
                (gid): gid is string =>
                  typeof gid === 'string' && gid.trim().length > 0
              )
              .map((gid) => gid.trim())
          )
        )
      : undefined;
    const cardLabel =
      typeof pay.cardLabel === 'string' && pay.cardLabel.trim()
        ? pay.cardLabel.trim()
        : undefined;
    const paidAt =
      typeof pay.paidAt === 'string' && pay.paidAt.trim()
        ? pay.paidAt.trim()
        : new Date(0).toISOString();

    tablePayments.push({
      id,
      payerGuestId,
      payerName,
      scope,
      method,
      amount: Number(amount.toFixed(2)),
      ...(coveredGuestIds && coveredGuestIds.length > 0
        ? { coveredGuestIds }
        : {}),
      ...(cardLabel ? { cardLabel } : {}),
      paidAt,
    });
  }

  tablePayments.sort((a, b) => {
    const tA = Date.parse(a.paidAt);
    const tB = Date.parse(b.paidAt);
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return tA - tB;
    }
    return a.paidAt.localeCompare(b.paidAt) || a.id.localeCompare(b.id);
  });

  const birthdayOptInsRaw =
    obj.birthdayOptInsMap && typeof obj.birthdayOptInsMap === 'object'
      ? Object.values(obj.birthdayOptInsMap as Record<string, unknown>)
      : [];

  const birthdayOptIns: BirthdayCrmOptIn[] = [];
  for (const entry of birthdayOptInsRaw) {
    if (!entry || typeof entry !== 'object') continue;
    const opt = entry as Record<string, unknown>;
    const guestId = typeof opt.guestId === 'string' ? opt.guestId.trim() : '';
    const birthDayMonth =
      typeof opt.birthDayMonth === 'string' ? opt.birthDayMonth.trim() : '';
    if (!guestId || !birthDayMonth) continue;
    const ownerIdx = guests.findIndex((g) => g.id === guestId);
    const owner = ownerIdx >= 0 ? guests[ownerIdx] : undefined;
    const guestName =
      (typeof opt.guestName === 'string' && opt.guestName.trim()) ||
      (owner ? getGuestDisplayLabel(owner, ownerIdx) : 'Convidado');
    const createdAt =
      typeof opt.createdAt === 'string' && opt.createdAt.trim()
        ? opt.createdAt.trim()
        : new Date(0).toISOString();

    birthdayOptIns.push({
      guestId,
      guestName,
      birthDayMonth,
      createdAt,
    });
  }

  birthdayOptIns.sort((a, b) => {
    const tA = Date.parse(a.createdAt);
    const tB = Date.parse(b.createdAt);
    if (Number.isFinite(tA) && Number.isFinite(tB) && tA !== tB) {
      return tA - tB;
    }
    return a.guestId.localeCompare(b.guestId);
  });

  return {
    reservation,
    restaurant,
    guests,
    tableItems,
    tableReviews,
    tablePayments,
    birthdayOptIns,
    updatedAt:
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now(),
  };
}

/**
 * Fast deterministic signature for diffing remote cloud state against local state
 * so React never triggers unnecessary re-renders on identical 2s polling responses.
 */
export function computeTableSyncSignature(
  guests: TableGuest[],
  orderItems: OrderItem[],
  tableReviews: TableReview[] = [],
  tablePayments: TablePaymentRecord[] = [],
  birthdayOptIns: BirthdayCrmOptIn[] = []
): string {
  const gSig = guests
    .map(
      (g) =>
        `${g.id}:${g.name}:${g.isHost ? '1' : '0'}:${g.isBirthdayPerson ? 'B' : ''}:${g.claimedBySessionId ?? ''}:${[...g.restrictions].sort().join(',')}`
    )
    .join('|');
  const iSig = [...orderItems]
    .map(
      (i) =>
        `${getCloudOrderItemKey(i)}=${i.quantity}:${i.orderedByName}:${i.price}`
    )
    .sort()
    .join('|');
  const rSig = [...tableReviews]
    .map(
      (r) =>
        `${r.guestId}:${r.guestName}:${r.rating}:${r.isDetractor ? 'D' : 'P'}:${r.paidAmount}:${r.couponCode}:${r.discountPercent}:${r.maxDiscountCap}:${r.estimatedIncrementalRevenue}:${r.createdAt}`
    )
    .sort()
    .join('|');
  const pSig = [...tablePayments]
    .map(
      (p) =>
        `${p.id}:${p.payerGuestId}:${p.payerName}:${p.scope}:${p.method}:${p.amount}:${(p.coveredGuestIds ?? []).join(',')}:${p.cardLabel ?? ''}:${p.paidAt}`
    )
    .sort()
    .join('|');
  const bSig = [...birthdayOptIns]
    .map((b) => `${b.guestId}:${b.guestName}:${b.birthDayMonth}:${b.createdAt}`)
    .sort()
    .join('|');
  return `${gSig}##${iSig}##${rSig}##${pSig}##${bSig}`;
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function syncCreateOrUpdateTable(
  code: string,
  tablePayload: CloudTablePayload
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  if (!safeCode || typeof fetch !== 'function') return false;
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tablePayload, updatedAt: Date.now() }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncUpsertGuest(
  code: string,
  guest: TableGuest,
  orderIndex = 0
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safeGuestId = sanitizeRtdbKey(guest.id);
  if (!safeCode || !safeGuestId || typeof fetch !== 'function') return false;
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/guestsMap/${encodeURIComponent(safeGuestId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toCloudGuestRecord(guest, orderIndex)),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncRemoveGuest(
  code: string,
  guestId: string
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safeGuestId = sanitizeRtdbKey(guestId);
  if (!safeCode || !safeGuestId || typeof fetch !== 'function') return false;
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/guestsMap/${encodeURIComponent(safeGuestId)}.json`,
      {
        method: 'DELETE',
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncUpsertItem(
  code: string,
  item: OrderItem
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const record = toCloudOrderItemRecord(item);
  const safeItemId = sanitizeRtdbKey(record.id);
  if (!safeCode || !safeItemId || typeof fetch !== 'function') return false;
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/itemsMap/${encodeURIComponent(safeItemId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncRemoveItem(
  code: string,
  itemId: string
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safeItemId = sanitizeRtdbKey(itemId);
  if (!safeCode || !safeItemId || typeof fetch !== 'function') return false;
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/itemsMap/${encodeURIComponent(safeItemId)}.json`,
      {
        method: 'DELETE',
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchLiveTable(
  code: string
): Promise<FetchLiveTableResult> {
  const safeCode = sanitizeRtdbKey(code);
  if (!safeCode || typeof fetch !== 'function') {
    return { ok: false, table: null };
  }
  try {
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}.json`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      return { ok: false, table: null };
    }
    const data = (await res.json()) as unknown;
    if (data === null || data === undefined) {
      return { ok: true, table: null };
    }
    const parsed = parseCloudTablePayload(data);
    return { ok: true, table: parsed };
  } catch {
    return { ok: false, table: null };
  }
}

export async function syncUpsertTableReview(
  code: string,
  review: TableReview
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safeGuestId = sanitizeRtdbKey(review.guestId);
  if (!safeCode || !safeGuestId || typeof fetch !== 'function') return false;
  try {
    const payload: TableReview = {
      guestId: review.guestId,
      guestName: review.guestName,
      rating: review.rating,
      tags: [...review.tags],
      isDetractor: Boolean(review.isDetractor),
      paidAmount: Number(review.paidAmount) || 0,
      couponCode: review.couponCode,
      discountPercent: Number(review.discountPercent) || 0,
      maxDiscountCap: Number(review.maxDiscountCap) || 0,
      estimatedIncrementalRevenue:
        Number(review.estimatedIncrementalRevenue) || 0,
      message: review.message,
      createdAt: review.createdAt || new Date().toISOString(),
    };
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/reviewsMap/${encodeURIComponent(safeGuestId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncAddTablePayment(
  code: string,
  payment: TablePaymentRecord
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safePaymentId = sanitizeRtdbKey(payment.id);
  if (!safeCode || !safePaymentId || typeof fetch !== 'function') return false;
  try {
    const coveredGuestIds = Array.isArray(payment.coveredGuestIds)
      ? Array.from(
          new Set(
            payment.coveredGuestIds
              .filter(
                (gid): gid is string =>
                  typeof gid === 'string' && gid.trim().length > 0
              )
              .map((gid) => gid.trim())
          )
        )
      : undefined;
    const payload: TablePaymentRecord = {
      id: payment.id,
      payerGuestId: payment.payerGuestId,
      payerName: payment.payerName,
      scope: payment.scope,
      method: payment.method,
      amount: Number((Number(payment.amount) || 0).toFixed(2)),
      ...(coveredGuestIds && coveredGuestIds.length > 0
        ? { coveredGuestIds }
        : {}),
      ...(payment.cardLabel ? { cardLabel: payment.cardLabel } : {}),
      paidAt: payment.paidAt || new Date().toISOString(),
    };
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/paymentsMap/${encodeURIComponent(safePaymentId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncUpsertBirthdayOptIn(
  code: string,
  optIn: BirthdayCrmOptIn
): Promise<boolean> {
  const safeCode = sanitizeRtdbKey(code);
  const safeGuestId = sanitizeRtdbKey(optIn.guestId);
  if (!safeCode || !safeGuestId || typeof fetch !== 'function') return false;
  try {
    const payload: BirthdayCrmOptIn = {
      guestId: optIn.guestId,
      guestName: optIn.guestName.trim() || 'Convidado',
      birthDayMonth: optIn.birthDayMonth.trim(),
      createdAt: optIn.createdAt || new Date().toISOString(),
    };
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/mesas/${encodeURIComponent(safeCode)}/birthdayOptInsMap/${encodeURIComponent(safeGuestId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncAddVisitHistory(
  visit: VisitHistoryRecord
): Promise<boolean> {
  const safeVisitId = sanitizeRtdbKey(visit.id);
  if (!safeVisitId || typeof fetch !== 'function') return false;
  try {
    const payload: VisitHistoryRecord = {
      ...visit,
      guestName: visit.guestName?.trim() || 'Você',
      createdAt: visit.createdAt || new Date().toISOString(),
    };
    const res = await fetchWithTimeout(
      `${FIREBASE_DB_URL}/historico/${encodeURIComponent(safeVisitId)}.json`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export function getVisitTimestampMs(visit: VisitHistoryRecord): number {
  if (visit.createdAt) {
    const parsed = Date.parse(visit.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const match = visit.id.match(/(\d{12,14})/);
  if (match) {
    const num = Number(match[1]);
    if (Number.isFinite(num)) return num;
  }
  return 0;
}

export function parseCloudVisitHistory(raw: unknown): VisitHistoryRecord[] {
  if (!raw || typeof raw !== 'object') return [];
  const entries = Array.isArray(raw)
    ? raw
    : Object.values(raw as Record<string, unknown>);

  const parsed: VisitHistoryRecord[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const v = entry as Record<string, unknown>;
    const id = typeof v.id === 'string' ? v.id.trim() : '';
    const restaurantName =
      typeof v.restaurantName === 'string' ? v.restaurantName.trim() : '';
    if (!id || !restaurantName) continue;

    parsed.push({
      id,
      restaurantId:
        typeof v.restaurantId === 'string' ? v.restaurantId.trim() : '',
      restaurantName,
      neighborhood:
        typeof v.neighborhood === 'string' ? v.neighborhood.trim() : '',
      reservationCode:
        typeof v.reservationCode === 'string' ? v.reservationCode.trim() : '',
      guestName:
        typeof v.guestName === 'string' && v.guestName.trim()
          ? v.guestName.trim()
          : 'Você',
      date: typeof v.date === 'string' ? v.date.trim() : '',
      createdAt:
        typeof v.createdAt === 'string' && v.createdAt.trim()
          ? v.createdAt.trim()
          : undefined,
      rating: Math.max(1, Math.min(5, Math.round(Number(v.rating) || 5))),
      feedbackTags: Array.isArray(v.feedbackTags)
        ? v.feedbackTags.filter((t): t is string => typeof t === 'string')
        : [],
      baseTicket: Math.max(0, Number(v.baseTicket) || 0),
      aiUpsellAmount: Math.max(0, Number(v.aiUpsellAmount) || 0),
      finalTicket: Math.max(0, Number(v.finalTicket) || 0),
      aiUpsellPercent: Math.max(0, Number(v.aiUpsellPercent) || 0),
      itemsCount: Math.max(0, Math.round(Number(v.itemsCount) || 0)),
      couponCode:
        typeof v.couponCode === 'string' ? v.couponCode.trim() : '',
      discountPercent: Math.max(0, Number(v.discountPercent) || 0),
      maxCap: Math.max(0, Number(v.maxCap) || 0),
    });
  }

  parsed.sort((a, b) => {
    const diff = getVisitTimestampMs(b) - getVisitTimestampMs(a);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });

  return parsed;
}

export function mergeVisitHistory(
  cloudVisits: VisitHistoryRecord[],
  localVisits: VisitHistoryRecord[],
  limit = 20
): VisitHistoryRecord[] {
  const byId = new Map<string, VisitHistoryRecord>();
  const seenComposite = new Set<string>();

  const register = (visit: VisitHistoryRecord) => {
    const composite =
      visit.reservationCode && visit.couponCode
        ? `${visit.reservationCode}|${(visit.guestName || 'Você').trim().toLowerCase()}|${visit.couponCode}`
        : '';
    if (byId.has(visit.id)) return;
    if (composite && seenComposite.has(composite)) return;
    byId.set(visit.id, visit);
    if (composite) seenComposite.add(composite);
  };

  // Prefer cloud records first (canonical cross-device state), then merge local offline entries
  for (const v of cloudVisits) register(v);
  for (const v of localVisits) register(v);

  return Array.from(byId.values())
    .sort((a, b) => {
      const diff = getVisitTimestampMs(b) - getVisitTimestampMs(a);
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    })
    .slice(0, limit);
}

export interface FetchVisitHistoryResult {
  ok: boolean;
  visits: VisitHistoryRecord[];
}

export async function fetchVisitHistory(): Promise<FetchVisitHistoryResult> {
  if (typeof fetch !== 'function') {
    return { ok: false, visits: [] };
  }
  try {
    const res = await fetchWithTimeout(`${FIREBASE_DB_URL}/historico.json`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, visits: [] };
    }
    const data = (await res.json()) as unknown;
    if (data === null || data === undefined) {
      return { ok: true, visits: [] };
    }
    const visits = parseCloudVisitHistory(data).slice(0, 20);
    return { ok: true, visits };
  } catch {
    return { ok: false, visits: [] };
  }
}

export interface BiCloudSnapshot {
  ok: boolean;
  source: 'firebase' | 'local';
  tables: ParsedLiveTable[];
  history: VisitHistoryRecord[];
  fetchedAt: string;
}

export interface BiLocalFallbackInput {
  tables?: ParsedLiveTable[];
  history?: VisitHistoryRecord[];
}

/**
 * Parses the full `/mesas.json` map from Firebase Realtime Database into
 * normalized, deduplicated ParsedLiveTable records sorted by most recent update.
 */
export function parseAllCloudTables(raw: unknown): ParsedLiveTable[] {
  if (!raw || typeof raw !== 'object') return [];
  const entries = Array.isArray(raw)
    ? raw
    : Object.values(raw as Record<string, unknown>);

  const byCode = new Map<string, ParsedLiveTable>();
  for (const entry of entries) {
    const parsed = parseCloudTablePayload(entry);
    if (!parsed) continue;
    const codeKey = parsed.reservation.code.trim().toUpperCase();
    const existing = byCode.get(codeKey);
    if (!existing || parsed.updatedAt >= existing.updatedAt) {
      byCode.set(codeKey, parsed);
    }
  }

  return Array.from(byCode.values()).sort((a, b) => {
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    return b.reservation.code.localeCompare(a.reservation.code);
  });
}

async function fetchBiEndpointJson(
  url: string,
  timeoutMs = 7000
): Promise<{ ok: boolean; data: unknown }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, data: null };
    }
    const data = (await res.json()) as unknown;
    return { ok: true, data };
  } catch {
    return { ok: false, data: null };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Parallel REST fetch of `/mesas.json` and `/historico.json` for the Executive BI Dashboard,
 * automatically falling back to local data if offline or if cloud collections are empty.
 */
export async function fetchBiSnapshot(
  localFallback?: BiLocalFallbackInput
): Promise<BiCloudSnapshot> {
  const fetchedAt = new Date().toISOString();
  const fallbackTables = localFallback?.tables ?? [];
  const fallbackHistory = localFallback?.history ?? [];

  if (typeof fetch !== 'function') {
    return {
      ok: false,
      source: 'local',
      tables: fallbackTables,
      history: fallbackHistory,
      fetchedAt,
    };
  }

  const [mesasRes, historicoRes] = await Promise.all([
    fetchBiEndpointJson(`${FIREBASE_DB_URL}/mesas.json`),
    fetchBiEndpointJson(`${FIREBASE_DB_URL}/historico.json`),
  ]);

  const anyCloudOk = mesasRes.ok || historicoRes.ok;
  if (!anyCloudOk) {
    return {
      ok: false,
      source: 'local',
      tables: fallbackTables,
      history: fallbackHistory,
      fetchedAt,
    };
  }

  const cloudTables = mesasRes.ok ? parseAllCloudTables(mesasRes.data) : [];
  const cloudHistory = historicoRes.ok
    ? parseCloudVisitHistory(historicoRes.data)
    : [];

  const cloudHasAnyData = cloudTables.length > 0 || cloudHistory.length > 0;
  if (!cloudHasAnyData && (fallbackTables.length > 0 || fallbackHistory.length > 0)) {
    return {
      ok: true,
      source: 'local',
      tables: fallbackTables,
      history: fallbackHistory,
      fetchedAt,
    };
  }

  return {
    ok: true,
    source: 'firebase',
    tables: cloudTables,
    history: cloudHistory,
    fetchedAt,
  };
}

