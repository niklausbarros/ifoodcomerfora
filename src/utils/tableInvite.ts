import { getMenuByRestaurantId, getRestaurantById } from '../data/mockData.ts';
import type {
  BookingBenefit,
  DietaryRestriction,
  MealPeriod,
  OrderItem,
  Reservation,
  Restaurant,
  SeatingArea,
  TableGuest,
} from '../types/journey.ts';
import { inferMealPeriodFromTimeSlot } from './mealIntent.ts';
import { getGuestDisplayLabel } from './metrics.ts';

export const MAX_TABLE_GUESTS = 10;

export const SEATING_AREAS: SeatingArea[] = [
  'Principal',
  'Varanda',
  'Área silenciosa',
  'Balcão',
];

export interface ReservationDayOption {
  iso: string;
  shortDate: string; // DD/MM
  dayNumber: string; // 27
  weekday: string; // Sexta
  isToday: boolean;
}

const WEEKDAYS_PT = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];

export function getUpcomingReservationDays(
  baseDate: Date = new Date(),
  count = 4
): ReservationDayOption[] {
  const days: ReservationDayOption[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    days.push({
      iso: `${yyyy}-${mm}-${dd}`,
      shortDate: `${dd}/${mm}`,
      dayNumber: dd,
      weekday: WEEKDAYS_PT[d.getDay()],
      isToday: i === 0,
    });
  }
  return days;
}

