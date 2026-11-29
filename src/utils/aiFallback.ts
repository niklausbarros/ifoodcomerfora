import {
  activeLocationToSearchLocation,
  detectLocationInQuery,
  extractGuestCountFromQuery,
  FORBIDDEN_GENERIC_GEO_WORDS,
  formatExactDistanceShort,
  haversineDistanceKm,
  normalizeGeoText,
  type DetectedSearchLocation,
} from '../data/spGeo.ts';
import type {
  ActiveUserLocation,
  CrmCampaign,
  DietaryRestriction,
  ExtractedCompanion,
  MealIntent,
  MenuItem,
  OrderItem,
  Restaurant,
  SommelierItemSuggestion,
  SommelierRecommendation,
  VibeMatchResult,
} from '../types/journey.ts';
import {
  extractBudgetIntent,
  extractCompanionsFallback,
  resolveEffectiveGuestCount,
  type BudgetIntent,
} from './companionExtractor.ts';
import { buildAllergenNote, isItemCompatibleWithRestrictions } from './dietary.ts';
import { detectMealIntent } from './mealIntent.ts';
import {
  calculateCouponRule,
  calculateOrderMetrics,
  calculateReturnEconomics,
  DEFAULT_BIRTHDAY_MAX_CAP,
  detectBirthdayIntent,
  generateCouponCode,
} from './metrics.ts';

function normalizeText(value: string): string {
  return normalizeGeoText(value);
}

const CONCEPT_SYNONYMS: Record<string, string[]> = {
  Italiana: ['italiana', 'italiano', 'massa', 'massas', 'risoto', 'cantina', 'pasta', 'osteria', 'trattoria'],
  Japonesa: ['japonesa', 'japones', 'japa', 'sushi', 'sashimi', 'lamen', 'ramen', 'izakaya', 'temaki'],
  Parrilla: ['parrilla', 'carne', 'churrasco', 'churras', 'brasa', 'steak', 'ancho', 'picanha', 'corte'],
  Hamburgueria: ['hamburguer', 'hamburgueria', 'burger', 'smash', 'lanche', 'chopp', 'cheddar'],
  'Saudável & Fit': ['saudavel', 'fit', 'bowl', 'leve', 'salada', 'grelhado', 'dieta', 'poke'],
  Pizzaria: ['pizza', 'pizzaria', 'forno', 'forneria', 'margherita'],
  'Nordestina & Raiz': ['nordestina', 'nordestino', 'baiao', 'brasileira', 'mineira', 'feijao', 'raiz', 'caseira'],
  Árabe: ['arabe', 'esfiha', 'kibe', 'kafta', 'homus', 'falafel', 'mezze', 'shawarma', 'libanesa'],
  'Plant-Based': ['vegano', 'vegana', 'plant', 'vegetariano', 'vegetariana', 'horta', 'botanica'],
  'Bistrô & Mar': ['bistro', 'francesa', 'frances', 'peixe', 'frutos do mar', 'camarao', 'vinho', 'vinhos', 'romantico', 'especial'],
};

export interface GeoCandidateRestaurant extends Restaurant {
  distanceKm?: number;
}

export interface GeoPreFilterOutput {
  candidates: GeoCandidateRestaurant[];
  detectedLocation: DetectedSearchLocation | null;
  extractedGuests: number | null;
  extractedCompanions: ExtractedCompanion[];
  budgetIntent: BudgetIntent | null;
  detectedMealIntent: MealIntent;
}

interface ScoredCandidate {
  restaurant: GeoCandidateRestaurant;
  score: number;
  matchedReasons: string[];
}

function isAffordableQuery(normalizedQuery: string): boolean {
  return (
    normalizedQuery.includes('barato') ||
    normalizedQuery.includes('baratinho') ||
    normalizedQuery.includes('em conta') ||
    normalizedQuery.includes('economico') ||
    normalizedQuery.includes('custo') ||
    normalizedQuery.includes('bom e barato')
  );
}

function matchesDietaryAll(
  restaurant: Restaurant,
  normalizedRestrictions: string[]
): boolean {
  if (normalizedRestrictions.length === 0) return true;
  const restTags = restaurant.tags.map(normalizeText);
  return normalizedRestrictions.every((r) => restTags.includes(r));
}

