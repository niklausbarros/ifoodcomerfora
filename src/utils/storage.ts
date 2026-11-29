import { getRestaurantById } from '../data/mockData.ts';
import type { OrderItem, PersistedJourneyState, Reservation } from '../types/journey.ts';
import { buildInitialTableGuests } from './metrics.ts';
import { inferMealPeriodFromTimeSlot } from './mealIntent.ts';
import {
  getBookingBenefitForRestaurant,
  getUpcomingReservationDays,
} from './tableInvite.ts';

const STORAGE_KEY = 'ifood_comer_fora_journey_v2';

export const DEFAULT_JOURNEY_STATE: PersistedJourneyState = {
  activeAct: 1,
  searchQuery: '',
  restrictions: [],
  vibeResults: [],
  detectedLocation: null,
  extractedGuests: null,
  extractedCompanions: [],
  detectedMealIntent: null,
  reservation: null,
  activeGuestId: 'host',
  payFullTable: false,
  orderItems: [],
  tableReviews: [],
  tablePayments: [],
  birthdayOptIns: [],
  sommelierRecommendation: null,
  rating: 5,
  feedbackTags: [],
  phoneSimulated: '(11) 90000-0000',
  optInAccepted: true,
  lastCampaign: null,
  aiSource: 'gemini',
  savedBenefits: [],
  visitHistory: [],
};

export function loadJourneyState(): PersistedJourneyState {
  if (typeof window === 'undefined') return { ...DEFAULT_JOURNEY_STATE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_JOURNEY_STATE };
    const parsed = JSON.parse(raw) as Partial<PersistedJourneyState>;

    // Validate persisted reservation still exists in the catalog & backfill newer fields if migrating
    const matchedRestaurant = parsed.reservation
      ? getRestaurantById(parsed.reservation.restaurantId)
      : undefined;
    let validReservation: Reservation | null =
      parsed.reservation && matchedRestaurant ? parsed.reservation : null;

    if (validReservation && matchedRestaurant) {
      const today = getUpcomingReservationDays()[0];
      const hasGuests =
        Array.isArray(validReservation.tableGuests) &&
        validReservation.tableGuests.length > 0;
      const resolvedMealPeriod =
        validReservation.mealPeriod ??
        inferMealPeriodFromTimeSlot(validReservation.timeSlot || '20:00');
      validReservation = {
        ...validReservation,
        dateIso: validReservation.dateIso || today.iso,
        dateLabel: validReservation.dateLabel || today.shortDate,
        mealPeriod: resolvedMealPeriod,
        seatingArea: validReservation.seatingArea || 'Principal',
        specialNote: validReservation.specialNote ?? '',
        bookingBenefit:
          validReservation.bookingBenefit ??
          getBookingBenefitForRestaurant(matchedRestaurant, resolvedMealPeriod),
        tableGuests: hasGuests
          ? validReservation.tableGuests
          : buildInitialTableGuests(
              validReservation.guests,
              validReservation.restrictions ?? []
            ),
      };
    }

    const validVibeResults = Array.isArray(parsed.vibeResults)
      ? parsed.vibeResults.filter((r) => Boolean(getRestaurantById(r.restaurantId)))
      : [];

    const activeAct =
      !validReservation && parsed.activeAct && parsed.activeAct > 1
        ? 1
        : parsed.activeAct ?? 1;

    const hydratedOrders: OrderItem[] =
      validReservation && Array.isArray(parsed.orderItems)
        ? parsed.orderItems.map((item) => ({
            ...item,
            orderedByGuestId: item.orderedByGuestId || 'host',
            orderedByName: item.orderedByName || 'Você',
            sharedWithTable: Boolean(item.sharedWithTable),
          }))
        : [];

    const validActiveGuestId =
      validReservation &&
      typeof parsed.activeGuestId === 'string' &&
      validReservation.tableGuests.some((g) => g.id === parsed.activeGuestId)
        ? parsed.activeGuestId
        : 'host';

    return {
      ...DEFAULT_JOURNEY_STATE,
      ...parsed,
      activeAct,
      reservation: validReservation,
      activeGuestId: validActiveGuestId,
      payFullTable: Boolean(parsed.payFullTable),
      vibeResults: validVibeResults,
      detectedLocation: parsed.detectedLocation ?? null,
      extractedGuests:
        typeof parsed.extractedGuests === 'number' ? parsed.extractedGuests : null,
      extractedCompanions: Array.isArray(parsed.extractedCompanions)
        ? parsed.extractedCompanions
        : [],
      detectedMealIntent: parsed.detectedMealIntent ?? null,
      restrictions: Array.isArray(parsed.restrictions) ? parsed.restrictions : [],
      orderItems: hydratedOrders,
      tableReviews:
        validReservation && Array.isArray(parsed.tableReviews)
          ? parsed.tableReviews
          : [],
      tablePayments:
        validReservation && Array.isArray(parsed.tablePayments)
          ? parsed.tablePayments
          : [],
      birthdayOptIns:
        validReservation && Array.isArray(parsed.birthdayOptIns)
          ? parsed.birthdayOptIns
          : [],
      sommelierRecommendation: validReservation ? parsed.sommelierRecommendation ?? null : null,
      feedbackTags: Array.isArray(parsed.feedbackTags) ? parsed.feedbackTags : [],
      savedBenefits: Array.isArray(parsed.savedBenefits) ? parsed.savedBenefits : [],
      visitHistory: Array.isArray(parsed.visitHistory) ? parsed.visitHistory : [],
    };
  } catch {
    return { ...DEFAULT_JOURNEY_STATE };
  }
}