export function getBookingBenefitForRestaurant(
  restaurant: Restaurant,
  period: MealPeriod = 'jantar'
): BookingBenefit {
  if (period === 'almoco') {
    const lunchByConcept: Record<Restaurant['concept'], BookingBenefit> = {
      Italiana: {
        badge: 'Sobremesa por conta',
        rule: 'Sua reserva garante 1 sobremesa clássica da casa na compra de 2 pratos principais — Válido no almoço de seg a sex.',
      },
      Japonesa: {
        badge: 'Entrada cortesia',
        rule: 'Sua reserva garante 1 entrada da casa pra compartilhar na mesa — Válido no almoço de seg a sex.',
      },
      Parrilla: {
        badge: 'Sobremesa por conta',
        rule: 'Sua reserva garante 1 sobremesa da casa na compra de 2 cortes ou executivos — Válido no almoço.',
      },
      Hamburgueria: {
        badge: 'Suco ou refri grátis',
        rule: 'Sua reserva garante 1 pink lemonade ou suco natural na compra de 2 burgers — Válido no almoço.',
      },
      'Saudável & Fit': {
        badge: 'Suco cortesia',
        rule: 'Sua reserva garante 1 suco natural prensado na compra de 2 bowls ou grelhados — Válido no almoço de seg a sex.',
      },
      Pizzaria: {
        badge: 'Entrada cortesia',
        rule: 'Sua reserva garante 1 corniccione artesanal quentinho na chegada — Válido no almoço.',
      },
      'Nordestina & Raiz': {
        badge: 'Sobremesa por conta',
        rule: 'Sua reserva garante 1 sobremesa típica pra mesa na compra de 2 pratos principais — Válido no almoço.',
      },
      Árabe: {
        badge: 'Entrada cortesia',
        rule: 'Sua reserva garante 1 porção de homus com pão sírio quentinho na chegada — Válido no almoço.',
      },
      'Plant-Based': {
        badge: 'Suco cortesia',
        rule: 'Sua reserva garante 1 suco natural ou kombucha na compra de 2 pratos — Válido no almoço de seg a sex.',
      },
      'Bistrô & Mar': {
        badge: 'Entrada cortesia',
        rule: 'Sua reserva garante 1 entrada do chef na compra de 2 pratos executivos — Válido no almoço.',
      },
    };
    return (
      lunchByConcept[restaurant.concept] ?? {
        badge: 'Suco cortesia',
        rule: 'Sua reserva garante 1 suco natural ou sobremesa na compra de 2 pratos — Válido no almoço.',
      }
    );
  }

  if (period === 'happy_hour') {
    const hhByConcept: Record<Restaurant['concept'], BookingBenefit> = {
      Italiana: {
        badge: 'Drinque cortesia',
        rule: 'Sua reserva garante 1 spritz ou soda italiana na compra de 2 pratos ou petiscos — Válido no happy hour.',
      },
      Japonesa: {
        badge: 'Entrada pra dividir',
        rule: 'Sua reserva garante 1 porção de guioza ou edamame pra mesa — Válido no happy hour.',
      },
      Parrilla: {
        badge: 'Chopp grátis',
        rule: 'Sua reserva garante 1 chopp gelado na compra de 2 porções ou cortes — Válido no happy hour.',
      },
      Hamburgueria: {
        badge: 'Chopp cortesia',
        rule: 'Sua reserva garante 1 chopp artesanal ou pink lemonade na compra de 2 burgers — Válido no happy hour.',
      },
      'Saudável & Fit': {
        badge: 'Mocktail cortesia',
        rule: 'Sua reserva garante 1 mocktail refrescante ou kombucha na compra de 2 pedidos — Válido no happy hour.',
      },
      Pizzaria: {
        badge: 'Entrada pra dividir',
        rule: 'Sua reserva garante 1 corniccione artesanal do forno pra mesa — Válido no happy hour.',
      },
      'Nordestina & Raiz': {
        badge: 'Caipirinha cortesia',
        rule: 'Sua reserva garante 1 caipirinha ou cajuína da casa na compra de 2 petiscos — Válido no happy hour.',
      },
      Árabe: {
        badge: 'Entrada pra dividir',
        rule: 'Sua reserva garante 1 trio de pastas árabes com pão sírio pra mesa — Válido no happy hour.',
      },
      'Plant-Based': {
        badge: 'Drinque botânico grátis',
        rule: 'Sua reserva garante 1 drinque botânico ou mocktail na compra de 2 pratos — Válido no happy hour.',
      },
      'Bistrô & Mar': {
        badge: 'Taça cortesia',
        rule: 'Sua reserva garante 1 taça de vinho da casa na compra de 2 entradas ou pratos — Válido no happy hour.',
      },
    };
    return (
      hhByConcept[restaurant.concept] ?? {
        badge: 'Drinque cortesia',
        rule: 'Sua reserva garante 1 drinque ou chopp na compra de 2 pedidos — Válido no happy hour.',
      }
    );
  }

  const dinnerByConcept: Record<Restaurant['concept'], BookingBenefit> = {
    Italiana: {
      badge: 'Drinque ou vinho grátis',
      rule: 'Sua reserva garante 1 taça de vinho ou soda italiana na compra de 2 pratos principais — Válido no jantar.',
    },
    Japonesa: {
      badge: 'Entrada cortesia',
      rule: 'Sua reserva garante 1 entrada especial do sushiman pra compartilhar na mesa — Válido no jantar.',
    },
    Parrilla: {
      badge: 'Sobremesa por conta',
      rule: 'Sua reserva garante 1 sobremesa clássica da casa na compra de 2 cortes na brasa — Válido no jantar.',
    },
    Hamburgueria: {
      badge: 'Chopp ou drinque grátis',
      rule: 'Sua reserva garante 1 chopp ou pink lemonade na compra de 2 burgers — Válido no jantar.',
    },
    'Saudável & Fit': {
      badge: 'Bebida especial grátis',
      rule: 'Sua reserva garante 1 kombucha ou suco funcional na compra de 2 pratos — Válido no jantar.',
    },
    Pizzaria: {
      badge: 'Entrada cortesia',
      rule: 'Sua reserva garante 1 corniccione artesanal do forno a lenha na chegada — Válido no jantar.',
    },
    'Nordestina & Raiz': {
      badge: 'Sobremesa por conta',
      rule: 'Sua reserva garante 1 sobremesa típica pra mesa na compra de 2 pratos principais — Válido no jantar.',
    },
    Árabe: {
      badge: 'Entrada cortesia',
      rule: 'Sua reserva garante 1 porção de homus com pão sírio quentinho na chegada — Válido no jantar.',
    },
    'Plant-Based': {
      badge: 'Mocktail cortesia',
      rule: 'Sua reserva garante 1 mocktail botânico na compra de 2 pratos principais — Válido no jantar.',
    },
    'Bistrô & Mar': {
      badge: 'Sobremesa do chef',
      rule: 'Sua reserva garante 1 sobremesa do chef na compra de 2 pratos principais — Válido no jantar.',
    },
  };

  return (
    dinnerByConcept[restaurant.concept] ?? {
      badge: 'Bebida grátis',
      rule: 'Sua reserva garante 1 bebida especial na compra de 2 pratos principais — Válido no jantar.',
    }
  );
}

/**
 * Detects whether a booking benefit's rule requires 2+ dishes/people
 * (e.g., "na compra de 2 pratos principais") so solo (1-person) bookings
 * can display a discreet "Válido para 2+ pessoas" tag without blocking the flow.
 */