function buildGeographicPool(
  allRestaurants: Restaurant[],
  detectedLocation: DetectedSearchLocation | null,
  normalizedRestrictions: string[],
  maxBudget: number | null,
  affordableIntent: boolean
): GeoCandidateRestaurant[] {
  if (!detectedLocation) {
    return allRestaurants.map((r) => ({ ...r }));
  }

  // Macro-region query ("zona sul", "zona oeste", "zona leste", "zona norte", "abc")
  if (detectedLocation.kind === 'macro') {
    const inZone = allRestaurants
      .filter((r) => r.zona === detectedLocation.zona)
      .map((r) => ({
        ...r,
        distanceKm: haversineDistanceKm(
          detectedLocation.lat,
          detectedLocation.lng,
          r.lat,
          r.lng
        ),
      }));

    if (inZone.length > 0) {
      return inZone;
    }
  }

  // Specific neighborhood / avenue / pole query -> strict Haversine radius tiers
  const withDistance: Array<GeoCandidateRestaurant & { distanceKm: number }> = allRestaurants.map(
    (r) => ({
      ...r,
      distanceKm: haversineDistanceKm(
        detectedLocation.lat,
        detectedLocation.lng,
        r.lat,
        r.lng
      ),
    })
  );

  const meetsNonGeoConstraints = (r: GeoCandidateRestaurant): boolean => {
    if (!matchesDietaryAll(r, normalizedRestrictions)) return false;
    if (maxBudget !== null && r.avgTicket > maxBudget + 10) return false;
    if (affordableIntent && maxBudget === null && r.avgTicket > 75) return false;
    return true;
  };

  // Tier 1: <= 3.5 km (highest priority)
  const within35 = withDistance.filter((r) => r.distanceKm <= 3.5);
  const matching35 = within35.filter(meetsNonGeoConstraints);
  if (matching35.length >= 10 || (within35.length >= 10 && matching35.length >= 3)) {
    return within35;
  }

  // Tier 2: expand smoothly to <= 5.0 km if < 10 options satisfy constraints
  const within50 = withDistance.filter((r) => r.distanceKm <= 5.0);
  const matching50 = within50.filter(meetsNonGeoConstraints);
  if (within50.length >= 3 && (matching50.length >= 3 || within50.length >= 10)) {
    return within50;
  }

  // Tier 3: hard cap at <= 6.0 km for São Paulo neighborhoods (NEVER leak distant regions like Osasco/Tatuapé!)
  const within60 = withDistance.filter((r) => r.distanceKm <= 6.0);
  if (within60.length > 0) {
    return within60;
  }

  // Graceful fallback ONLY when 0 catalog hubs exist within 6 km (e.g. outer Grande SP cities like Alphaville / Guarulhos / ABC)
  return [...withDistance]
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 15);
}

