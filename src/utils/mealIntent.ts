import { normalizeGeoText } from '../data/spGeo.ts';
import type {
  CircadianMode,
  DetectedMealPeriod,
  MealIntent,
  MealPeriod,
} from '../types/journey.ts';

export const MEAL_PERIOD_ORDER: MealPeriod[] = ['almoco', 'happy_hour', 'jantar'];

export const MEAL_PERIOD_LABELS: Record<MealPeriod, string> = {
  almoco: 'Almoço',
  happy_hour: 'Happy Hour',
  jantar: 'Jantar',
};

export const MEAL_PERIOD_SLOTS: Record<MealPeriod, string[]> = {
  almoco: ['11:30', '12:00', '12:30', '13:00', '13:30', '14:00'],
  happy_hour: ['17:00', '17:30', '18:00', '18:30', '19:00'],
  jantar: ['19:00', '19:30', '20:00', '20:30', '21:00', '21:30'],
};

export const MEAL_PERIOD_DEFAULT_TIME: Record<MealPeriod, string> = {
  almoco: '12:30',
  happy_hour: '18:00',
  jantar: '20:00',
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasKeyword(normalized: string, term: string): boolean {
  const pattern = new RegExp(`(?:^|\\s)${escapeRegExp(term)}(?:\\s|$)`, 'i');
  return pattern.test(normalized);
}

interface ExtractedTime {
  hour: number;
  minute: number;
  formatted: string;
}

function extractExplicitTime(normalized: string): ExtractedTime | null {
  // Match patterns like "12h", "12h30", "12:30", "as 13h", "20h00", "18:00"
  const regex = /(?:^|\s)(?:as\s+)?(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?=\s|$)/i;
  const match = normalized.match(regex);
  if (!match) return null;

  const hour = Number(match[1]);
  const rawMinute = match[2] ? Number(match[2]) : 0;
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isFinite(rawMinute) || rawMinute < 0 || rawMinute > 59) return null;

  // Round minutes to nearest 30-min slot (00 or 30)
  const roundedMinute = rawMinute >= 15 && rawMinute < 45 ? 30 : 0;
  const adjustedHour = rawMinute >= 45 ? (hour + 1) % 24 : hour;

  const hh = String(adjustedHour).padStart(2, '0');
  const mm = String(roundedMinute).padStart(2, '0');
  return {
    hour: adjustedHour,
    minute: roundedMinute,
    formatted: `${hh}:${mm}`,
  };
}

/**
 * Extracts explicit meal period & preferred time slot from a natural-language search query.
 * Works accent-insensitively and strictly prioritizes explicit user intent over the device clock.
 */
export function detectMealIntent(query: string): MealIntent {
  const normalized = normalizeGeoText(query);
  if (!normalized) {
    return { period: 'indefinido', preferredTime: null };
  }

  const explicitTime = extractExplicitTime(normalized);

  // 1. Explicit Lunch keywords
  const lunchKeywords = ['almoco', 'almocar', 'executivo', 'meio dia'];
  const hasLunchKeyword = lunchKeywords.some((kw) => hasKeyword(normalized, kw));

  // 2. Explicit Happy Hour keywords
  const happyHourKeywords = ['happy hour', 'pos expediente', 'fim de tarde'];
  const hasHappyHourKeyword = happyHourKeywords.some((kw) => hasKeyword(normalized, kw));

  // 3. Explicit Dinner keywords
  const dinnerKeywords = ['jantar', 'janta', 'a noite', 'noite', 'date', 'romantico', 'romantica'];
  const hasDinnerKeyword = dinnerKeywords.some((kw) => hasKeyword(normalized, kw));

  // Resolve explicit time period if hour is in one of the canonical windows
  let periodFromHour: DetectedMealPeriod = 'indefinido';
  if (explicitTime) {
    if (explicitTime.hour >= 11 && explicitTime.hour <= 15) {
      periodFromHour = 'almoco';
    } else if (explicitTime.hour >= 17 && explicitTime.hour <= 18) {
      periodFromHour = 'happy_hour';
    } else if (explicitTime.hour >= 19 && explicitTime.hour <= 22) {
      periodFromHour = 'jantar';
    }
  }

  // Priority: explicit period keyword first (lunch -> happy_hour -> dinner), then explicit clock hour
  let period: DetectedMealPeriod = 'indefinido';
  if (hasLunchKeyword) {
    period = 'almoco';
  } else if (hasHappyHourKeyword) {
    period = 'happy_hour';
  } else if (hasDinnerKeyword) {
    period = 'jantar';
  } else if (periodFromHour !== 'indefinido') {
    period = periodFromHour;
  }

  let preferredTime: string | null = null;
  if (period !== 'indefinido') {
    const slots = MEAL_PERIOD_SLOTS[period];
    if (explicitTime && slots.includes(explicitTime.formatted)) {
      preferredTime = explicitTime.formatted;
    } else if (explicitTime && period === 'almoco' && explicitTime.hour >= 14) {
      preferredTime = '14:00';
    } else if (explicitTime && period === 'almoco' && explicitTime.hour <= 11) {
      preferredTime = '11:30';
    } else if (explicitTime && period === 'jantar' && explicitTime.hour >= 22) {
      preferredTime = '21:30';
    } else {
      preferredTime = MEAL_PERIOD_DEFAULT_TIME[period];
    }
  }

  return { period, preferredTime };
}

/**
 * Resolves the active reservation meal period:
 * - If user explicitly requested Almoço, Happy Hour, or Jantar, ALWAYS obey it (even in Night Mode!).
 * - Only fall back to circadianMode when the query period is 'indefinido'.
 */
export function resolveEffectiveMealPeriod(
  intent: MealIntent | null | undefined,
  circadianMode: CircadianMode
): MealPeriod {
  if (intent && intent.period !== 'indefinido') {
    return intent.period;
  }
  return circadianMode === 'day' ? 'almoco' : 'jantar';
}

export function getDefaultTimeForPeriod(
  period: MealPeriod,
  preferredTime?: string | null
): string {
  const slots = MEAL_PERIOD_SLOTS[period];
  if (preferredTime && slots.includes(preferredTime)) {
    return preferredTime;
  }
  return MEAL_PERIOD_DEFAULT_TIME[period];
}

export function inferMealPeriodFromTimeSlot(timeSlot: string): MealPeriod {
  const match = timeSlot.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 'jantar';
  const hour = Number(match[1]);
  if (hour >= 11 && hour <= 15) return 'almoco';
  if (hour >= 17 && hour <= 18) return 'happy_hour';
  return 'jantar';
}