export function benefitRequiresTwoOrMore(rule?: string | null): boolean {
  if (!rule) return false;
  return /\b2\s+(?:pratos|cortes|burgers|bowls|pedidos|petiscos|por[cç][oõ]es|entradas|pessoas)\b|\b2\+\s*pessoas\b/i.test(
    rule
  );
}

const VALID_RESTRICTIONS = new Set<DietaryRestriction>([
  'Sem glúten',
  'Sem lactose',
  'Vegano',
  'Vegetariano',
]);

// Compact 1-char codes for dietary restrictions so even 10-guest links stay short
const RESTRICTION_TO_CODE: Record<DietaryRestriction, string> = {
  'Sem glúten': 'g',
  'Sem lactose': 'l',
  Vegano: 'v',
  Vegetariano: 't',
};

const CODE_TO_RESTRICTION: Record<string, DietaryRestriction> = {
  g: 'Sem glúten',
  l: 'Sem lactose',
  v: 'Vegano',
  t: 'Vegetariano',
};

export interface TableInviteGuestPayload {
  id: string;
  name: string;
  restrictions: DietaryRestriction[];
}

export interface TableInviteItemPayload {
  itemId: number;
  qty: number;
  guestId: string;
  shared?: boolean;
  viaUpsellIA?: boolean;
}

export interface TableInvitePayload {
  rid: string;
  code: string;
  time: string;
  mealPeriod?: MealPeriod;
  date?: string;
  dateIso?: string;
  area?: SeatingArea;
  note?: string;
  isBirthdayReservation?: boolean;
  birthdayMaxCap?: number;
  birthdayHostName?: string;
  guests: TableInviteGuestPayload[];
  items: TableInviteItemPayload[];
}