function scoreRestaurantsForQuery(
  query: string,
  restrictions: DietaryRestriction[],
  pool: GeoCandidateRestaurant[],
  detectedLocation: DetectedSearchLocation | null,
  budgetIntent: BudgetIntent | null
): ScoredCandidate[] {
  const normalizedQuery = normalizeText(query);
  // Strip generic geo prefixes ("vila", "jardim", "centro", etc.) from free-token overlap so they NEVER cause false positives!
  const queryTokens = normalizedQuery
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !FORBIDDEN_GENERIC_GEO_WORDS.has(token));
  const maxBudget = budgetIntent?.perPersonMax ?? null;
  const affordableIntent = isAffordableQuery(normalizedQuery);
  const birthdayIntent = detectBirthdayIntent(query);
  const normalizedRestrictions = restrictions.map(normalizeText);

  const scored: ScoredCandidate[] = pool.map((restaurant) => {
    let score = 40;
    const haystack = normalizeText(
      `${restaurant.concept} ${restaurant.cuisine} ${restaurant.vibe} ${restaurant.tags.join(' ')}`
    );
    const restaurantTagsNorm = restaurant.tags.map(normalizeText);
    const matchedReasons: string[] = [];

    // 1. Proximity score (Haversine distance when a location was detected)
    if (detectedLocation && typeof restaurant.distanceKm === 'number') {
      const dist = restaurant.distanceKm;
      if (detectedLocation.kind === 'place') {
        if (dist < 0.8) {
          score += 52;
        } else if (dist <= 1.8) {
          score += 36;
        } else if (dist <= 3.0) {
          score += 22;
        } else if (dist <= 4.5) {
          score += 10;
        } else {
          score += 2;
        }
        // Smooth linear tie-breaker by distance
        score -= dist * 4.5;
      } else {
        // Macro-zone: smaller proximity tie-breaker
        score += 20 - Math.min(12, dist * 1.2);
      }
    }

    // 2. Concept / cuisine keyword matching
    const conceptTerms = CONCEPT_SYNONYMS[restaurant.concept] ?? [];
    const conceptHit = conceptTerms.some((term) => normalizedQuery.includes(term));
    if (conceptHit) {
      score += 36;
      matchedReasons.push(`capricha na cozinha ${restaurant.cuisine.toLowerCase()}`);
    }

    // 3. Token overlap (strictly against cuisine/vibe/tags — NEVER raw neighborhood prefix words)
    for (const token of queryTokens) {
      if (haystack.includes(token)) {
        score += 6;
      }
      if (restaurantTagsNorm.some((t) => t === token || t.includes(token))) {
        score += 5;
      }
    }

    // 4. Vibe & occasion intent signals
    if (
      normalizedQuery.includes('tranquil') ||
      normalizedQuery.includes('reuniao') ||
      normalizedQuery.includes('silencioso') ||
      normalizedQuery.includes('executivo') ||
      normalizedQuery.includes('negocio')
    ) {
      if (
        restaurantTagsNorm.includes('executivo') ||
        restaurantTagsNorm.includes('silencioso') ||
        restaurantTagsNorm.includes('reuniao') ||
        restaurant.concept === 'Italiana' ||
        restaurant.concept === 'Bistrô & Mar'
      ) {
        score += 22;
        matchedReasons.push('tem ambiente tranquilo pra conversar sem pressa');
      }
    }

    if (
      normalizedQuery.includes('perto de casa') ||
      normalizedQuery.includes('acolhedor') ||
      normalizedQuery.includes('gostoso') ||
      normalizedQuery.includes('delivery') ||
      normalizedQuery.includes('familia')
    ) {
      if (restaurantTagsNorm.includes('acolhedor') || restaurantTagsNorm.includes('familiar')) {
        score += 18;
        matchedReasons.push('tem clima acolhedor e comida reconfortante');
      }
    }

    if (
      normalizedQuery.includes('especial') ||
      normalizedQuery.includes('vinho') ||
      normalizedQuery.includes('impressionar') ||
      normalizedQuery.includes('romantico') ||
      normalizedQuery.includes('celebrar')
    ) {
      if (
        restaurantTagsNorm.includes('vinhos') ||
        restaurantTagsNorm.includes('alta gastronomia') ||
        restaurantTagsNorm.includes('exclusivo')
      ) {
        score += 28;
        matchedReasons.push('tem carta de vinhos caprichada e clima especial');
      }
    }

    if (birthdayIntent) {
      if (restaurant.birthdayFreeFor8) {
        const cap = restaurant.birthdayMaxCap ?? DEFAULT_BIRTHDAY_MAX_CAP;
        score += 48;
        matchedReasons.push(
          `dá a conta do aniversariante grátis com 8+ pessoas (até R$ ${cap})`
        );
      } else {
        score -= 8;
      }
    }

    const mealIntent = detectMealIntent(query);

    if (affordableIntent || normalizedQuery.includes('rapido')) {
      if (restaurant.avgTicket <= 58 || restaurantTagsNorm.includes('economico')) {
        score += 26;
        if (mealIntent.period === 'jantar') {
          matchedReasons.push('entrega jantar gostoso que cabe no bolso');
        } else if (mealIntent.period === 'happy_hour') {
          matchedReasons.push('entrega petiscos e bebidas que cabem no bolso pro happy hour');
        } else {
          matchedReasons.push('entrega almoço bom, rápido e que cabe no bolso');
        }
      } else if (restaurant.avgTicket <= 78) {
        score += 8;
      } else if (affordableIntent) {
        score -= 18;
      }
    }

    if (mealIntent.period === 'happy_hour') {
      if (
        restaurantTagsNorm.includes('descontraido') ||
        restaurantTagsNorm.includes('happy hour') ||
        restaurant.concept === 'Hamburgueria' ||
        restaurant.concept === 'Pizzaria' ||
        restaurant.concept === 'Japonesa'
      ) {
        score += 14;
        matchedReasons.push('tem clima descontraído ótimo pro happy hour');
      }
    } else if (mealIntent.period === 'almoco' && matchedReasons.length === 0) {
      if (restaurantTagsNorm.includes('executivo') || restaurant.avgTicket <= 75) {
        matchedReasons.push('é uma ótima pedida pro almoço');
      }
    }

    // 5. Explicit budget ceiling (per-person or group total divided by guests)
    if (maxBudget !== null) {
      if (restaurant.avgTicket <= maxBudget) {
        score += 38;
        if (budgetIntent?.mode === 'group_total' && budgetIntent.guestCountUsed) {
          matchedReasons.push(
            `cabe no orçamento de ~R$ ${maxBudget}/pessoa (até R$ ${budgetIntent.rawAmount} pra ${budgetIntent.guestCountUsed} pessoas)`
          );
        } else {
          matchedReasons.push(
            `cabe no orçamento de até R$ ${maxBudget}/pessoa (média ~R$ ${Math.round(restaurant.avgTicket)}/pessoa)`
          );
        }
      } else if (restaurant.avgTicket <= maxBudget + 12) {
        score += 6;
      } else {
        score -= 34;
      }
    }

    // 6. Dietary restrictions
    let restrictionHits = 0;
    for (const r of normalizedRestrictions) {
      if (restaurantTagsNorm.includes(r)) {
        score += 22;
        restrictionHits += 1;
      } else {
        score -= 18;
      }
    }
    if (restrictions.length > 0 && restrictionHits === restrictions.length) {
      matchedReasons.push(`tem ótimas opções ${restrictions.join(' e ').toLowerCase()}`);
    }

    return {
      restaurant,
      score,
      matchedReasons: Array.from(new Set(matchedReasons)),
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
    const distA = a.restaurant.distanceKm ?? 0;
    const distB = b.restaurant.distanceKm ?? 0;
    if (distA !== distB) return distA - distB;
    return a.restaurant.id.localeCompare(b.restaurant.id);
  });

  return scored;
}

/**
 * Full Stage 1 geographic engine with 3-level Priority Rule:
 * 1. Explicit neighborhood / hub / macro-zone written in the query (highest priority)
 * 2. Active user location (GPS or manually selected neighborhood) when query cites no neighborhood
 * 3. Entire SP + Grande SP catalog when neither is provided
 */
