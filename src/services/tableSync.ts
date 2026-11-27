import { getMenuByRestaurantId, getRestaurantById } from '../data/mockData.ts';
import type {
  BookingBenefit,
  DietaryRestriction,
  MealPeriod,
  MenuCategory,
  OrderItem,
  Reservation,
  Restaurant,
  SeatingArea,
  TableGuest,
} from '../types/journey.ts';
import { inferMealPeriodFromTimeSlot } from '../utils/mealIntent.ts';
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

export interface CloudGuestRecord {
  id: string;
  name: string;
  isHost: boolean;
  restrictions: DietaryRestriction[];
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
  guestsMap: Record<string, CloudGuestRecord>;
  itemsMap: Record<string, CloudOrderItemRecord>;
  updatedAt: number;
}

export interface ParsedLiveTable {
  reservation: Reservation;
  restaurant: Restaurant;
  guests: TableGuest[];
  tableItems: OrderItem[];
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
  return {
    id: guest.id,
    name: guest.name,
    isHost: Boolean(guest.isHost),
    restrictions: Array.isArray(guest.restrictions) ? [...guest.restrictions] : [],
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
  orderItems: OrderItem[]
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
    guestsMap,
    itemsMap,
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
    parsedGuestEntries.push({
      guest: {
        id,
        name: name || (isHost ? 'Você' : 'Convidado'),
        isHost,
        restrictions: sanitizeRestrictions(g.restrictions),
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

  const guestById = new Map(guests.map((g) => [g.id, g]));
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
    const owner = guestById.get(rawGuestId);
    const orderedByName =
      owner?.name ||
      (typeof it.orderedByName === 'string' && it.orderedByName.trim()) ||
      guests[0].name;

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
    createdAt: new Date().toISOString(),
  };

  return {
    reservation,
    restaurant,
    guests,
    tableItems,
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
  orderItems: OrderItem[]
): string {
  const gSig = guests
    .map(
      (g) =>
        `${g.id}:${g.name}:${g.isHost ? '1' : '0'}:${[...g.restrictions].sort().join(',')}`
    )
    .join('|');
  const iSig = [...orderItems]
    .map(
      (i) =>
        `${getCloudOrderItemKey(i)}=${i.quantity}:${i.orderedByName}:${i.price}`
    )
    .sort()
    .join('|');
  return `${gSig}##${iSig}`;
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