interface CompactWirePayload {
  r: string; // rid
  c: string; // code
  t: string; // time
  mp?: MealPeriod; // mealPeriod
  d?: string; // shortDate DD/MM
  di?: string; // dateIso YYYY-MM-DD
  a?: SeatingArea;
  n?: string; // specialNote
  b?: 1; // isBirthdayReservation
  bc?: number; // birthdayMaxCap
  bn?: string; // birthdayHostName
  g: Array<[string, string, string?]>; // [id, name, restrictionCodes]
  i?: Array<[number, number, string, number?, number?]>; // [itemId, qty, guestId, shared 0|1, viaUpsell 0|1]
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let idx = 0; idx < bytes.length; idx++) {
    binary += String.fromCharCode(bytes[idx]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let idx = 0; idx < binary.length; idx++) {
      bytes[idx] = binary.charCodeAt(idx);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function encodeTableInvite(state: TableInvitePayload): string {
  const compact: CompactWirePayload = {
    r: state.rid,
    c: state.code,
    t: state.time,
    ...(state.mealPeriod ? { mp: state.mealPeriod } : {}),
    ...(state.date ? { d: state.date } : {}),
    ...(state.dateIso ? { di: state.dateIso } : {}),
    ...(state.area && state.area !== 'Principal' ? { a: state.area } : {}),
    ...(state.note ? { n: state.note.slice(0, 120) } : {}),
    ...(state.isBirthdayReservation ? { b: 1 as const } : {}),
    ...(state.isBirthdayReservation && state.birthdayMaxCap
      ? { bc: state.birthdayMaxCap }
      : {}),
    ...(state.isBirthdayReservation && state.birthdayHostName?.trim()
      ? { bn: state.birthdayHostName.trim().slice(0, 40) }
      : {}),
    g: state.guests.slice(0, MAX_TABLE_GUESTS).map((guest, idx) => {
      const rCodes = guest.restrictions
        .map((r) => RESTRICTION_TO_CODE[r])
        .filter(Boolean)
        .join('');
      const isHost = guest.id === 'host' || idx === 0;
      const cleanName = isHost ? guest.name.trim() || 'Você' : guest.name.trim();
      return rCodes ? [guest.id, cleanName, rCodes] : [guest.id, cleanName];
    }),
    ...(state.items.length > 0
      ? {
          i: state.items.map((item) => {
            const tuple: [number, number, string, number?, number?] = [
              item.itemId,
              item.qty,
              item.guestId,
            ];
            if (item.shared || item.viaUpsellIA) {
              tuple.push(item.shared ? 1 : 0);
              if (item.viaUpsellIA) {
                tuple.push(1);
              }
            }
            return tuple;
          }),
        }
      : {}),
  };

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

function parseRestrictionsList(raw: unknown): DietaryRestriction[] {
  if (typeof raw === 'string') {
    return raw
      .split('')
      .map((ch) => CODE_TO_RESTRICTION[ch])
      .filter((r): r is DietaryRestriction => Boolean(r));
  }
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is DietaryRestriction =>
        typeof item === 'string' && VALID_RESTRICTIONS.has(item as DietaryRestriction)
    );
  }
  return [];
}

export function decodeTableInvite(encoded: string): TableInvitePayload | null {
  if (!encoded || typeof encoded !== 'string' || encoded.trim().length < 6) {
    return null;
  }

  try {
    const clean = decodeURIComponent(encoded.trim());
    const bytes = base64UrlToBytes(clean);
    const json = new TextDecoder().decode(bytes);
    const raw = JSON.parse(json) as Record<string, unknown>;

    if (!raw || typeof raw !== 'object') return null;

    // Support both ultra-compact wire format and readable JSON keys
    const rid =
      typeof raw.r === 'string'
        ? raw.r.trim()
        : typeof raw.rid === 'string'
          ? raw.rid.trim()
          : '';
    const code =
      typeof raw.c === 'string'
        ? raw.c.trim()
        : typeof raw.code === 'string'
          ? raw.code.trim()
          : '';
    const time =
      typeof raw.t === 'string'
        ? raw.t.trim()
        : typeof raw.time === 'string'
          ? raw.time.trim()
          : '20:00';

    if (!rid || !code) return null;

    const rawGuests = Array.isArray(raw.g)
      ? raw.g
      : Array.isArray(raw.guests)
        ? raw.guests
        : [];
    const guests: TableInviteGuestPayload[] = [];
    for (const entry of rawGuests) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
        const isHost = entry[0] === 'host' || guests.length === 0;
        const trimmed = entry[1].trim();
        guests.push({
          id: entry[0],
          name: isHost ? trimmed || 'Você' : trimmed,
          restrictions: parseRestrictionsList(entry[2]),
        });
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        if (typeof obj.id === 'string' && typeof obj.name === 'string') {
          const isHost = obj.id === 'host' || guests.length === 0;
          const trimmed = obj.name.trim();
          guests.push({
            id: obj.id,
            name: isHost ? trimmed || 'Você' : trimmed,
            restrictions: parseRestrictionsList(obj.restrictions),
          });
        }
      }
      if (guests.length >= MAX_TABLE_GUESTS) break;
    }

    if (guests.length === 0) return null;

    const rawItems = Array.isArray(raw.i)
      ? raw.i
      : Array.isArray(raw.items)
        ? raw.items
        : [];
    const items: TableInviteItemPayload[] = [];
    for (const entry of rawItems) {
      if (Array.isArray(entry) && Number.isFinite(Number(entry[0]))) {
        const itemId = Number(entry[0]);
        const qty = Math.max(1, Number(entry[1]) || 1);
        const guestId = typeof entry[2] === 'string' ? entry[2] : guests[0].id;
        items.push({
          itemId,
          qty,
          guestId,
          shared: Boolean(entry[3]),
          viaUpsellIA: Boolean(entry[4]),
        });
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const itemId = Number(obj.itemId);
        if (Number.isFinite(itemId)) {
          items.push({
            itemId,
            qty: Math.max(1, Number(obj.qty) || 1),
            guestId: typeof obj.guestId === 'string' ? obj.guestId : guests[0].id,
            shared: Boolean(obj.shared),
            viaUpsellIA: Boolean(obj.viaUpsellIA),
          });
        }
      }
    }

    const areaCandidate =
      typeof raw.a === 'string'
        ? raw.a
        : typeof raw.area === 'string'
          ? raw.area
          : 'Principal';
    const area: SeatingArea = SEATING_AREAS.includes(areaCandidate as SeatingArea)
      ? (areaCandidate as SeatingArea)
      : 'Principal';

    const rawMp =
      typeof raw.mp === 'string'
        ? raw.mp
        : typeof raw.mealPeriod === 'string'
          ? raw.mealPeriod
          : undefined;
    const mealPeriod: MealPeriod | undefined =
      rawMp === 'almoco' || rawMp === 'happy_hour' || rawMp === 'jantar'
        ? rawMp
        : undefined;

    return {
      rid,
      code,
      time,
      mealPeriod,
      date:
        typeof raw.d === 'string'
          ? raw.d
          : typeof raw.date === 'string'
            ? raw.date
            : undefined,
      dateIso:
        typeof raw.di === 'string'
          ? raw.di
          : typeof raw.dateIso === 'string'
            ? raw.dateIso
            : undefined,
      area,
      note:
        typeof raw.n === 'string'
          ? raw.n
          : typeof raw.note === 'string'
            ? raw.note
            : undefined,
      ...(raw.b === 1 || raw.isBirthdayReservation === true
        ? {
            isBirthdayReservation: true,
            birthdayMaxCap:
              typeof raw.bc === 'number' && raw.bc > 0
                ? raw.bc
                : typeof raw.birthdayMaxCap === 'number' && raw.birthdayMaxCap > 0
                  ? raw.birthdayMaxCap
                  : 120,
            ...(typeof raw.bn === 'string' && raw.bn.trim()
              ? { birthdayHostName: raw.bn.trim() }
              : typeof raw.birthdayHostName === 'string' &&
                  raw.birthdayHostName.trim()
                ? { birthdayHostName: raw.birthdayHostName.trim() }
                : {}),
          }
        : {}),
      guests,
      items,
    };
  } catch {
    return null;
  }
}