export function preFilterRestaurantsWithGeo(
  query: string,
  restrictions: DietaryRestriction[],
  allRestaurants: Restaurant[],
  limit = 15,
  activeLocation?: ActiveUserLocation | null
): GeoPreFilterOutput {
  const queryLocation = detectLocationInQuery(query);
  const detectedLocation: DetectedSearchLocation | null = queryLocation
    ? { ...queryLocation, source: 'query' }
    : activeLocation
      ? activeLocationToSearchLocation(activeLocation)
      : null;

  const explicitGuests = extractGuestCountFromQuery(query);
  const extractedCompanions = extractCompanionsFallback(query);
  const extractedGuests = resolveEffectiveGuestCount(
    explicitGuests,
    extractedCompanions
  );
  const budgetIntent = extractBudgetIntent(query, extractedGuests);
  const detectedMealIntent = detectMealIntent(query);
  const normalizedQuery = normalizeText(query);
  const maxBudget = budgetIntent?.perPersonMax ?? null;
  const affordableIntent = isAffordableQuery(normalizedQuery);
  const normalizedRestrictions = restrictions.map(normalizeText);

  const geoPool = buildGeographicPool(
    allRestaurants,
    detectedLocation,
    normalizedRestrictions,
    maxBudget,
    affordableIntent
  );

  const scored = scoreRestaurantsForQuery(
    query,
    restrictions,
    geoPool,
    detectedLocation,
    budgetIntent
  );
  return {
    candidates: scored.slice(0, limit).map((entry) => entry.restaurant),
    detectedLocation,
    extractedGuests,
    extractedCompanions,
    budgetIntent,
    detectedMealIntent,
  };
}

/**
 * Backwards-compatible Stage 1 pre-filter returning the top 15 geo-annotated candidates.
 */
export function preFilterRestaurants(
  query: string,
  restrictions: DietaryRestriction[],
  allRestaurants: Restaurant[],
  limit = 15,
  activeLocation?: ActiveUserLocation | null
): GeoCandidateRestaurant[] {
  return preFilterRestaurantsWithGeo(
    query,
    restrictions,
    allRestaurants,
    limit,
    activeLocation
  ).candidates;
}

function buildNaturalProximityReason(
  restaurant: GeoCandidateRestaurant,
  detectedLocation: DetectedSearchLocation | null,
  matchedReasons: string[],
  mealPeriod?: MealIntent['period']
): string {
  const mealPhrase =
    mealPeriod === 'almoco'
      ? 'pro seu almoço'
      : mealPeriod === 'happy_hour'
        ? 'pro seu happy hour'
        : mealPeriod === 'jantar'
          ? 'pro seu jantar'
          : '';

  const roundedAvg = Math.round(restaurant.avgTicket);
  const fallbackDetail = mealPhrase
    ? `combina muito ${mealPhrase} (${restaurant.cuisine.toLowerCase()}, ~R$ ${roundedAvg}/pessoa)`
    : `${restaurant.vibe.toLowerCase()} (~R$ ${roundedAvg}/pessoa)`;

  const detail =
    matchedReasons.length > 0
      ? matchedReasons.slice(0, 2).join(' e ')
      : fallbackDetail;

  if (detectedLocation && typeof restaurant.distanceKm === 'number') {
    if (detectedLocation.kind === 'place') {
      if (detectedLocation.source === 'gps') {
        const distShort = formatExactDistanceShort(restaurant.distanceKm);
        return `Fica em ${restaurant.neighborhood}, a só ${distShort} de você, e ${detail}.`;
      }
      if (restaurant.distanceKm < 0.8) {
        const lowerPrep =
          detectedLocation.inLabel.charAt(0).toLowerCase() +
          detectedLocation.inLabel.slice(1);
        return `Fica ${lowerPrep} e ${detail}.`;
      }
      const kmLabel = restaurant.distanceKm.toFixed(1).replace('.', ',');
      return `Fica em ${restaurant.neighborhood}, a só ${kmLabel} km ${detectedLocation.fromLabel}, e ${detail}.`;
    }
    return `Ótima pedida em ${restaurant.neighborhood} (${detectedLocation.name}): ${detail}.`;
  }

  return matchedReasons.length > 0
    ? `Ótima pedida${mealPhrase ? ` ${mealPhrase}` : ''} porque ${detail}.`
    : `${restaurant.vibe} — destaque em ${restaurant.neighborhood} (~R$ ${roundedAvg}/pessoa).`;
}

