import { getMenuByRestaurantId, getRestaurantById, RESTAURANTS } from '../data/mockData.ts';
import type { DetectedSearchLocation } from '../data/spGeo.ts';
import type {
  ActiveUserLocation,
  AiSource,
  CrmCampaign,
  DietaryRestriction,
  ExtractedCompanion,
  MealIntent,
  OrderItem,
  SommelierRecommendation,
  VibeMatchResult,
} from '../types/journey.ts';
import { extractGuestCountFromQuery } from '../data/spGeo.ts';
import {
  mergeExtractedCompanions,
  resolveEffectiveGuestCount,
  sanitizeExtractedCompanions,
} from '../utils/companionExtractor.ts';
import {
  fallbackCrmCampaign,
  fallbackSommelier,
  fallbackVibeSearch,
  preFilterRestaurantsWithGeo,
  validateAndHydrateVibeSearch,
  validateCrmCampaign,
  validateSommelierRecommendation,
  type CrmCampaignOptions,
  type SommelierGuestContext,
} from '../utils/aiFallback.ts';

export async function requestVibeSearch(
  query: string,
  restrictions: DietaryRestriction[],
  activeLocation?: ActiveUserLocation | null
): Promise<{
  results: VibeMatchResult[];
  detectedLocation: DetectedSearchLocation | null;
  extractedGuests: number | null;
  extractedCompanions: ExtractedCompanion[];
  detectedMealIntent: MealIntent;
  source: AiSource;
}> {
  const {
    candidates: candidates15,
    detectedLocation,
    extractedGuests,
    extractedCompanions: fallbackCompanions,
    detectedMealIntent,
  } = preFilterRestaurantsWithGeo(
    query,
    restrictions,
    RESTAURANTS,
    15,
    activeLocation
  );

  // LGPD: NEVER transmit raw user GPS lat/lng to the backend or Gemini prompt.
  // Send only the nearest neighborhood name, zone, and approximate candidate distanceKm.
  const clientGeoContext =
    detectedLocation &&
    (detectedLocation.source === 'gps' || detectedLocation.source === 'manual')
      ? {
          source: detectedLocation.source,
          neighborhoodName: detectedLocation.name,
          fromLabel: detectedLocation.fromLabel,
          inLabel: detectedLocation.inLabel,
          zona: detectedLocation.zona,
          candidates: candidates15.map((c) => ({
            id: c.id,
            ...(typeof c.distanceKm === 'number'
              ? { distanceKm: Number(c.distanceKm.toFixed(2)) }
              : {}),
          })),
        }
      : undefined;

  try {
    const response = await fetch('/api/vibe-search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        restrictions,
        ...(clientGeoContext ? { clientGeoContext } : {}),
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      results?: VibeMatchResult[];
      detectedLocation?: DetectedSearchLocation | null;
      extractedGuests?: number | null;
      extractedCompanions?: unknown;
      detectedMealIntent?: MealIntent;
      source?: AiSource;
    };

    // Preserve local Priority-2 GPS/manual metadata (which stays in memory only)
    const resolvedLocation =
      detectedLocation?.source === 'gps' || detectedLocation?.source === 'manual'
        ? detectedLocation
        : data.detectedLocation !== undefined
          ? data.detectedLocation
          : detectedLocation;
    const serverCompanions = Array.isArray(data.extractedCompanions)
      ? sanitizeExtractedCompanions(data.extractedCompanions)
      : [];
    const resolvedCompanions = mergeExtractedCompanions(
      serverCompanions,
      fallbackCompanions
    );
    const explicitGuestsFromQuery = extractGuestCountFromQuery(query);
    const resolvedGuests = resolveEffectiveGuestCount(
      data.extractedGuests !== undefined && data.extractedGuests !== null
        ? Math.max(data.extractedGuests, explicitGuestsFromQuery ?? 0)
        : explicitGuestsFromQuery ?? extractedGuests,
      resolvedCompanions
    );
    const resolvedMealIntent =
      data.detectedMealIntent !== undefined
        ? data.detectedMealIntent
        : detectedMealIntent;

    const validated = validateAndHydrateVibeSearch(
      data.results,
      query,
      restrictions,
      candidates15,
      resolvedLocation
    );

    return {
      results: validated.results,
      detectedLocation: resolvedLocation,
      extractedGuests: resolvedGuests,
      extractedCompanions: resolvedCompanions,
      detectedMealIntent: resolvedMealIntent,
      source: data.source === 'gemini' && !validated.hadInvalidIds ? 'gemini' : 'fallback',
    };
  } catch {
    return {
      results: fallbackVibeSearch(query, restrictions, candidates15, detectedLocation),
      detectedLocation,
      extractedGuests,
      extractedCompanions: fallbackCompanions,
      detectedMealIntent,
      source: 'fallback',
    };
  }
}

export async function requestSommelierPairing(
  restaurantId: string,
  mainDishIds: number[],
  restrictions: DietaryRestriction[],
  guestContext?: SommelierGuestContext
): Promise<{ recommendation: SommelierRecommendation; source: AiSource }> {
  const restaurant = getRestaurantById(restaurantId);
  const restaurantItems = getMenuByRestaurantId(restaurantId);
  const mainDishes = restaurantItems.filter((item) => mainDishIds.includes(item.id));

  if (!restaurant) {
    throw new Error('Restaurante inválido para sugestão da casa');
  }

  try {
    const response = await fetch('/api/sommelier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantId,
        mainDishIds,
        restrictions,
        guestCount: guestContext?.guestCount ?? 1,
        activeGuest: guestContext
          ? { name: guestContext.activeGuestName, isHost: guestContext.isHost }
          : undefined,
        tableDishNames: guestContext?.tableDishNames ?? [],
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      recommendation?: SommelierRecommendation;
      source?: AiSource;
    };

    const validated = validateSommelierRecommendation(
      data.recommendation,
      mainDishes,
      restaurant,
      restaurantItems,
      restrictions,
      guestContext
    );

    return {
      recommendation: validated.recommendation,
      source: data.source === 'gemini' && !validated.hadInvalidIds ? 'gemini' : 'fallback',
    };
  } catch {
    return {
      recommendation: fallbackSommelier(
        mainDishes,
        restaurant,
        restaurantItems,
        restrictions,
        guestContext
      ),
      source: 'fallback',
    };
  }
}

export async function requestCrmCampaign(
  restaurantId: string,
  orderItems: OrderItem[],
  restrictions: DietaryRestriction[],
  rating: number,
  feedbackTags: string[],
  options?: CrmCampaignOptions
): Promise<{ campaign: CrmCampaign; source: AiSource }> {
  const restaurant = getRestaurantById(restaurantId);
  if (!restaurant) {
    throw new Error('Restaurante inválido para gerar cupom');
  }

  try {
    const response = await fetch('/api/crm-campaign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        restaurantId,
        orderItems,
        restrictions,
        rating,
        feedbackTags,
        effectiveSpent: options?.spentOverride,
        evaluatorName: options?.evaluatorName,
        isHost: options?.isHost,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      campaign?: CrmCampaign;
      source?: AiSource;
    };

    return {
      campaign: validateCrmCampaign(
        data.campaign,
        restaurant,
        orderItems,
        restrictions,
        rating,
        feedbackTags,
        options
      ),
      source: data.source === 'gemini' ? 'gemini' : 'fallback',
    };
  } catch {
    return {
      campaign: fallbackCrmCampaign(
        restaurant,
        orderItems,
        restrictions,
        rating,
        feedbackTags,
        options
      ),
      source: 'fallback',
    };
  }
}