export function buildTableInvitePayloadFromState(
  reservation: Reservation,
  orderItems: OrderItem[]
): TableInvitePayload {
  return {
    rid: reservation.restaurantId,
    code: reservation.code,
    time: reservation.timeSlot,
    mealPeriod: reservation.mealPeriod,
    date: reservation.dateLabel,
    dateIso: reservation.dateIso,
    area: reservation.seatingArea,
    note: reservation.specialNote || undefined,
    ...(reservation.isBirthdayReservation
      ? {
          isBirthdayReservation: true,
          birthdayMaxCap: reservation.birthdayMaxCap ?? 120,
          ...(reservation.birthdayHostName?.trim()
            ? { birthdayHostName: reservation.birthdayHostName.trim() }
            : {}),
        }
      : {}),
    guests: reservation.tableGuests.map((g) => ({
      id: g.id,
      name: g.name,
      restrictions: g.restrictions,
    })),
    items: orderItems.map((item) => ({
      itemId: item.menuItemId,
      qty: item.quantity,
      guestId: item.orderedByGuestId,
      shared: Boolean(item.sharedWithTable),
      viaUpsellIA: item.viaUpsellIA,
    })),
  };
}

export function buildTableInviteLink(
  reservation: Reservation,
  orderItems: OrderItem[],
  baseUrlOverride?: string
): string {
  const payload = buildTableInvitePayloadFromState(reservation, orderItems);
  const encoded = encodeTableInvite(payload);
  const baseUrl =
    baseUrlOverride ??
    (typeof window !== 'undefined' && window.location
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://comerfora.ifood.com.br/');
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}code=${encodeURIComponent(reservation.code)}&mesa=${encodeURIComponent(encoded)}`;
}

export interface TableInviteMessageParams {
  restaurantName: string;
  neighborhood: string;
  time: string;
  benefit?: string | null;
  url: string;
  isBirthday?: boolean;
  hostName?: string | null;
}

function normalizeInviteHostName(hostName?: string | null): string {
  const clean = (hostName ?? '').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (lower === 'você' || lower === 'voce' || lower === 'você (titular)' || lower === 'voce (titular)') {
    return '';
  }
  return clean;
}

/**
 * Extracts the host's display name for invite messages (prioritizing birthdayHostName).
 */
export function resolveInviteHostName(reservation: Reservation): string {
  const fromBirthday = normalizeInviteHostName(reservation.birthdayHostName);
  if (fromBirthday) return fromBirthday;
  const hostGuest = reservation.tableGuests?.find((g) => g.isHost);
  return normalizeInviteHostName(hostGuest?.name);
}

/**
 * Builds the invite message body WITHOUT the trailing URL (ideal for navigator.share
 * where `url` is passed in its own field so mobile share sheets don't duplicate the link).
 */
export function buildTableInviteMessageWithoutUrl({
  restaurantName,
  neighborhood,
  time,
  benefit,
  isBirthday,
  hostName,
}: Omit<TableInviteMessageParams, 'url'>): string {
  const cleanHost = normalizeInviteHostName(hostName);
  const cleanBenefit = (benefit ?? '').trim();

  if (isBirthday) {
    const header = cleanHost
      ? `🎂 Vem comemorar o aniversário de *${cleanHost}* no *${restaurantName}* (${neighborhood}) às ${time}!`
      : `🎂 Vem comemorar meu aniversário no *${restaurantName}* (${neighborhood}) às ${time}!`;
    return [
      header,
      '🎉 Se fecharmos 8 pessoas na mesa, a conta do aniversariante sai por conta da casa.',
      '👇 Entra na mesa pelo link pra garantir seu lugar e pedir do seu celular:',
    ].join('\n');
  }

  const lines = [
    `🍽️ Bora comer no *${restaurantName}* (${neighborhood}) às ${time}?`,
  ];
  if (cleanBenefit) {
    lines.push(`🎁 Benefício da nossa mesa: ${cleanBenefit}`);
  }
  lines.push(
    '👇 Entra na mesa pelo link pra ver o cardápio e fazer seu pedido no celular:'
  );
  return lines.join('\n');
}

/**
 * Builds a complete, natural Portuguese group invite message including the table URL.
 */
export function buildTableInviteMessage(params: TableInviteMessageParams): string {
  const body = buildTableInviteMessageWithoutUrl(params);
  return `${body}\n${params.url}`;
}

/**
 * Builds the official WhatsApp deep-link URL (`https://wa.me/?text=...`).
 */
export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export interface HydratedInviteResult {
  reservation: Reservation;
  orderItems: OrderItem[];
  restaurant: Restaurant;
}

export function hydrateInvitePayload(
  payload: TableInvitePayload
): HydratedInviteResult | null {
  const restaurant = getRestaurantById(payload.rid);
  if (!restaurant) return null;

  const today = getUpcomingReservationDays()[0];
  const isBirthday = Boolean(
    payload.isBirthdayReservation && restaurant.birthdayFreeFor8
  );
  const tableGuests: TableGuest[] = payload.guests.map((g, idx) => {
    const isHost = g.id === 'host' || idx === 0;
    return {
      id: g.id,
      name: g.name,
      isHost,
      ...(isHost && isBirthday ? { isBirthdayPerson: true } : {}),
      restrictions: g.restrictions,
    };
  });

  const hostRestrictions = tableGuests[0]?.restrictions ?? [];

  const menu = getMenuByRestaurantId(restaurant.id);
  const menuById = new Map(menu.map((item) => [item.id, item]));

  const orderItems: OrderItem[] = [];
  for (const item of payload.items) {
    const menuItem = menuById.get(item.itemId);
    if (!menuItem) continue;
    const ownerIdx = tableGuests.findIndex((g) => g.id === item.guestId);
    const resolvedIdx = ownerIdx >= 0 ? ownerIdx : 0;
    const owner = tableGuests[resolvedIdx];
    orderItems.push({
      menuItemId: menuItem.id,
      name: menuItem.name,
      category: menuItem.category,
      price: menuItem.price,
      quantity: Math.max(1, item.qty),
      viaUpsellIA: Boolean(item.viaUpsellIA),
      orderedByGuestId: owner.id,
      orderedByName: getGuestDisplayLabel(owner, resolvedIdx),
      sharedWithTable: Boolean(item.shared),
    });
  }

  const resolvedTime = payload.time || '20:00';
  const resolvedPeriod: MealPeriod =
    payload.mealPeriod ?? inferMealPeriodFromTimeSlot(resolvedTime);

  const reservation: Reservation = {
    code: payload.code,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    neighborhood: restaurant.neighborhood,
    cuisine: restaurant.cuisine,
    dateIso: payload.dateIso ?? today.iso,
    dateLabel: payload.date ?? today.shortDate,
    timeSlot: resolvedTime,
    mealPeriod: resolvedPeriod,
    guests: tableGuests.length,
    seatingArea: payload.area ?? 'Principal',
    specialNote: payload.note ?? '',
    bookingBenefit: getBookingBenefitForRestaurant(restaurant, resolvedPeriod),
    restrictions: [...hostRestrictions],
    tableGuests,
    ...(isBirthday
      ? {
          isBirthdayReservation: true,
          birthdayMaxCap: payload.birthdayMaxCap ?? restaurant.birthdayMaxCap ?? 120,
          ...(payload.birthdayHostName?.trim()
            ? { birthdayHostName: payload.birthdayHostName.trim() }
            : {}),
        }
      : {}),
    createdAt: new Date().toISOString(),
  };

  return {
    reservation,
    orderItems,
    restaurant,
  };
}