export function fallbackVibeSearch(
  query: string,
  restrictions: DietaryRestriction[],
  restaurants: GeoCandidateRestaurant[],
  detectedLocationOverride?: DetectedSearchLocation | null
): VibeMatchResult[] {
  const detectedLocation =
    detectedLocationOverride !== undefined
      ? detectedLocationOverride
      : detectLocationInQuery(query);

  // Ensure every candidate carries exact Haversine distanceKm when a location is active
  const hydratedPool: GeoCandidateRestaurant[] = restaurants.map((r) => {
    if (detectedLocation && typeof r.distanceKm !== 'number') {
      return {
        ...r,
        distanceKm: haversineDistanceKm(
          detectedLocation.lat,
          detectedLocation.lng,
          r.lat,
          r.lng
        ),
      };
    }
    return r;
  });

  // If caller passed the full catalog without pre-filtering, still enforce the Haversine radius!
  const normalizedQuery = normalizeText(query);
  const explicitGuests = extractGuestCountFromQuery(query);
  const fallbackCompanions = extractCompanionsFallback(query);
  const effectiveGuests = resolveEffectiveGuestCount(
    explicitGuests,
    fallbackCompanions
  );
  const budgetIntent = extractBudgetIntent(query, effectiveGuests);
  const maxBudget = budgetIntent?.perPersonMax ?? null;
  const affordableIntent = isAffordableQuery(normalizedQuery);
  const normalizedRestrictions = restrictions.map(normalizeText);
  const effectivePool =
    hydratedPool.length > 20 && detectedLocation
      ? buildGeographicPool(
          hydratedPool,
          detectedLocation,
          normalizedRestrictions,
          maxBudget,
          affordableIntent
        )
      : hydratedPool;

  const scored = scoreRestaurantsForQuery(
    query,
    restrictions,
    effectivePool,
    detectedLocation,
    budgetIntent
  );

  // Pick top 3 preferring 3 distinct concepts (ensuring culinary diversity AND distinct cover images!)
  const chosen: ScoredCandidate[] = [];
  const usedConcepts = new Set<string>();

  for (const entry of scored) {
    if (chosen.length === 3) break;
    const isCloseToLeader = chosen.length === 0 || scored[0].score - entry.score <= 26;
    if (!usedConcepts.has(entry.restaurant.concept) && isCloseToLeader) {
      chosen.push(entry);
      usedConcepts.add(entry.restaurant.concept);
    }
  }

  for (const entry of scored) {
    if (chosen.length === 3) break;
    if (!chosen.some((c) => c.restaurant.id === entry.restaurant.id)) {
      chosen.push(entry);
    }
  }

  const topRaw = Math.max(chosen[0]?.score ?? 100, 1);
  const mealIntent = detectMealIntent(query);

  return chosen.slice(0, 3).map((entry, index) => {
    const normalizedScore = Math.max(
      78,
      Math.min(98, Math.round(97 - index * 3 - Math.max(0, (topRaw - entry.score) * 0.16)))
    );

    const reasonText = buildNaturalProximityReason(
      entry.restaurant,
      detectedLocation,
      entry.matchedReasons,
      mealIntent.period
    );

    const vibeTag = entry.restaurant.vibe.split(',')[0].trim();

    return {
      restaurantId: entry.restaurant.id,
      matchScore: normalizedScore,
      motivoMatch: reasonText,
      destaqueVibe: vibeTag.length > 36 ? `${vibeTag.slice(0, 33)}...` : vibeTag,
      ...(typeof entry.restaurant.distanceKm === 'number'
        ? { distanceKm: entry.restaurant.distanceKm }
        : {}),
    };
  });
}

export function validateAndHydrateVibeSearch(
  rawResults: unknown,
  query: string,
  restrictions: DietaryRestriction[],
  candidateRestaurants: GeoCandidateRestaurant[],
  detectedLocationOverride?: DetectedSearchLocation | null
): { results: VibeMatchResult[]; hadInvalidIds: boolean } {
  const detectedLocation =
    detectedLocationOverride !== undefined
      ? detectedLocationOverride
      : detectLocationInQuery(query);

  const byId = new Map<string, GeoCandidateRestaurant>(
    candidateRestaurants.map((r) => [r.id, r])
  );
  const seen = new Set<string>();
  const sanitized: VibeMatchResult[] = [];
  let hadInvalidIds = false;

  if (Array.isArray(rawResults)) {
    for (const item of rawResults) {
      if (!item || typeof item !== 'object') {
        hadInvalidIds = true;
        continue;
      }
      const record = item as Record<string, unknown>;
      const id =
        typeof record.restaurantId === 'string' ? record.restaurantId.trim().toUpperCase() : '';
      const rest = byId.get(id);
      if (!rest || seen.has(id)) {
        hadInvalidIds = true;
        continue;
      }
      seen.add(id);

      const rawScore = Number(record.matchScore);
      const matchScore = Number.isFinite(rawScore)
        ? Math.max(70, Math.min(99, Math.round(rawScore)))
        : 94 - sanitized.length * 3;

      const distanceKm =
        typeof rest.distanceKm === 'number'
          ? rest.distanceKm
          : detectedLocation
            ? haversineDistanceKm(detectedLocation.lat, detectedLocation.lng, rest.lat, rest.lng)
            : undefined;

      const motivoMatch =
        typeof record.motivoMatch === 'string' && record.motivoMatch.trim().length > 8
          ? record.motivoMatch.trim()
          : buildNaturalProximityReason(
              { ...rest, distanceKm },
              detectedLocation,
              [],
              detectMealIntent(query).period
            );

      const destaqueVibe =
        typeof record.destaqueVibe === 'string' && record.destaqueVibe.trim().length > 2
          ? record.destaqueVibe.trim().slice(0, 42)
          : rest.cuisine;

      sanitized.push({
        restaurantId: id,
        matchScore,
        motivoMatch,
        destaqueVibe,
        ...(typeof distanceKm === 'number' ? { distanceKm } : {}),
      });

      if (sanitized.length === 3) break;
    }
  } else {
    hadInvalidIds = true;
  }

  if (sanitized.length < 3) {
    const fallback = fallbackVibeSearch(
      query,
      restrictions,
      candidateRestaurants,
      detectedLocation
    );
    for (const fb of fallback) {
      if (!seen.has(fb.restaurantId)) {
        seen.add(fb.restaurantId);
        sanitized.push(fb);
      }
      if (sanitized.length === 3) break;
    }
  }

  return { results: sanitized.slice(0, 3), hadInvalidIds };
}