export function sanitizeJourneyStateForStorage(
  state: PersistedJourneyState
): PersistedJourneyState {
  if (state.detectedLocation?.source === 'gps') {
    return {
      ...state,
      detectedLocation: null,
    };
  }
  return state;
}

export function saveJourneyState(state: PersistedJourneyState): void {
  if (typeof window === 'undefined') return;
  try {
    const safeState = sanitizeJourneyStateForStorage(state);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeState));
  } catch {
    // Ignore storage quota errors in sandboxed iframes
  }
}

export function resetCurrentJourneyOnly(
  prev: PersistedJourneyState
): PersistedJourneyState {
  const next: PersistedJourneyState = {
    ...DEFAULT_JOURNEY_STATE,
    savedBenefits: prev.savedBenefits,
    visitHistory: prev.visitHistory,
    aiSource: prev.aiSource,
  };
  saveJourneyState(next);
  return next;
}

export function clearAllPersistedData(): PersistedJourneyState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  clearSessionGuestLock();
  return { ...DEFAULT_JOURNEY_STATE };
}

export interface LockedSessionIdentity {
  guestId: string;
  isHost: boolean;
}

const SESSION_GUEST_PREFIX = 'ifood_session_guest_';
export const CLIENT_SESSION_ID_KEY = 'ifood_client_session_id';

export function generateClientSessionId(): string {
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getOrCreateClientSessionId(): string {
  if (typeof window === 'undefined') {
    return generateClientSessionId();
  }
  try {
    const existing = window.sessionStorage.getItem(CLIENT_SESSION_ID_KEY)?.trim();
    if (existing) return existing;
    const created = generateClientSessionId();
    window.sessionStorage.setItem(CLIENT_SESSION_ID_KEY, created);
    return created;
  } catch {
    return generateClientSessionId();
  }
}

export function rotateClientSessionId(): string {
  const created = generateClientSessionId();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(CLIENT_SESSION_ID_KEY, created);
    } catch {
      // Ignore storage errors
    }
  }
  return created;
}

export function getSessionGuestStorageKey(reservationCode: string): string {
  return `${SESSION_GUEST_PREFIX}${reservationCode.trim()}`;
}

export function loadSessionGuestLock(
  reservationCode: string
): LockedSessionIdentity | null {
  if (typeof window === 'undefined' || !reservationCode.trim()) return null;
  try {
    const raw = window.sessionStorage.getItem(
      getSessionGuestStorageKey(reservationCode)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockedSessionIdentity>;
    if (
      parsed &&
      typeof parsed.guestId === 'string' &&
      parsed.guestId.trim().length > 0 &&
      typeof parsed.isHost === 'boolean'
    ) {
      return {
        guestId: parsed.guestId,
        isHost: parsed.isHost,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSessionGuestLock(
  reservationCode: string,
  identity: LockedSessionIdentity
): void {
  if (typeof window === 'undefined' || !reservationCode.trim()) return;
  try {
    window.sessionStorage.setItem(
      getSessionGuestStorageKey(reservationCode),
      JSON.stringify(identity)
    );
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

export function clearSessionGuestLock(reservationCode?: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (reservationCode && reservationCode.trim()) {
      window.sessionStorage.removeItem(
        getSessionGuestStorageKey(reservationCode)
      );
      return;
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(SESSION_GUEST_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