function pickSmartBeverage(
  compatibleDrinks: MenuItem[],
  restaurant: Restaurant,
  mainDishes: MenuItem[]
): MenuItem | null {
  if (compatibleDrinks.length === 0) return null;

  // Prefer signature/specialty drinks, natural juices, craft sodas, beers, cocktails, or wines based on concept & dish
  const dishText = normalizeText(mainDishes.map((d) => `${d.name} ${d.description}`).join(' '));
  const nonPlainWater = compatibleDrinks.filter(
    (d) => !normalizeText(d.name).startsWith('agua mineral')
  );
  const pool = nonPlainWater.length > 0 ? nonPlainWater : compatibleDrinks;

  const findByTerms = (terms: string[]) =>
    pool.find((d) => terms.some((t) => normalizeText(d.name).includes(t)));

  // Concept-aware diverse pairing (never defaults only to wine!)
  if (restaurant.concept === 'Saudável & Fit' || restaurant.concept === 'Plant-Based') {
    return (
      findByTerms(['suco verde', 'kombucha', 'mocktail', 'abacaxi', 'cha mate', 'melancia']) ??
      pool[0]
    );
  }
  if (restaurant.concept === 'Hamburgueria') {
    return (
      findByTerms(['ipa', 'pink lemonade', 'soda', 'chopp', 'guarana']) ??
      pool[0]
    );
  }
  if (restaurant.concept === 'Japonesa') {
    if (dishText.includes('ramen') || dishText.includes('lamen') || dishText.includes('frango')) {
      return findByTerms(['cha gelado', 'highball', 'lager', 'lichia']) ?? pool[0];
    }
    return findByTerms(['highball', 'saque', 'lichia', 'cha gelado']) ?? pool[0];
  }
  if (restaurant.concept === 'Árabe') {
    return findByTerms(['agua de rosas', 'hortela', 'roma', 'syrah']) ?? pool[0];
  }
  if (restaurant.concept === 'Nordestina & Raiz') {
    return findByTerms(['rapadura', 'caipirinha', 'caja', 'cerveja']) ?? pool[0];
  }
  if (restaurant.concept === 'Pizzaria') {
    return findByTerms(['aperol', 'soda italiana', 'chopp', 'primitivo']) ?? pool[0];
  }
  if (dishText.includes('peixe') || dishText.includes('camarao') || dishText.includes('robalo') || dishText.includes('polvo')) {
    return findByTerms(['sauvignon', 'pinot grigio', 'soda', 'abacaxi', 'spritz']) ?? pool[0];
  }
  // Italiana / Parrilla / Bistrô & Mar: choose between signature wine, cocktail, or artisanal soda
  return (
    findByTerms(['chianti', 'malbec', 'pinot', 'aperol', 'soda italiana', 'gin']) ??
    pool[pool.length - 1]
  );
}

export interface SommelierGuestContext {
  activeGuestName: string;
  isHost: boolean;
  guestCount: number;
  tableDishNames?: string[];
}

export interface CrmCampaignOptions {
  spentOverride?: number;
  evaluatorName?: string;
  isHost?: boolean;
}

export function fallbackSommelier(
  mainDishes: MenuItem[],
  restaurant: Restaurant,
  restaurantItems: MenuItem[],
  restrictions: DietaryRestriction[],
  guestContext?: SommelierGuestContext
): SommelierRecommendation {
  const drinks = restaurantItems.filter((item) => item.category === 'Bebida');
  const desserts = restaurantItems.filter((item) => item.category === 'Sobremesa');

  const compatibleDrinks = drinks.filter((d) =>
    isItemCompatibleWithRestrictions(d, restrictions)
  );
  const compatibleDesserts = desserts.filter((d) =>
    isItemCompatibleWithRestrictions(d, restrictions)
  );

  const chosenDrink = pickSmartBeverage(
    compatibleDrinks.length > 0 ? compatibleDrinks : restrictions.length === 0 ? drinks : [],
    restaurant,
    mainDishes
  );

  const dessertPool =
    compatibleDesserts.length > 0
      ? compatibleDesserts
      : restrictions.length === 0
        ? desserts
        : [];
  const chosenDessert =
    dessertPool[(mainDishes[0]?.id ?? 0) % Math.max(1, dessertPool.length)] ?? null;

  const mainDishName = mainDishes[0]?.name ?? `o pedido no ${restaurant.name}`;
  const isFriend = Boolean(guestContext && !guestContext.isHost && guestContext.activeGuestName);
  const guestName = guestContext?.activeGuestName?.trim() || 'Você';
  const isGroupTable = Boolean(guestContext && guestContext.guestCount > 1);
  const restrictionSnippet =
    restrictions.length > 0
      ? ` e prefere ${restrictions.join(' e ').toLowerCase()}`
      : '';

  const drinkPitch = chosenDrink
    ? isFriend
      ? `Pra ${guestName}, que pediu ${mainDishName}${restrictionSnippet}, ${chosenDrink.name} vai super bem pra equilibrar o sabor sem errar.`
      : isGroupTable
        ? `Com ${mainDishName}, ${chosenDrink.name} vai super bem pra acompanhar seu prato — e ainda rende bem pra brindar com a mesa.`
        : `Com ${mainDishName}, ${chosenDrink.name} vai super bem pra equilibrar o sabor e deixar a refeição ainda mais gostosa.`
    : '';

  const dessertPitch = chosenDessert
    ? isFriend
      ? `Pra ${guestName} fechar com chave de ouro${isGroupTable ? ' (ou dividir no centro da mesa)' : ''}, a dica da casa é ${chosenDessert.name}.`
      : isGroupTable
        ? `Ótima pedida pra dividir com a mesa depois de ${mainDishName}: ${chosenDessert.name} fecha a refeição no capricho.`
        : `Pra fechar com chave de ouro depois de ${mainDishName}, a dica da casa é ${chosenDessert.name}.`
    : '';

  const drinkSuggestion: SommelierItemSuggestion | null = chosenDrink
    ? {
        itemId: chosenDrink.id,
        pitchHarmonizacao: drinkPitch,
        respostaPorQueCombina: `${chosenDrink.description}. O frescor e o perfil dessa bebida contrastam na medida certa com ${mainDishName}, sem pesar no paladar.`,
        notaAlergenicos: buildAllergenNote(chosenDrink, restrictions),
      }
    : null;

  const dessertSuggestion: SommelierItemSuggestion | null = chosenDessert
    ? {
        itemId: chosenDessert.id,
        pitchHarmonizacao: dessertPitch,
        respostaPorQueCombina: `${chosenDessert.description}. Traz a doçura e a textura ideais pra encerrar a mesa de um jeito leve e memorável.`,
        notaAlergenicos: buildAllergenNote(chosenDessert, restrictions),
      }
    : null;

  return {
    drink: drinkSuggestion,
    dessert: dessertSuggestion,
    basedOnDishIds: mainDishes.map((d) => d.id),
  };
}

export function validateSommelierRecommendation(
  raw: unknown,
  mainDishes: MenuItem[],
  restaurant: Restaurant,
  restaurantItems: MenuItem[],
  restrictions: DietaryRestriction[],
  guestContext?: SommelierGuestContext
): { recommendation: SommelierRecommendation; hadInvalidIds: boolean } {
  const fallback = fallbackSommelier(
    mainDishes,
    restaurant,
    restaurantItems,
    restrictions,
    guestContext
  );
  if (!raw || typeof raw !== 'object') {
    return { recommendation: fallback, hadInvalidIds: true };
  }

  const record = raw as Record<string, unknown>;
  const drinksById = new Map(
    restaurantItems.filter((i) => i.category === 'Bebida').map((i) => [i.id, i])
  );
  const dessertsById = new Map(
    restaurantItems.filter((i) => i.category === 'Sobremesa').map((i) => [i.id, i])
  );

  let hadInvalidIds = false;

  const parseSlot = (
    slotRaw: unknown,
    allowedMap: Map<number, MenuItem>,
    fallbackSlot: SommelierItemSuggestion | null
  ): SommelierItemSuggestion | null => {
    if (slotRaw === null || slotRaw === undefined) {
      return fallbackSlot;
    }
    if (typeof slotRaw !== 'object') {
      hadInvalidIds = true;
      return fallbackSlot;
    }
    const obj = slotRaw as Record<string, unknown>;
    const id = Number(obj.itemId);
    const item = allowedMap.get(id);
    if (!item) {
      hadInvalidIds = true;
      return fallbackSlot;
    }
    if (restrictions.length > 0 && !isItemCompatibleWithRestrictions(item, restrictions)) {
      hadInvalidIds = true;
      return fallbackSlot;
    }

    const pitch =
      typeof obj.pitchHarmonizacao === 'string' && obj.pitchHarmonizacao.trim().length > 8
        ? obj.pitchHarmonizacao.trim()
        : fallbackSlot?.pitchHarmonizacao ?? item.description;

    const why =
      typeof obj.respostaPorQueCombina === 'string' && obj.respostaPorQueCombina.trim().length > 8
        ? obj.respostaPorQueCombina.trim()
        : fallbackSlot?.respostaPorQueCombina ?? item.description;

    const allergen =
      typeof obj.notaAlergenicos === 'string' && obj.notaAlergenicos.trim().length > 6
        ? obj.notaAlergenicos.trim()
        : buildAllergenNote(item, restrictions);

    return {
      itemId: item.id,
      pitchHarmonizacao: pitch,
      respostaPorQueCombina: why,
      notaAlergenicos: allergen,
    };
  };

  const drink = parseSlot(record.drink, drinksById, fallback.drink);
  const dessert = parseSlot(record.dessert, dessertsById, fallback.dessert);

  return {
    recommendation: {
      drink,
      dessert,
      basedOnDishIds: mainDishes.map((d) => d.id),
    },
    hadInvalidIds,
  };
}

export function fallbackCrmCampaign(
  restaurant: Restaurant,
  orderItems: OrderItem[],
  restrictions: DietaryRestriction[],
  rating: number,
  feedbackTags: string[],
  options?: CrmCampaignOptions
): CrmCampaign {
  const metrics = calculateOrderMetrics(orderItems);
  const effectiveSpent =
    typeof options?.spentOverride === 'number' && options.spentOverride > 0
      ? options.spentOverride
      : metrics.finalTicket;
  const rule = calculateCouponRule(effectiveSpent, rating);
  const economics = calculateReturnEconomics(effectiveSpent, rule);

  const mainDish =
    orderItems.find((i) => i.category === 'Destaque' || i.category === 'Prato')?.name ??
    orderItems[0]?.name ??
    'seu pedido';

  const shortBrand = restaurant.name.split(' ')[0];
  const couponCode = generateCouponCode(
    rule.tipo === 'fidelizacao' ? `${shortBrand}${rule.discountPercent}` : `VOLTA${rule.discountPercent}`
  );
  const restrictionNote =
    restrictions.length > 0
      ? ` Suas preferências (${restrictions.join(', ')}) já ficam guardadinhas pra próxima.`
      : '';

  const isNamedFriend = Boolean(options?.evaluatorName && options.isHost === false);
  const greetingName = isNamedFriend ? `, ${options?.evaluatorName}` : '';

  if (rule.tipo === 'fidelizacao') {
    return {
      tipo: 'fidelizacao',
      titulo: `Que bom ter você${greetingName} no ${restaurant.name}!`,
      mensagem: `Que bom ter você com a gente${greetingName}! Ficamos felizes que você curtiu ${mainDish}. Já estamos esperando sua volta — aproveita ${rule.discountPercent}% OFF na próxima visita (até R$ ${rule.maxCap}) pra repetir ou provar outra delícia da casa.${restrictionNote}`,
      beneficioResumo: `${rule.discountPercent}% OFF na próxima visita (teto R$ ${rule.maxCap})`,
      discountPercent: rule.discountPercent,
      maxCap: rule.maxCap,
      validadeDias: 15,
      codigoCupom: couponCode,
      janelaEnvio: 'Em 7 dias, quinta às 17h',
      canal: 'WhatsApp do Restaurante',
      economics,
    };
  }

  const complaintTag =
    feedbackTags.find((t) => ['Demorou muito', 'Muito barulho'].includes(t)) ??
    feedbackTags[0];

  const complaintPhrase = complaintTag
    ? ` (${complaintTag.toLowerCase()})`
    : '';

  return {
    tipo: 'recuperacao',
    titulo: `Nossas portas seguem abertas${greetingName} no ${restaurant.name}`,
    mensagem: `Poxa${greetingName}, que pena que não foi dessa vez${complaintPhrase}... Mas nossas portas seguem sempre abertas pra você! Volta pra gente caprichar e mudar essa impressão com um cupom especial de ${rule.discountPercent}% OFF (até R$ ${rule.maxCap}).${restrictionNote}`,
    beneficioResumo: `${rule.discountPercent}% OFF especial de boas-vindas de volta (teto R$ ${rule.maxCap})`,
    discountPercent: rule.discountPercent,
    maxCap: rule.maxCap,
    validadeDias: 15,
    codigoCupom: couponCode,
    janelaEnvio: 'Imediato',
    canal: 'WhatsApp do Restaurante',
    economics,
  };
}

export function validateCrmCampaign(
  raw: unknown,
  restaurant: Restaurant,
  orderItems: OrderItem[],
  restrictions: DietaryRestriction[],
  rating: number,
  feedbackTags: string[],
  options?: CrmCampaignOptions
): CrmCampaign {
  const fallback = fallbackCrmCampaign(
    restaurant,
    orderItems,
    restrictions,
    rating,
    feedbackTags,
    options
  );
  if (!raw || typeof raw !== 'object') return fallback;

  const obj = raw as Record<string, unknown>;

  const titulo =
    typeof obj.titulo === 'string' && obj.titulo.trim().length > 4
      ? obj.titulo.trim()
      : fallback.titulo;

  const mensagem =
    typeof obj.mensagem === 'string' && obj.mensagem.trim().length > 20
      ? obj.mensagem.trim()
      : fallback.mensagem;

  const codigoCupom =
    typeof obj.codigoCupom === 'string' && /^[A-Z0-9-]{4,16}$/i.test(obj.codigoCupom.trim())
      ? obj.codigoCupom.trim().toUpperCase()
      : fallback.codigoCupom;

  const janelaEnvio =
    fallback.tipo === 'recuperacao'
      ? 'Imediato'
      : typeof obj.janelaEnvio === 'string' && obj.janelaEnvio.trim().length > 3
        ? obj.janelaEnvio.trim()
        : fallback.janelaEnvio;

  const canal: CrmCampaign['canal'] =
    obj.canal === 'Push iFood Comer Fora' ? 'Push iFood Comer Fora' : 'WhatsApp do Restaurante';

  // Always enforce the exact deterministic percentage, cap, validity, and economics!
  return {
    tipo: fallback.tipo,
    titulo,
    mensagem,
    beneficioResumo: fallback.beneficioResumo,
    discountPercent: fallback.discountPercent,
    maxCap: fallback.maxCap,
    validadeDias: 15,
    codigoCupom,
    janelaEnvio,
    canal,
    economics: fallback.economics,
  };
}
