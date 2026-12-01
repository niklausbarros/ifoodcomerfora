import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONCEPTS,
  getAllMenuItems,
  getMenuByRestaurantId,
  getRestaurantById,
  PERSONA_SHORTCUTS,
  REGIONS,
  RESTAURANTS,
} from '../data/mockData.ts';
import {
  activeLocationToSearchLocation,
  detectLocationInQuery,
  extractGuestCountFromQuery,
  filterSpGeoLocations,
  findNearestSpNeighborhood,
  formatDistanceBadge,
  formatExactDistanceShort,
  getGeoAnchorForCatalogRegion,
  getNearbyRestaurants,
  getSpGeoLocationByKey,
  haversineDistanceKm,
  POPULAR_NEIGHBORHOOD_CHIPS,
  SP_GEO_LOCATIONS,
} from '../data/spGeo.ts';
import {
  CLIENT_SESSION_ID_KEY,
  DEFAULT_JOURNEY_STATE,
  generateClientSessionId,
  getSessionGuestStorageKey,
  sanitizeJourneyStateForStorage,
} from './storage.ts';
import {
  getItemRestrictionViolations,
  isItemCompatibleWithRestrictions,
} from './dietary.ts';
import {
  addTableGuest,
  BIRTHDAY_GOAL_GUESTS,
  buildGuestOccupiedWarningMessage,
  buildInitialTableGuests,
  buildTableInviteUrl,
  calculateBirthdayBenefitSummary,
  calculateCouponRule,
  calculateOrderMetrics,
  calculateReturnEconomics,
  calculateTableEconomicsSummary,
  calculateTableSplit,
  canEditOrderItem,
  canModifyGuestInInviteModal,
  canSessionClaimGuest,
  computeAct3PaymentCoherence,
  computeGuestSessionLockState,
  computeTablePaymentStatus,
  computeTableTransparencyAndBirthdayCheckout,
  deduplicateCompanionsAgainstHost,
  DEFAULT_BIRTHDAY_MAX_CAP,
  detectBirthdayIntent,
  formatBirthdayDayMonthInput,
  formatBRL,
  generateReservationCode,
  getCircadianModeFromHour,
  getDisplayGuestInitials,
  getDisplayGuestName,
  getDisplayGuestNameById,
  getGuestDisplayLabel,
  getGuestInitials,
  getPaymentMethodLabel,
  getSelectableWelcomeGuests,
  isGuestClaimedByOtherSession,
  isValidBirthdayDayMonth,
  MAX_GUESTS_PER_TABLE,
  removeLastIdleGuest,
  resolveGuestCouponBasis,
} from './metrics.ts';
import {
  benefitRequiresTwoOrMore,
  buildTableInviteLink,
  buildTableInviteMessage,
  buildTableInviteMessageWithoutUrl,
  buildWhatsAppShareUrl,
  decodeTableInvite,
  encodeTableInvite,
  getBookingBenefitForRestaurant,
  getUpcomingReservationDays,
  hydrateInvitePayload,
  resolveInviteHostName,
} from './tableInvite.ts';
import {
  detectMealIntent,
  getDefaultTimeForPeriod,
  MEAL_PERIOD_SLOTS,
  resolveEffectiveMealPeriod,
} from './mealIntent.ts';
import {
  fallbackCrmCampaign,
  fallbackSommelier,
  fallbackVibeSearch,
  preFilterRestaurants,
  preFilterRestaurantsWithGeo,
  validateAndHydrateVibeSearch,
  validateCrmCampaign,
  validateSommelierRecommendation,
} from './aiFallback.ts';
import {
  extractBudgetIntent,
  extractCompanionsFallback,
  extractCompanionsFromQuery,
  mergeExtractedCompanions,
  resolveEffectiveGuestCount,
  resolveInitialReservationGuests,
  sanitizeExtractedCompanions,
} from './companionExtractor.ts';
import {
  buildCloudTablePayload,
  computeTableSyncSignature,
  FIREBASE_DB_URL,
  getCloudOrderItemKey,
  mergeVisitHistory,
  parseAllCloudTables,
  parseCloudTablePayload,
  parseCloudVisitHistory,
  sanitizeRtdbKey,
} from '../services/tableSync.ts';
import {
  BI_TABLE_CLOSING_LABELS,
  buildBiCsvContent,
  classifyTableClosingBehavior,
  classifyTagSentiment,
  computeBiAnalytics,
  extractBiRestaurantOptions,
  filterBiDataset,
  filterBiDetailRows,
  getBiRestaurantKey,
} from './biAnalytics.ts';

test('geographic dictionary integrity: >= 42 SP/Grande SP poles with valid coordinates', () => {
  assert.ok(
    SP_GEO_LOCATIONS.length >= 42,
    `Expected >= 42 SP geo entries, got ${SP_GEO_LOCATIONS.length}`
  );
  const keys = new Set(SP_GEO_LOCATIONS.map((l) => l.key));
  assert.equal(keys.size, SP_GEO_LOCATIONS.length, 'Geo keys must be unique');

  for (const loc of SP_GEO_LOCATIONS) {
    assert.ok(loc.lat < -23.3 && loc.lat > -23.9, `Unexpected lat for ${loc.name}: ${loc.lat}`);
    assert.ok(loc.lng < -46.3 && loc.lng > -47.0, `Unexpected lng for ${loc.name}: ${loc.lng}`);
  }
});

test('catalog integrity: 160 unique restaurants across 16 regions (incl. Vila Olímpia) x 10 distinct concepts with real coords & 10 unique concept images', () => {
  assert.equal(REGIONS.length, 16);
  assert.equal(CONCEPTS.length, 10);
  assert.equal(RESTAURANTS.length, 160);
  assert.ok(REGIONS.includes('Vila Olímpia'));

  const uniqueIds = new Set(RESTAURANTS.map((r) => r.id));
  const uniqueNames = new Set(RESTAURANTS.map((r) => r.name));
  assert.equal(uniqueIds.size, 160, 'All 160 restaurant IDs must be unique');
  assert.equal(uniqueNames.size, 160, 'All 160 restaurant names must be unique');

  // Verify 10 distinct concept images (zero image sharing between culinary concepts)
  const imageByConcept = new Map<string, string>();
  for (const r of RESTAURANTS) {
    if (!imageByConcept.has(r.concept)) {
      imageByConcept.set(r.concept, r.imageUrl);
    }
    const anchor = getGeoAnchorForCatalogRegion(r.neighborhood);
    const offsetKm = haversineDistanceKm(anchor.lat, anchor.lng, r.lat, r.lng);
    assert.ok(
      offsetKm <= 0.42,
      `Restaurant ${r.name} micro-offset ${offsetKm} km exceeds ~400m from ${r.neighborhood}`
    );
  }
  const uniqueConceptImages = new Set(imageByConcept.values());
  assert.equal(
    uniqueConceptImages.size,
    10,
    `Expected 10 distinct images across 10 concepts, got ${uniqueConceptImages.size}`
  );

  // Verify every region has all 10 distinct culinary concepts
  for (const region of REGIONS) {
    const regionRestaurants = RESTAURANTS.filter((r) => r.neighborhood === region);
    assert.equal(regionRestaurants.length, 10, `Region ${region} must have 10 restaurants`);
    const conceptsInRegion = new Set(regionRestaurants.map((r) => r.concept));
    assert.equal(conceptsInRegion.size, 10, `Region ${region} must cover all 10 culinary concepts`);
  }
});

test('geo detection anti-bug: Vila Olímpia NEVER matches Vila Yara, generic solo words return null, aliases & macro-zones work', () => {
  // Exact compound match
  const vo = detectLocationInQuery('Almoço barato na Vila Olímpia para 4 pessoas');
  assert.ok(vo);
  assert.equal(vo.key, 'vila-olimpia');
  assert.equal(vo.headerLabel, '3 lugares pertinho da Vila Olímpia');

  // Alias longest-match first (Berrini -> Brooklin, Bixiga -> Bela Vista, Oscar Freire -> Jardins)
  assert.equal(detectLocationInQuery('Jantar na Berrini')?.key, 'brooklin');
  assert.equal(detectLocationInQuery('Cantina no Bixiga')?.key, 'bela-vista');
  assert.equal(detectLocationInQuery('Almoço na Oscar Freire')?.key, 'jardins');
  assert.equal(detectLocationInQuery('Happy hour na Vila Mada')?.key, 'vila-madalena');

  // Anti-bug guard: isolated generic prefixes must NEVER trigger a neighborhood
  assert.equal(detectLocationInQuery('Quero comer perto da vila'), null);
  assert.equal(detectLocationInQuery('Almoço no centro hoje'), null);
  assert.equal(detectLocationInQuery('Lugar com jardim bonito'), null);
  assert.equal(detectLocationInQuery('Restaurante perto do parque'), null);
  assert.equal(detectLocationInQuery('Restaurante na rua nova'), null);

  // Macro-region detection
  const zs = detectLocationInQuery('Jantar romântico na zona sul');
  assert.ok(zs);
  assert.equal(zs.kind, 'macro');
  assert.equal(zs.zona, 'Zona Sul');

  const zo = detectLocationInQuery('Hamburgueria boa na zona oeste');
  assert.ok(zo);
  assert.equal(zo.kind, 'macro');
  assert.equal(zo.zona, 'Zona Oeste');

  // Guest count extraction
  assert.equal(extractGuestCountFromQuery('Almoço na Vila Olímpia para 4 pessoas'), 4);
  assert.equal(extractGuestCountFromQuery('Pizzaria pra 6 na Vila Mariana'), 6);
  assert.equal(extractGuestCountFromQuery('Jantar de casal nos Jardins'), 2);
  assert.equal(extractGuestCountFromQuery('Almoço rápido na Faria Lima'), null);

  // Distance badge formatting
  assert.equal(formatDistanceBadge(0.32, vo), 'Na Vila Olímpia');
  assert.equal(formatDistanceBadge(1.34, vo), '1,3 km da Vila Olímpia');
});

test('strict Haversine geo pre-filter: Vila Olímpia blocks Osasco/Tatuapé (>6km) and Brooklin/Berrini finds nearby South hubs', () => {
  // 1. Vila Olímpia query -> ZERO Osasco / Tatuapé / Santana leaks, all <= 6 km
  const voOut = preFilterRestaurantsWithGeo(
    'almoço barato na Vila Olímpia para 4 pessoas',
    [],
    RESTAURANTS,
    15
  );
  assert.equal(voOut.detectedLocation?.key, 'vila-olimpia');
  assert.equal(voOut.extractedGuests, 4);
  assert.equal(voOut.candidates.length, 15);
  for (const c of voOut.candidates) {
    assert.ok(typeof c.distanceKm === 'number', `Missing distanceKm on ${c.name}`);
    assert.ok(
      c.distanceKm! <= 6.0,
      `Restaurant ${c.name} (${c.neighborhood}) is ${c.distanceKm} km away (>6 km limit!)`
    );
    assert.ok(
      !c.neighborhood.includes('Osasco') && c.neighborhood !== 'Tatuapé',
      `Distant neighborhood ${c.neighborhood} must NEVER appear for Vila Olímpia`
    );
  }

  // Fallback Top 3 for Vila Olímpia has 3 distinct images, real distanceKm, and proximity copy
  const voTop3 = fallbackVibeSearch(
    'almoço barato na Vila Olímpia',
    [],
    voOut.candidates,
    voOut.detectedLocation
  );
  assert.equal(voTop3.length, 3);
  const voImages = new Set(voTop3.map((m) => getRestaurantById(m.restaurantId)!.imageUrl));
  assert.equal(voImages.size, 3, 'Top 3 cards should show 3 distinct concept images');
  for (const match of voTop3) {
    assert.ok(typeof match.distanceKm === 'number' && match.distanceKm <= 6.0);
  }

  // 2. Berrini (Brooklin — not a direct catalog hub) finds nearby Vila Olímpia / Itaim / Moema within 5 km
  const berriniOut = preFilterRestaurantsWithGeo('almoço executivo na Berrini', [], RESTAURANTS, 15);
  assert.equal(berriniOut.detectedLocation?.key, 'brooklin');
  assert.ok(berriniOut.candidates.length >= 10);
  for (const c of berriniOut.candidates) {
    assert.ok(c.distanceKm! <= 6.0, `Berrini candidate ${c.name} too far: ${c.distanceKm} km`);
  }

  // 3. Macro-region "zona sul" returns exclusively Zona Sul restaurants
  const zsOut = preFilterRestaurantsWithGeo('jantar especial na zona sul', [], RESTAURANTS, 15);
  assert.equal(zsOut.detectedLocation?.kind, 'macro');
  for (const c of zsOut.candidates) {
    assert.equal(c.zona, 'Zona Sul');
  }
});

test('menu scale & variety: >=24 items per restaurant, >=3840 total items, >1000 unique dish names, mandatory drinks & light desserts', () => {
  const allItems = getAllMenuItems();
  assert.ok(allItems.length >= 3840, `Expected >= 3840 menu items, got ${allItems.length}`);

  const uniqueDishNames = new Set(
    allItems
      .filter((i) => i.category !== 'Bebida')
      .map((i) => i.name.trim().toLowerCase())
  );
  assert.ok(
    uniqueDishNames.size > 1000,
    `Expected > 1000 unique dishes across catalog, got ${uniqueDishNames.size}`
  );

  for (const restaurant of RESTAURANTS) {
    const menu = getMenuByRestaurantId(restaurant.id);
    assert.ok(menu.length >= 24, `Restaurant ${restaurant.id} has fewer than 24 items`);

    const highlights = menu.filter((i) => i.category === 'Destaque');
    const mains = menu.filter((i) => i.category === 'Prato');
    const desserts = menu.filter((i) => i.category === 'Sobremesa');
    const drinks = menu.filter((i) => i.category === 'Bebida');

    assert.equal(highlights.length, 4, `${restaurant.id} must have 4 Destaques`);
    assert.equal(mains.length, 16, `${restaurant.id} must have 16 Pratos Principais`);
    assert.ok(desserts.length >= 4, `${restaurant.id} must have >= 4 Sobremesas`);
    assert.ok(drinks.length >= 10, `${restaurant.id} must have >= 10 Bebidas`);

    const hasLightDessert = desserts.some((d) =>
      d.tags.some((t) => {
        const lower = t.toLowerCase();
        return lower.includes('vegano') || lower.includes('sem lactose');
      })
    );
    assert.ok(hasLightDessert, `${restaurant.id} must include >= 1 light/vegan/lactose-free dessert`);

    const drinkNames = drinks.map((d) => d.name.toLowerCase()).join(' | ');
    assert.ok(drinkNames.includes('sem gás'), `${restaurant.id} missing Água sem gás`);
    assert.ok(drinkNames.includes('com gás'), `${restaurant.id} missing Água com gás`);
    assert.ok(drinkNames.includes('cola'), `${restaurant.id} missing Refrigerante Cola`);
    assert.ok(drinkNames.includes('guaraná'), `${restaurant.id} missing Guaraná`);
    assert.ok(drinkNames.includes('tônica'), `${restaurant.id} missing Água Tônica`);
    assert.ok(drinkNames.includes('suco'), `${restaurant.id} missing Suco natural`);
  }
});

test('circadian mode logic: 06h-17h is day, 18h-05h is night', () => {
  assert.equal(getCircadianModeFromHour(6), 'day');
  assert.equal(getCircadianModeFromHour(14), 'day');
  assert.equal(getCircadianModeFromHour(17), 'day');
  assert.equal(getCircadianModeFromHour(18), 'night');
  assert.equal(getCircadianModeFromHour(20), 'night');
  assert.equal(getCircadianModeFromHour(0), 'night');
  assert.equal(getCircadianModeFromHour(5), 'night');
});

test('dietary compliance accurately detects gluten, lactose, vegan, and vegetarian violations', () => {
  const sampleItem = {
    id: 999991,
    restaurantId: 'R001',
    name: 'Risoto de Cogumelos',
    category: 'Prato' as const,
    price: 78,
    description: 'Arroz arbóreo com manteiga e cogumelos.',
    tags: ['vegetariano', 'sem glúten'],
  };

  assert.equal(isItemCompatibleWithRestrictions(sampleItem, ['Sem glúten']), true);
  assert.equal(isItemCompatibleWithRestrictions(sampleItem, ['Vegetariano']), true);
  assert.deepEqual(getItemRestrictionViolations(sampleItem, ['Sem lactose']), [
    'Pode conter lactose',
  ]);
  assert.deepEqual(getItemRestrictionViolations(sampleItem, ['Vegano']), [
    'Não vegano',
  ]);
});

test('order metrics count both Destaque and Prato as mainDishCount and compute upsell accurately', () => {
  const metrics = calculateOrderMetrics([
    {
      menuItemId: 1001,
      name: 'Tagliatelle da Casa',
      category: 'Destaque',
      price: 94,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
    },
    {
      menuItemId: 1035,
      name: 'Soda Italiana de Limão',
      category: 'Bebida',
      price: 22,
      quantity: 1,
      viaUpsellIA: true,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
    },
  ]);

  assert.equal(metrics.baseTicket, 94);
  assert.equal(metrics.aiUpsellAmount, 22);
  assert.equal(metrics.finalTicket, 116);
  assert.equal(metrics.aiUpsellPercent, 23);
  assert.equal(metrics.totalItems, 2);
  assert.equal(metrics.aiItemCount, 1);
  assert.equal(metrics.mainDishCount, 1);
  assert.match(formatBRL(116), /116,00/);
  assert.match(generateReservationCode(), /^IFD-\d{4}$/);
});

test('2-stage search preFilterRestaurants returns 15 relevant candidates for all 4 humanized shortcuts', () => {
  const fariaLimaTop15 = preFilterRestaurants(PERSONA_SHORTCUTS[0].query, [], RESTAURANTS, 15);
  assert.equal(fariaLimaTop15.length, 15);
  assert.ok(
    fariaLimaTop15.slice(0, 5).some((r) => r.neighborhood === 'Faria Lima'),
    'Faria Lima shortcut must prioritize Faria Lima restaurants'
  );

  const belaVistaTop15 = preFilterRestaurants(PERSONA_SHORTCUTS[1].query, [], RESTAURANTS, 15);
  assert.equal(belaVistaTop15.length, 15);
  assert.ok(
    belaVistaTop15.slice(0, 5).some((r) => r.neighborhood === 'Bela Vista'),
    'Bela Vista shortcut must prioritize Bela Vista restaurants'
  );

  const wineTop15 = preFilterRestaurants(PERSONA_SHORTCUTS[2].query, [], RESTAURANTS, 15);
  assert.equal(wineTop15.length, 15);
  assert.ok(
    wineTop15.slice(0, 5).some((r) => r.tags.includes('vinhos') || r.tags.includes('alta gastronomia')),
    'Wine shortcut must prioritize wine-focused restaurants'
  );

  const osascoTop15 = preFilterRestaurants(PERSONA_SHORTCUTS[3].query, [], RESTAURANTS, 15);
  assert.equal(osascoTop15.length, 15);
  assert.ok(
    osascoTop15
      .slice(0, 5)
      .some((r) => r.neighborhood.includes('Osasco') && r.avgTicket <= 55),
    'Osasco <= R$50 shortcut must surface affordable Osasco restaurants'
  );

  const validated = validateAndHydrateVibeSearch(
    [
      { restaurantId: 'R999', matchScore: 99, motivoMatch: 'Fake', destaqueVibe: 'Fake' },
      {
        restaurantId: fariaLimaTop15[0].id,
        matchScore: 95,
        motivoMatch: 'Combina com o almoço tranquilo na Faria Lima.',
        destaqueVibe: 'Tranquilo e ótimo serviço',
      },
    ],
    PERSONA_SHORTCUTS[0].query,
    [],
    fariaLimaTop15
  );
  assert.equal(validated.hadInvalidIds, true);
  assert.equal(validated.results.length, 3);
  assert.equal(validated.results[0].restaurantId, fariaLimaTop15[0].id);
  for (const res of validated.results) {
    assert.ok(getRestaurantById(res.restaurantId));
  }
});

test('sommelier pairs diverse non-wine drinks for casual/healthy concepts and respects dietary restrictions', () => {
  const fitRest = RESTAURANTS.find((r) => r.concept === 'Saudável & Fit')!;
  const fitMenu = getMenuByRestaurantId(fitRest.id);
  const fitDish = fitMenu.find((i) => i.category === 'Prato')!;

  const fitRec = fallbackSommelier([fitDish], fitRest, fitMenu, ['Sem lactose', 'Sem glúten']);
  assert.ok(fitRec.drink, 'Must suggest a compatible drink');
  assert.ok(fitRec.dessert, 'Must suggest a compatible light dessert');

  const suggestedDrink = fitMenu.find((i) => i.id === fitRec.drink!.itemId)!;
  const suggestedDessert = fitMenu.find((i) => i.id === fitRec.dessert!.itemId)!;

  assert.equal(isItemCompatibleWithRestrictions(suggestedDrink, ['Sem lactose', 'Sem glúten']), true);
  assert.equal(isItemCompatibleWithRestrictions(suggestedDessert, ['Sem lactose', 'Sem glúten']), true);
  assert.ok(
    !suggestedDrink.name.toLowerCase().includes('vinho') &&
      !suggestedDrink.name.toLowerCase().includes('chianti'),
    `Expected non-wine drink for Saudável & Fit, got ${suggestedDrink.name}`
  );

  const otherRest = RESTAURANTS.find((r) => r.id !== fitRest.id)!;
  const foreignDrink = getMenuByRestaurantId(otherRest.id).find((i) => i.category === 'Bebida')!;

  const validated = validateSommelierRecommendation(
    {
      drink: {
        itemId: foreignDrink.id,
        pitchHarmonizacao: 'Invalid foreign drink',
        respostaPorQueCombina: 'Invalid',
        notaAlergenicos: 'Invalid',
      },
      dessert: null,
    },
    [fitDish],
    fitRest,
    fitMenu,
    ['Sem lactose']
  );

  assert.equal(validated.hadInvalidIds, true);
  assert.ok(validated.recommendation.drink);
  assert.ok(
    fitMenu.some((i) => i.id === validated.recommendation.drink!.itemId),
    'Validated drink must belong to the current restaurant'
  );
});

test('deterministic coupon business rule covers all 6 buckets and return economics math', () => {
  assert.deepEqual(calculateCouponRule(60, 5), {
    discountPercent: 10,
    maxCap: 20,
    tierLabel: 'Fidelidade (até R$ 80)',
    tipo: 'fidelizacao',
  });
  assert.deepEqual(calculateCouponRule(80, 4), {
    discountPercent: 10,
    maxCap: 20,
    tierLabel: 'Fidelidade (até R$ 80)',
    tipo: 'fidelizacao',
  });
  assert.deepEqual(calculateCouponRule(120, 5), {
    discountPercent: 12,
    maxCap: 35,
    tierLabel: 'Fidelidade (R$ 81 a R$ 180)',
    tipo: 'fidelizacao',
  });
  assert.deepEqual(calculateCouponRule(250, 4), {
    discountPercent: 15,
    maxCap: 55,
    tierLabel: 'Fidelidade Premium (> R$ 180)',
    tipo: 'fidelizacao',
  });

  assert.deepEqual(calculateCouponRule(75, 3), {
    discountPercent: 15,
    maxCap: 20,
    tierLabel: 'Recuperação (até R$ 80)',
    tipo: 'recuperacao',
  });
  assert.deepEqual(calculateCouponRule(150, 2), {
    discountPercent: 20,
    maxCap: 40,
    tierLabel: 'Recuperação (R$ 81 a R$ 180)',
    tipo: 'recuperacao',
  });
  assert.deepEqual(calculateCouponRule(220, 1), {
    discountPercent: 25,
    maxCap: 65,
    tierLabel: 'Recuperação Prioritária (> R$ 180)',
    tipo: 'recuperacao',
  });

  const econ = calculateReturnEconomics(150, { discountPercent: 12, maxCap: 35 });
  assert.equal(econ.spentToday, 150);
  assert.equal(econ.maxCouponCost, 35);
  assert.equal(econ.expectedDiscountOnReturn, 18);
  assert.equal(econ.estimatedIncrementalReturn, 132);
});

test('CRM campaign generator and validator enforce exact deterministic percentage, cap, and 15-day validity', () => {
  const rest = RESTAURANTS[0];
  const orderItems = [
    {
      menuItemId: 1001,
      name: 'Tagliatelle ao Ragù',
      category: 'Destaque' as const,
      price: 120,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
    },
  ];

  const promoter = fallbackCrmCampaign(rest, orderItems, ['Sem lactose'], 5, ['Comida deliciosa']);
  assert.equal(promoter.tipo, 'fidelizacao');
  assert.equal(promoter.discountPercent, 12);
  assert.equal(promoter.maxCap, 35);
  assert.equal(promoter.validadeDias, 15);
  assert.equal(promoter.economics.spentToday, 120);

  const detractor = fallbackCrmCampaign(rest, orderItems, [], 2, ['Demorou muito']);
  assert.equal(detractor.tipo, 'recuperacao');
  assert.equal(detractor.discountPercent, 20);
  assert.equal(detractor.maxCap, 40);
  assert.equal(detractor.validadeDias, 15);
  assert.equal(detractor.janelaEnvio, 'Imediato');
  assert.ok(detractor.mensagem.toLowerCase().includes('portas'));

  const validated = validateCrmCampaign(
    {
      titulo: 'Volta logo!',
      mensagem: 'Que bom ter você por aqui, esperamos sua volta com carinho.',
      discountPercent: 90,
      maxCap: 500,
      codigoCupom: 'TESTE12',
    },
    rest,
    orderItems,
    [],
    5,
    ['Ótimo atendimento']
  );
  assert.equal(validated.discountPercent, 12);
  assert.equal(validated.maxCap, 35);
  assert.equal(validated.validadeDias, 15);
  assert.equal(validated.codigoCupom, 'TESTE12');
});

test('Mesa Colaborativa: guest generation, invite URL, per-person + shared bill split, participant-aware Sommelier, and individual vs full-table coupon tiers', () => {
  // 1. Solo vs group guest generation
  const soloGuests = buildInitialTableGuests(1, ['Sem glúten']);
  assert.equal(soloGuests.length, 1);
  assert.equal(soloGuests[0].name, 'Você');
  assert.deepEqual(soloGuests[0].restrictions, ['Sem glúten']);

  const groupGuests = buildInitialTableGuests(4, ['Sem glúten']);
  assert.equal(groupGuests.length, 4);
  assert.deepEqual(
    groupGuests.map((g) => g.name),
    ['Você', '', '', '']
  );
  assert.deepEqual(
    groupGuests.map((g, idx) => getGuestDisplayLabel(g, idx)),
    ['Você', 'Convidado 2', 'Convidado 3', 'Convidado 4']
  );
  assert.deepEqual(groupGuests[0].restrictions, ['Sem glúten']);
  assert.deepEqual(groupGuests[1].restrictions, []);
  assert.equal(getGuestInitials(''), '');
  assert.equal(getGuestInitials('Emanuel'), 'EM');
  assert.equal(getGuestInitials('Maria Clara'), 'MC');

  // Adding a guest via + creates a blank slot (no fictional names)
  const withAdded = addTableGuest(soloGuests);
  assert.equal(withAdded.length, 2);
  assert.equal(withAdded[1].name, '');

  // 2. Invite URL builder
  const inviteUrl = buildTableInviteUrl('IFD-4821', 'http://localhost:3000');
  assert.equal(inviteUrl, 'http://localhost:3000/?mesa=IFD-4821');

  // 3. Collaborative bill split (individual + shared items split equally across 4 guests)
  const groupOrders = [
    {
      menuItemId: 1001,
      name: 'Prato do Host',
      category: 'Destaque' as const,
      price: 60,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: false,
    },
    {
      menuItemId: 1002,
      name: 'Prato do Convidado 2',
      category: 'Prato' as const,
      price: 50,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'guest-2',
      orderedByName: 'Convidado 2',
      sharedWithTable: false,
    },
    {
      menuItemId: 1020,
      name: 'Entrada Compartilhada',
      category: 'Entrada' as const,
      price: 40,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: true,
    },
    {
      menuItemId: 1025,
      name: 'Prato do Convidado 3',
      category: 'Prato' as const,
      price: 60,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'guest-3',
      orderedByName: 'Convidado 3',
      sharedWithTable: false,
    },
  ];

  const split = calculateTableSplit(groupOrders, groupGuests);
  assert.equal(split.tableTotal, 210);
  assert.equal(split.sharedTotal, 40);
  assert.equal(split.sharedPerGuest, 10);
  assert.equal(split.byGuest[0].totalShare, 70); // Você: 60 + 10
  assert.equal(split.byGuest[1].totalShare, 60); // Convidado 2: 50 + 10
  assert.equal(split.byGuest[1].name, 'Convidado 2');
  assert.equal(split.byGuest[2].totalShare, 70); // Convidado 3: 60 + 10
  assert.equal(split.byGuest[2].name, 'Convidado 3');
  assert.equal(split.byGuest[3].totalShare, 10); // Convidado 4: 0 + 10
  assert.equal(split.byGuest[3].name, 'Convidado 4');

  // 4. Participant-aware Sommelier speaks directly to Ana and respects Sem lactose
  const rest = RESTAURANTS[0];
  const menu = getMenuByRestaurantId(rest.id);
  const dish = menu.find((i) => i.category === 'Prato')!;
  const anaSommelier = fallbackSommelier([dish], rest, menu, ['Sem lactose'], {
    activeGuestName: 'Ana',
    isHost: false,
    guestCount: 4,
    tableDishNames: [dish.name],
  });
  assert.ok(anaSommelier.drink);
  assert.ok(
    anaSommelier.drink.pitchHarmonizacao.includes('Ana'),
    `Expected Sommelier drink pitch to address Ana, got: ${anaSommelier.drink.pitchHarmonizacao}`
  );
  const anaDrinkItem = menu.find((m) => m.id === anaSommelier.drink!.itemId)!;
  assert.equal(isItemCompatibleWithRestrictions(anaDrinkItem, ['Sem lactose']), true);

  // 5. Coupon calculation respects individual share (R$ 70 -> 10% cap 20) vs full table (R$ 210 -> 15% cap 55)
  const individualCoupon = fallbackCrmCampaign(rest, groupOrders, [], 5, [], {
    spentOverride: split.byGuest[0].totalShare,
    evaluatorName: 'Você',
    isHost: true,
  });
  assert.equal(individualCoupon.discountPercent, 10);
  assert.equal(individualCoupon.maxCap, 20);
  assert.equal(individualCoupon.economics.spentToday, 70);

  const fullTableCoupon = fallbackCrmCampaign(rest, groupOrders, [], 5, [], {
    spentOverride: split.tableTotal,
    evaluatorName: 'Você',
    isHost: true,
  });
  assert.equal(fullTableCoupon.discountPercent, 15);
  assert.equal(fullTableCoupon.maxCap, 55);
  assert.equal(fullTableCoupon.economics.spentToday, 210);
});

test('Real ?mesa= deep link: UTF-8 round-trip for 10 guests + order items, compact URL, and safe corrupted payload handling', () => {
  const rest = RESTAURANTS[0];
  const menu = getMenuByRestaurantId(rest.id);
  const destaque = menu.find((i) => i.category === 'Destaque')!;
  const bebida = menu.find((i) => i.category === 'Bebida')!;

  // Build 10 guests with Portuguese accented names and individual restrictions
  let guests = buildInitialTableGuests(10, ['Sem glúten']);
  assert.equal(guests.length, MAX_GUESTS_PER_TABLE);
  guests = guests.map((g, idx) =>
    idx === 1
      ? { ...g, name: 'João André', restrictions: ['Sem lactose'] }
      : idx === 2
        ? { ...g, name: 'Conceição', restrictions: ['Vegano', 'Sem glúten'] }
        : g
  );

  // Verify addTableGuest caps strictly at 10
  assert.equal(addTableGuest(guests).length, 10);

  const days = getUpcomingReservationDays(new Date(2026, 2, 27), 4);
  assert.equal(days.length, 4);
  assert.equal(days[0].shortDate, '27/03');
  assert.equal(days[0].isToday, true);
  assert.equal(days[1].shortDate, '28/03');

  const benefit = getBookingBenefitForRestaurant(rest);
  assert.ok(benefit.badge.length > 0 && benefit.rule.length > 10);

  const reservation = {
    code: 'IFD-7721',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: days[1].iso,
    dateLabel: days[1].shortDate,
    timeSlot: '20:30',
    guests: guests.length,
    seatingArea: 'Área silenciosa' as const,
    specialNote: 'Mesa perto da janela, aniversário do João',
    bookingBenefit: benefit,
    restrictions: ['Sem glúten' as const],
    tableGuests: guests,
    createdAt: new Date().toISOString(),
  };

  const orderItems = [
    {
      menuItemId: destaque.id,
      name: destaque.name,
      category: destaque.category,
      price: destaque.price,
      quantity: 2,
      viaUpsellIA: false,
      orderedByGuestId: guests[0].id,
      orderedByName: guests[0].name,
      sharedWithTable: false,
    },
    {
      menuItemId: bebida.id,
      name: bebida.name,
      category: bebida.category,
      price: bebida.price,
      quantity: 1,
      viaUpsellIA: true,
      orderedByGuestId: guests[1].id,
      orderedByName: guests[1].name,
      sharedWithTable: true,
    },
  ];

  // Build real shareable link using ?code=IFD-7721&mesa=... query params
  const link = buildTableInviteLink(reservation, orderItems, 'http://localhost:3000/');
  assert.ok(link.startsWith('http://localhost:3000/?code=IFD-7721&mesa='));
  assert.ok(link.length < 780, `Expected compact link under 780 chars, got ${link.length}`);

  const url = new URL(link);
  assert.equal(url.searchParams.get('code'), 'IFD-7721');
  const rawMesa = url.searchParams.get('mesa');
  assert.ok(rawMesa);

  const decoded = decodeTableInvite(rawMesa);
  assert.ok(decoded);
  assert.equal(decoded.rid, rest.id);
  assert.equal(decoded.code, 'IFD-7721');
  assert.equal(decoded.time, '20:30');
  assert.equal(decoded.area, 'Área silenciosa');
  assert.equal(decoded.note, 'Mesa perto da janela, aniversário do João');
  assert.equal(decoded.guests.length, 10);
  assert.equal(decoded.guests[1].name, 'João André');
  assert.deepEqual(decoded.guests[1].restrictions, ['Sem lactose']);
  assert.equal(decoded.guests[2].name, 'Conceição');
  assert.deepEqual(decoded.guests[2].restrictions, ['Vegano', 'Sem glúten']);
  assert.equal(decoded.guests[3].name, ''); // Blank slots survive ?mesa= round-trip!
  assert.equal(decoded.items.length, 2);

  const hydrated = hydrateInvitePayload(decoded);
  assert.ok(hydrated);
  assert.equal(hydrated.reservation.restaurantId, rest.id);
  assert.equal(hydrated.reservation.guests, 10);
  assert.equal(hydrated.reservation.tableGuests[3].name, '');
  assert.equal(hydrated.reservation.seatingArea, 'Área silenciosa');
  assert.equal(hydrated.orderItems.length, 2);
  assert.equal(hydrated.orderItems[0].quantity, 2);
  assert.equal(hydrated.orderItems[1].sharedWithTable, true);
  assert.equal(hydrated.orderItems[1].viaUpsellIA, true);

  // Corrupted / invalid payloads fail gracefully with null (never throw)
  assert.equal(decodeTableInvite(''), null);
  assert.equal(decodeTableInvite('CORROMPIDO!!!@@@###'), null);
  const badRid = encodeTableInvite({
    rid: 'R999999',
    code: 'IFD-0000',
    time: '19:00',
    guests: [{ id: 'host', name: 'Você', restrictions: [] }],
    items: [],
  });
  const decodedBad = decodeTableInvite(badRid);
  assert.ok(decodedBad);
  assert.equal(hydrateInvitePayload(decodedBad), null);

  // removeLastIdleGuest removes last guest without orders and protects guests with orders
  const threeGuests = buildInitialTableGuests(3, []);
  const ordersForGuest3 = [
    {
      menuItemId: destaque.id,
      name: destaque.name,
      category: destaque.category,
      price: destaque.price,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: threeGuests[2].id, // Bruno has an order
      orderedByName: threeGuests[2].name,
      sharedWithTable: false,
    },
  ];
  // Should remove Ana (guest-2, idle) while keeping Bruno (guest-3, has order)
  const afterRemove1 = removeLastIdleGuest(threeGuests, ordersForGuest3);
  assert.equal(afterRemove1.removed?.id, threeGuests[1].id);
  assert.equal(afterRemove1.guests.length, 2);
  // Trying to remove again fails because only host + Bruno (with order) remain
  const afterRemove2 = removeLastIdleGuest(afterRemove1.guests, ordersForGuest3);
  assert.equal(afterRemove2.removed, null);
  assert.equal(afterRemove2.guests.length, 2);
});

test('Meal period semantics: detectMealIntent overrides Night Mode for lunch/happy hour, preserves exact times, and keeps benefits & copy coherent', () => {
  // 1. Lunch detection (overrides Night Mode!)
  const lunchSimple = detectMealIntent('almoço barato na Vila Olímpia para 4 pessoas');
  assert.equal(lunchSimple.period, 'almoco');
  assert.equal(lunchSimple.preferredTime, '12:30');
  assert.equal(resolveEffectiveMealPeriod(lunchSimple, 'night'), 'almoco');
  assert.deepEqual(MEAL_PERIOD_SLOTS.almoco, [
    '11:30',
    '12:00',
    '12:30',
    '13:00',
    '13:30',
    '14:00',
  ]);
  assert.equal(
    getDefaultTimeForPeriod('almoco', lunchSimple.preferredTime),
    '12:30'
  );

  // Exact lunch hour cited
  const lunch13 = detectMealIntent('executivo na Faria Lima às 13h');
  assert.equal(lunch13.period, 'almoco');
  assert.equal(lunch13.preferredTime, '13:00');
  assert.equal(getDefaultTimeForPeriod('almoco', lunch13.preferredTime), '13:00');

  const lunchMeioDia = detectMealIntent('quero almoçar meio-dia em Pinheiros');
  assert.equal(lunchMeioDia.period, 'almoco');
  assert.equal(lunchMeioDia.preferredTime, '12:30');

  // 2. Happy Hour detection
  const hh = detectMealIntent('happy hour pós-expediente na Vila Madalena');
  assert.equal(hh.period, 'happy_hour');
  assert.equal(hh.preferredTime, '18:00');
  assert.equal(resolveEffectiveMealPeriod(hh, 'night'), 'happy_hour');
  assert.deepEqual(MEAL_PERIOD_SLOTS.happy_hour, [
    '17:00',
    '17:30',
    '18:00',
    '18:30',
    '19:00',
  ]);

  const hh1730 = detectMealIntent('fim de tarde 17h30 no Itaim');
  assert.equal(hh1730.period, 'happy_hour');
  assert.equal(hh1730.preferredTime, '17:30');

  // 3. Dinner detection
  const dinner = detectMealIntent('jantar romântico nos Jardins às 20h30');
  assert.equal(dinner.period, 'jantar');
  assert.equal(dinner.preferredTime, '20:30');
  assert.equal(resolveEffectiveMealPeriod(dinner, 'day'), 'jantar');
  assert.deepEqual(MEAL_PERIOD_SLOTS.jantar, [
    '19:00',
    '19:30',
    '20:00',
    '20:30',
    '21:00',
    '21:30',
  ]);

  // 4. Undefined period falls back cleanly to circadian mode
  const undef = detectMealIntent('restaurante italiano na Bela Vista');
  assert.equal(undef.period, 'indefinido');
  assert.equal(undef.preferredTime, null);
  assert.equal(resolveEffectiveMealPeriod(undef, 'day'), 'almoco');
  assert.equal(resolveEffectiveMealPeriod(undef, 'night'), 'jantar');

  // 5. Turn-coherent booking benefits
  const rest = RESTAURANTS.find((r) => r.concept === 'Italiana')!;
  const lunchBenefit = getBookingBenefitForRestaurant(rest, 'almoco');
  const hhBenefit = getBookingBenefitForRestaurant(rest, 'happy_hour');
  const dinnerBenefit = getBookingBenefitForRestaurant(rest, 'jantar');
  assert.ok(lunchBenefit.rule.toLowerCase().includes('almoço'));
  assert.ok(hhBenefit.rule.toLowerCase().includes('happy hour'));
  assert.ok(dinnerBenefit.rule.toLowerCase().includes('jantar'));

  // 6. Fallback Vibe Search copy respects lunch vs dinner coherence
  const lunchPre = preFilterRestaurantsWithGeo(
    'almoço barato na Vila Olímpia',
    [],
    RESTAURANTS,
    15
  );
  assert.equal(lunchPre.detectedMealIntent.period, 'almoco');
  const lunchResults = fallbackVibeSearch(
    'almoço barato na Vila Olímpia',
    [],
    lunchPre.candidates,
    lunchPre.detectedLocation
  );
  for (const r of lunchResults) {
    assert.ok(
      !r.motivoMatch.toLowerCase().includes('jantar'),
      `Lunch motivoMatch must not mention jantar: ${r.motivoMatch}`
    );
  }

  const dinnerPre = preFilterRestaurantsWithGeo(
    'jantar barato na Vila Olímpia',
    [],
    RESTAURANTS,
    15
  );
  assert.equal(dinnerPre.detectedMealIntent.period, 'jantar');
  const dinnerResults = fallbackVibeSearch(
    'jantar barato na Vila Olímpia',
    [],
    dinnerPre.candidates,
    dinnerPre.detectedLocation
  );
  for (const r of dinnerResults) {
    assert.ok(
      !r.motivoMatch.toLowerCase().includes('almoço'),
      `Dinner motivoMatch must not mention almoço: ${r.motivoMatch}`
    );
  }
});

test('Smart budget parsing: individual vs group total budget and preFilterRestaurantsWithGeo division', () => {
  // 1. Implicit per-person ("almoço barato até R$ 50")
  const b1 = extractBudgetIntent('almoço barato até R$ 50 na Vila Olímpia', 1);
  assert.ok(b1);
  assert.equal(b1.mode, 'per_person');
  assert.equal(b1.rawAmount, 50);
  assert.equal(b1.perPersonMax, 50);

  // 2. Explicit per-person even with group size ("até R$ 80 por pessoa para 4 pessoas")
  const b2 = extractBudgetIntent('jantar até R$ 80 por pessoa para 4 pessoas nos Jardins', 4);
  assert.ok(b2);
  assert.equal(b2.mode, 'per_person');
  assert.equal(b2.rawAmount, 80);
  assert.equal(b2.perPersonMax, 80);

  // 3. Explicit group total ("até R$ 200 no total para 4 pessoas" -> R$ 50/pessoa)
  const b3 = extractBudgetIntent('almoço até R$ 200 no total para 4 pessoas na Vila Olímpia', 4);
  assert.ok(b3);
  assert.equal(b3.mode, 'group_total');
  assert.equal(b3.rawAmount, 200);
  assert.equal(b3.perPersonMax, 50);
  assert.equal(b3.guestCountUsed, 4);

  // 4. preFilterRestaurantsWithGeo applies per-person ceiling of R$ 50 from R$ 200 total / 4
  const pre = preFilterRestaurantsWithGeo(
    'almoço até R$ 200 no total para 4 pessoas na Vila Olímpia',
    [],
    RESTAURANTS,
    15
  );
  assert.equal(pre.extractedGuests, 4);
  assert.equal(pre.budgetIntent?.mode, 'group_total');
  assert.equal(pre.budgetIntent?.perPersonMax, 50);
  assert.ok(
    pre.candidates.slice(0, 5).some((r) => r.avgTicket <= 55),
    `Expected top candidates to include avgTicket <= 55, got: ${pre.candidates
      .slice(0, 5)
      .map((r) => `${r.name}(R$${r.avgTicket})`)
      .join(', ')}`
  );
});

test('Named companion extraction: detects real names + inline restrictions, ignores places/generics, infers guest count, and pre-fills Mesa Colaborativa cleanly', () => {
  // 1. Single named companion
  const c1 = extractCompanionsFallback('vou jantar com o emanuel em Pinheiros');
  assert.deepEqual(c1, [{ name: 'Emanuel', restrictions: [] }]);
  assert.equal(resolveEffectiveGuestCount(null, c1), 2);

  // 2. Multiple companions + inline dietary restriction + SP neighborhood (never confuses Vila Olímpia)
  const c2 = extractCompanionsFallback(
    'almoço com a Maria e o Pedro que é vegano na Vila Olímpia'
  );
  assert.deepEqual(c2, [
    { name: 'Maria', restrictions: [] },
    { name: 'Pedro', restrictions: ['Vegano'] },
  ]);
  assert.equal(resolveEffectiveGuestCount(null, c2), 3);

  // 3. Generic terms MUST return empty array
  assert.deepEqual(extractCompanionsFallback('jantar com minha esposa nos Jardins'), []);
  assert.deepEqual(extractCompanionsFallback('happy hour com amigos na Vila Madalena'), []);
  assert.deepEqual(extractCompanionsFallback('almoço barato na Bela Vista para 4 pessoas'), []);
  assert.deepEqual(extractCompanionsFallback('jantar com a família em Moema'), []);

  // 4. Sanitizer filters invalid names & deduplicates
  const sanitized = sanitizeExtractedCompanions([
    { name: 'emanuel', restrictions: [] },
    { name: 'Vila Olímpia', restrictions: [] },
    { name: 'Emanuel', restrictions: ['Sem lactose'] },
    { name: 'sofia', restrictions: ['Vegano', 'invalid-tag'] },
  ]);
  assert.deepEqual(sanitized, [
    { name: 'Emanuel', restrictions: [] },
    { name: 'Sofia', restrictions: ['Vegano'] },
  ]);

  // 5. buildInitialTableGuests fills real names first and leaves remaining seats blank (no fictional names!)
  const guests = buildInitialTableGuests(4, ['Sem glúten'], [
    { name: 'Emanuel', restrictions: [] },
    { name: 'Thainá', restrictions: ['Sem lactose'] },
  ]);
  assert.equal(guests.length, 4);
  assert.deepEqual(
    guests.map((g) => g.name),
    ['Você', 'Emanuel', 'Thainá', '']
  );
  assert.deepEqual(guests[0].restrictions, ['Sem glúten']);
  assert.deepEqual(guests[1].restrictions, []);
  assert.deepEqual(guests[2].restrictions, ['Sem lactose']);
  assert.equal(getGuestInitials(guests[1].name), 'EM');
  assert.equal(getGuestDisplayLabel(guests[3], 3), 'Convidado 4');
});

test('Firebase RTDB REST sync serialization: clean URL, non-colliding concurrent keys, guestsMap/itemsMap round-trip, and full-table coupon tier jump', () => {
  // 1. Configurable DB URL has no trailing slash
  assert.ok(FIREBASE_DB_URL.startsWith('https://'));
  assert.ok(!FIREBASE_DB_URL.endsWith('/'));
  assert.equal(sanitizeRtdbKey('guest.2/foo#bar$baz'), 'guest_2_foo_bar_baz');

  // 2. Concurrent item keys for two phones ordering the exact same dish NEVER collide
  const hostKey = getCloudOrderItemKey({
    orderedByGuestId: 'host',
    menuItemId: 1001,
    sharedWithTable: false,
  });
  const emanuelKey = getCloudOrderItemKey({
    orderedByGuestId: 'guest-2',
    menuItemId: 1001,
    sharedWithTable: false,
  });
  const sharedKey = getCloudOrderItemKey({
    orderedByGuestId: 'host',
    menuItemId: 1001,
    sharedWithTable: true,
  });
  assert.equal(hostKey, 'host_1001_indiv');
  assert.equal(emanuelKey, 'guest-2_1001_indiv');
  assert.equal(sharedKey, 'host_1001_shared');
  assert.notEqual(hostKey, emanuelKey);
  assert.notEqual(hostKey, sharedKey);

  // 3. Cloud payload round-trip preserves guests order, restrictions, and both guests' items
  const rest = RESTAURANTS[0];
  const menu = getMenuByRestaurantId(rest.id);
  const dishA = menu.find((i) => i.category === 'Destaque')!;
  const dishB = menu.find((i) => i.category === 'Prato')!;
  const tableGuests = buildInitialTableGuests(2, ['Sem glúten'], [
    { name: 'Emanuel', restrictions: ['Vegano'] },
  ]);
  const reservation = {
    code: 'IFD-9021',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-27',
    dateLabel: '27/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 2,
    seatingArea: 'Varanda' as const,
    specialNote: 'Mesa perto do jardim',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: ['Sem glúten' as const],
    tableGuests,
    createdAt: new Date().toISOString(),
  };

  const orderItems = [
    {
      menuItemId: dishA.id,
      name: dishA.name,
      category: dishA.category,
      price: 133,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: false,
    },
    {
      menuItemId: dishB.id,
      name: dishB.name,
      category: dishB.category,
      price: 84,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: tableGuests[1].id,
      orderedByName: 'Emanuel',
      sharedWithTable: false,
    },
  ];

  const cloudPayload = buildCloudTablePayload(reservation, orderItems);
  assert.equal(Object.keys(cloudPayload.guestsMap).length, 2);
  assert.equal(Object.keys(cloudPayload.itemsMap).length, 2);

  const parsed = parseCloudTablePayload(cloudPayload);
  assert.ok(parsed);
  assert.equal(parsed.reservation.code, 'IFD-9021');
  assert.equal(parsed.reservation.restaurantId, rest.id);
  assert.deepEqual(
    parsed.guests.map((g) => g.name),
    ['Você', 'Emanuel']
  );
  assert.deepEqual(parsed.guests[1].restrictions, ['Vegano']);
  assert.equal(parsed.tableItems.length, 2);

  // Structural sync signature matches before and after round-trip
  assert.equal(
    computeTableSyncSignature(tableGuests, orderItems),
    computeTableSyncSignature(parsed.guests, parsed.tableItems)
  );

  // 4. Act 3 checkout split & "Vou pagar a conta toda" coupon tier recalculation
  const split = calculateTableSplit(parsed.tableItems, parsed.guests);
  assert.equal(split.byGuest[0].individualTotal, 133);
  assert.equal(split.byGuest[1].individualTotal, 84);
  assert.equal(split.sharedTotal, 0);
  assert.equal(split.tableTotal, 217);

  // Individual share (R$ 133) -> 12% OFF cap R$ 35
  const indivCoupon = calculateCouponRule(split.byGuest[0].totalShare, 5);
  assert.equal(indivCoupon.discountPercent, 12);
  assert.equal(indivCoupon.maxCap, 35);

  // Full table (R$ 217 > R$ 180) -> automatically jumps to 15% OFF cap R$ 55!
  const fullTableCoupon = calculateCouponRule(split.tableTotal, 5);
  assert.equal(fullTableCoupon.discountPercent, 15);
  assert.equal(fullTableCoupon.maxCap, 55);
});

test('GPS & Active Location: nearest neighborhood + 45km SP check, live filter, 3-level search priority, nearby 4-card showcase, and LGPD storage sanitization', () => {
  // 1. Nearest neighborhood inside Grande SP (Pinheiros coords)
  const pinheirosLookup = findNearestSpNeighborhood(-23.5669, -46.6931);
  assert.equal(pinheirosLookup.isWithinGrandeSp, true);
  assert.equal(pinheirosLookup.location.key, 'pinheiros');
  assert.ok(pinheirosLookup.distanceToSpCenterKm <= 45);

  // 2. Coordinates outside Grande SP (Rio de Janeiro) -> gracefully rejected (> 45km)
  const rioLookup = findNearestSpNeighborhood(-22.9068, -43.1729);
  assert.equal(rioLookup.isWithinGrandeSp, false);
  assert.ok(rioLookup.distanceToSpCenterKm > 300);

  // 3. Accent-insensitive neighborhood filter + popular chips exist in dictionary
  const filteredOlimpia = filterSpGeoLocations('olimpia');
  assert.ok(filteredOlimpia.some((l) => l.key === 'vila-olimpia'));
  const filteredOsasco = filterSpGeoLocations('osasco');
  assert.ok(filteredOsasco.some((l) => l.key === 'centro-osasco'));
  assert.equal(POPULAR_NEIGHBORHOOD_CHIPS.length, 8);
  for (const chip of POPULAR_NEIGHBORHOOD_CHIPS) {
    assert.ok(getSpGeoLocationByKey(chip.key), `Missing SP_GEO_LOCATIONS entry for chip ${chip.key}`);
  }

  // 4. Distance formatting for GPS vs manual vs query
  assert.equal(formatExactDistanceShort(0.42), '420 m');
  assert.equal(formatExactDistanceShort(0.65), '650 m');
  assert.equal(formatExactDistanceShort(1.43), '1,4 km');

  const belaVistaLoc = getSpGeoLocationByKey('bela-vista')!;
  const activeBelaVistaManual = {
    mode: 'manual' as const,
    lat: belaVistaLoc.lat,
    lng: belaVistaLoc.lng,
    label: belaVistaLoc.name,
    locationKey: belaVistaLoc.key,
    fromLabel: belaVistaLoc.fromLabel,
    inLabel: belaVistaLoc.inLabel,
    zona: belaVistaLoc.zona,
  };
  const activePinheirosGps = {
    mode: 'gps' as const,
    lat: -23.5667,
    lng: -46.6929,
    label: pinheirosLookup.location.name,
    locationKey: pinheirosLookup.location.key,
    fromLabel: pinheirosLookup.location.fromLabel,
    inLabel: pinheirosLookup.location.inLabel,
    zona: pinheirosLookup.location.zona,
  };

  assert.equal(
    formatDistanceBadge(0.65, activeLocationToSearchLocation(activePinheirosGps)),
    '650 m de você'
  );
  assert.equal(
    formatDistanceBadge(1.4, activeLocationToSearchLocation(activeBelaVistaManual)),
    '1,4 km da Bela Vista'
  );

  // 5. Priority 1 (Explicit neighborhood in query) overrides activeLocation
  const priority1 = preFilterRestaurantsWithGeo(
    'almoço na Faria Lima',
    [],
    RESTAURANTS,
    15,
    activeBelaVistaManual
  );
  assert.equal(priority1.detectedLocation?.key, 'faria-lima');
  assert.equal(priority1.detectedLocation?.source, 'query');
  assert.ok(
    priority1.candidates.slice(0, 5).some((r) => r.neighborhood === 'Faria Lima'),
    'Explicit Faria Lima query must override active Bela Vista location'
  );

  // 6. Priority 2 (Active GPS/manual location) applies when query cites no neighborhood
  const priority2 = preFilterRestaurantsWithGeo(
    'comida japonesa sem lactose',
    ['Sem lactose'],
    RESTAURANTS,
    15,
    activePinheirosGps
  );
  assert.equal(priority2.detectedLocation?.key, 'pinheiros');
  assert.equal(priority2.detectedLocation?.source, 'gps');
  for (const c of priority2.candidates) {
    assert.ok(typeof c.distanceKm === 'number' && c.distanceKm <= 6.0);
  }
  const gpsTop3 = fallbackVibeSearch(
    'comida japonesa sem lactose',
    ['Sem lactose'],
    priority2.candidates,
    priority2.detectedLocation
  );
  assert.equal(gpsTop3.length, 3);
  assert.ok(
    gpsTop3[0].motivoMatch.includes('de você'),
    `Expected GPS motivoMatch to reference distance from user, got: ${gpsTop3[0].motivoMatch}`
  );

  // 7. Priority 3 (Neither query neighborhood nor activeLocation) searches entire catalog
  const priority3 = preFilterRestaurantsWithGeo(
    'jantar romântico barato',
    [],
    RESTAURANTS,
    15,
    null
  );
  assert.equal(priority3.detectedLocation, null);
  assert.equal(priority3.candidates.length, 15);

  // 8. "Pertinho de [Bairro] agora" returns 4 closest distinct-concept restaurants & updates by coords
  const nearPaulista = getNearbyRestaurants(
    RESTAURANTS,
    getSpGeoLocationByKey('paulista')!.lat,
    getSpGeoLocationByKey('paulista')!.lng,
    4
  );
  const nearOsasco = getNearbyRestaurants(
    RESTAURANTS,
    getSpGeoLocationByKey('centro-osasco')!.lat,
    getSpGeoLocationByKey('centro-osasco')!.lng,
    4
  );
  assert.equal(nearPaulista.length, 4);
  assert.equal(nearOsasco.length, 4);
  assert.equal(new Set(nearPaulista.map((r) => r.concept)).size, 4);
  assert.ok(nearPaulista.every((r) => r.neighborhood === 'Paulista' && r.distanceKm < 0.5));
  assert.ok(nearOsasco.every((r) => r.neighborhood === 'Centro (Osasco)' && r.distanceKm < 0.5));

  // 9. LGPD storage sanitization strips GPS detectedLocation so exact GPS lat/lng NEVER persist
  const gpsState = {
    ...DEFAULT_JOURNEY_STATE,
    detectedLocation: activeLocationToSearchLocation(activePinheirosGps),
  };
  const sanitized = sanitizeJourneyStateForStorage(gpsState);
  assert.equal(sanitized.detectedLocation, null);
});

test('20. Cloud table reviews, consolidated table economics, and visit history merge/dedup', () => {
  const sampleRestaurant = RESTAURANTS[0];
  const hostReview = {
    guestId: 'host',
    guestName: 'Você',
    rating: 5,
    tags: ['Atendimento rápido', 'Comida incrível'],
    isDetractor: false,
    paidAmount: 145,
    couponCode: 'VOLTE12',
    discountPercent: 12,
    maxDiscountCap: 35,
    estimatedIncrementalRevenue: 127.6,
    message: 'Obrigado pela visita!',
    createdAt: '2026-11-27T18:00:00.000Z',
  };
  const guestReview = {
    guestId: 'guest-2',
    guestName: 'Emanuel',
    rating: 2,
    tags: ['Demorou muito'],
    isDetractor: true,
    paidAmount: 95,
    couponCode: 'VOLTA64',
    discountPercent: 20,
    maxDiscountCap: 40,
    estimatedIncrementalRevenue: 76,
    message: 'Sentimos muito pela demora.',
    createdAt: '2026-11-27T18:01:30.000Z',
  };

  // 1. Payload roundtrip with reviewsMap preserves both reviews sorted ascending by createdAt
  const baseRes = {
    code: 'IFD-9123',
    restaurantId: sampleRestaurant.id,
    restaurantName: sampleRestaurant.name,
    neighborhood: sampleRestaurant.neighborhood,
    cuisine: sampleRestaurant.cuisine,
    dateIso: '2026-11-27',
    dateLabel: 'Hoje, 27/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 2,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: { badge: 'Benefício', rule: 'Regra' },
    restrictions: [],
    tableGuests: [
      { id: 'host', name: 'Você', isHost: true, restrictions: [] },
      { id: 'guest-2', name: 'Emanuel', isHost: false, restrictions: [] },
    ],
    createdAt: '2026-11-27T17:30:00.000Z',
  };

  const payload = buildCloudTablePayload(baseRes, [], [guestReview, hostReview]);
  assert.ok(payload.reviewsMap?.host);
  assert.ok(payload.reviewsMap?.['guest-2']);

  const parsed = parseCloudTablePayload(payload);
  assert.ok(parsed);
  assert.equal(parsed!.tableReviews.length, 2);
  assert.equal(parsed!.tableReviews[0].guestId, 'host');
  assert.equal(parsed!.tableReviews[1].guestId, 'guest-2');
  assert.equal(parsed!.tableReviews[1].isDetractor, true);
  assert.equal(parsed!.tableReviews[1].couponCode, 'VOLTA64');

  // 2. computeTableSyncSignature detects newly added remote reviews
  const sigOneReview = computeTableSyncSignature(baseRes.tableGuests, [], [hostReview]);
  const sigTwoReviews = computeTableSyncSignature(
    baseRes.tableGuests,
    [],
    [hostReview, guestReview]
  );
  assert.notEqual(sigOneReview, sigTwoReviews);

  // 3. calculateTableEconomicsSummary sums promoter + detractor reviews accurately
  const summary = calculateTableEconomicsSummary([hostReview, guestReview]);
  assert.equal(summary.totalPaidAmount, 240);
  assert.equal(summary.totalMaxDiscountCap, 75);
  assert.equal(summary.totalEstimatedIncrementalRevenue, 203.6);
  assert.equal(summary.promoterCount, 1);
  assert.equal(summary.detractorCount, 1);

  // 4. parseCloudVisitHistory & mergeVisitHistory sort newest-first, deduplicate, and cap at 20
  const rawCloudHistory: Record<string, unknown> = {};
  for (let i = 1; i <= 24; i++) {
    const iso = new Date(Date.UTC(2026, 10, 27, 12, i, 0)).toISOString();
    rawCloudHistory[`vis-cloud-${i}`] = {
      id: `vis-cloud-${i}`,
      restaurantId: sampleRestaurant.id,
      restaurantName: sampleRestaurant.name,
      neighborhood: sampleRestaurant.neighborhood,
      reservationCode: `IFD-${1000 + i}`,
      guestName: i === 24 ? 'Emanuel' : 'Você',
      date: `27/11 12:${String(i).padStart(2, '0')}`,
      createdAt: iso,
      rating: i === 24 ? 2 : 5,
      feedbackTags: [],
      baseTicket: 100,
      aiUpsellAmount: 20,
      finalTicket: 120,
      aiUpsellPercent: 20,
      itemsCount: 2,
      couponCode: `CUPOM${i}`,
      discountPercent: i === 24 ? 20 : 12,
      maxCap: i === 24 ? 40 : 35,
    };
  }

  const parsedCloudVisits = parseCloudVisitHistory(rawCloudHistory);
  assert.equal(parsedCloudVisits.length, 24);
  assert.equal(parsedCloudVisits[0].id, 'vis-cloud-24');
  assert.equal(parsedCloudVisits[0].guestName, 'Emanuel');

  // Local duplicate (same reservationCode + guestName + couponCode) + one brand-new offline entry
  const localVisits = [
    {
      ...parsedCloudVisits[0],
      id: 'vis-local-dup',
    },
    {
      ...parsedCloudVisits[1],
      id: 'vis-local-newest',
      reservationCode: 'IFD-9999',
      guestName: 'Ana',
      couponCode: 'LOCAL99',
      createdAt: new Date(Date.UTC(2026, 10, 27, 13, 0, 0)).toISOString(),
    },
  ];

  const merged = mergeVisitHistory(parsedCloudVisits, localVisits, 20);
  assert.equal(merged.length, 20);
  assert.equal(merged[0].id, 'vis-local-newest');
  assert.equal(merged[1].id, 'vis-cloud-24');
  assert.equal(
    merged.filter((v) => v.couponCode === 'CUPOM24').length,
    1,
    'Duplicate visit by reservationCode + guestName + couponCode must be deduplicated'
  );
});

test('21. Expanded Portuguese companion extraction (levar, niver, surpreender, eu e) & Gemini+local safety merge', () => {
  // 1. Exact prompt scenario: "quero levar o emanuel para jantar" -> Emanuel (NEVER Ana)
  const q1 = extractCompanionsFromQuery('quero levar o emanuel para jantar');
  assert.deepEqual(q1, [{ name: 'Emanuel', restrictions: [] }]);
  const guests1 = buildInitialTableGuests(
    resolveEffectiveGuestCount(null, q1) ?? 2,
    [],
    q1
  );
  assert.equal(guests1.length, 2);
  assert.equal(guests1[0].name, 'Você');
  assert.equal(guests1[1].name, 'Emanuel');
  assert.equal(getGuestInitials(guests1[1].name), 'EM');

  // 2. Multiple names after "levar" + accented names
  const q2 = extractCompanionsFromQuery('levar o emanuel e a thainá pra comer pizza');
  assert.deepEqual(q2, [
    { name: 'Emanuel', restrictions: [] },
    { name: 'Thainá', restrictions: [] },
  ]);

  const q3 = extractCompanionsFromQuery('levar a maria e o joão no itaim');
  assert.deepEqual(q3, [
    { name: 'Maria', restrictions: [] },
    { name: 'João', restrictions: [] },
  ]);

  // 3. Invitation / celebration / birthday / "eu e" patterns
  assert.deepEqual(extractCompanionsFromQuery('aniversário da maria no itaim'), [
    { name: 'Maria', restrictions: [] },
  ]);
  assert.deepEqual(extractCompanionsFromQuery('niver do emanuel na paulista'), [
    { name: 'Emanuel', restrictions: [] },
  ]);
  assert.deepEqual(extractCompanionsFromQuery('surpreender o emanuel hoje'), [
    { name: 'Emanuel', restrictions: [] },
  ]);
  assert.deepEqual(extractCompanionsFromQuery('convidar a sofia e o bruno para almoçar'), [
    { name: 'Sofia', restrictions: [] },
    { name: 'Bruno', restrictions: [] },
  ]);
  assert.deepEqual(extractCompanionsFromQuery('eu e o emanuel jantar'), [
    { name: 'Emanuel', restrictions: [] },
  ]);
  assert.deepEqual(extractCompanionsFromQuery('almoço com o pedro (vegano) e a julia'), [
    { name: 'Pedro', restrictions: ['Vegano'] },
    { name: 'Julia', restrictions: [] },
  ]);

  // 4. Generic nouns / stop words / neighborhoods must NEVER become named companions
  const negatives = [
    'quero levar a família para jantar',
    'levar minha namorada pra comer pizza',
    'levar o esposo no itaim',
    'convidar clientes para almoço na faria lima',
    'chamar a galera e a equipe',
    'surpreender alguém especial hoje',
    'jantar com o pessoal do trabalho',
    'almoço com o chefe na vila olímpia',
  ];
  for (const neg of negatives) {
    assert.deepEqual(
      extractCompanionsFromQuery(neg),
      [],
      `Expected [] for generic query: "${neg}"`
    );
  }

  // 5. Safety merge: Gemini returning [] NEVER overwrites local extractor results
  const mergedEmptyGemini = mergeExtractedCompanions([], q1);
  assert.deepEqual(mergedEmptyGemini, [{ name: 'Emanuel', restrictions: [] }]);

  // 6. Case/accent-insensitive dedup + restriction union
  const mergedDup = mergeExtractedCompanions(
    [{ name: 'emanuel', restrictions: ['Sem lactose'] }],
    [{ name: 'Emanuel', restrictions: ['Sem glúten'] }, { name: 'Thainá', restrictions: [] }]
  );
  assert.equal(mergedDup.length, 2);
  assert.equal(mergedDup[0].name, 'Emanuel');
  assert.deepEqual(mergedDup[0].restrictions, ['Sem lactose', 'Sem glúten']);
  assert.equal(mergedDup[1].name, 'Thainá');

  // 7. Extra seats beyond 1 + companions remain blank (''), never filled with fictional names
  const guests4 = buildInitialTableGuests(4, [], q1);
  assert.equal(guests4.length, 4);
  assert.deepEqual(
    guests4.map((g) => g.name),
    ['Você', 'Emanuel', '', '']
  );

  // 8. Cloud RTDB serialization preserves blank guest slots intact
  const restSample = RESTAURANTS[0];
  const blankRes = {
    code: 'IFD-5510',
    restaurantId: restSample.id,
    restaurantName: restSample.name,
    neighborhood: restSample.neighborhood,
    cuisine: restSample.cuisine,
    dateIso: '2026-11-27',
    dateLabel: '27/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 3,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(restSample, 'jantar'),
    restrictions: [],
    tableGuests: buildInitialTableGuests(3, [], []),
    createdAt: new Date().toISOString(),
  };
  const parsedBlank = parseCloudTablePayload(buildCloudTablePayload(blankRes, []));
  assert.ok(parsedBlank);
  assert.deepEqual(
    parsedBlank!.guests.map((g) => g.name),
    ['Você', '', '']
  );
});

test('22. Simulated payments & Firebase paymentsMap sync: partial vs full settlement, covered-guest welcome coupon, and non-doubled table economics', () => {
  const rest = RESTAURANTS[0];
  const guests = [
    { id: 'host', name: 'Você', isHost: true, restrictions: [] },
    { id: 'guest-2', name: 'Lucas', isHost: false, restrictions: [] },
  ];
  const orderItems = [
    {
      menuItemId: 1001,
      name: 'Prato do Host',
      category: 'Destaque' as const,
      price: 88,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: false,
    },
    {
      menuItemId: 1002,
      name: 'Prato do Lucas',
      category: 'Prato' as const,
      price: 60,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'guest-2',
      orderedByName: 'Lucas',
      sharedWithTable: false,
    },
  ];
  const split = calculateTableSplit(orderItems, guests);
  assert.equal(split.tableTotal, 148);
  assert.equal(getPaymentMethodLabel('pix'), 'Pix');
  assert.equal(getPaymentMethodLabel('credit_card'), 'Cartão');

  // 1. Partial individual Pix payment by Você -> Lucas still pending, remaining = R$ 60
  const hostIndividualPix = {
    id: 'pay-host-individual',
    payerGuestId: 'host',
    payerName: 'Você',
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 88,
    paidAt: '2026-11-27T20:00:00.000Z',
  };
  const partialStatus = computeTablePaymentStatus([hostIndividualPix], guests, split);
  assert.equal(partialStatus.isPartiallyPaid, true);
  assert.equal(partialStatus.isFullySettled, false);
  assert.equal(partialStatus.fullPayment, null);
  assert.equal(partialStatus.alreadyPaidByIndividuals, 88);
  assert.equal(partialStatus.remainingTableAmount, 60);
  assert.deepEqual(partialStatus.paidGuestIds, ['host']);

  // 2. Full-table Credit Card payment by Você -> closes bill for Lucas automatically
  const hostFullCard = {
    id: 'pay-host-full',
    payerGuestId: 'host',
    payerName: 'Você',
    scope: 'full' as const,
    method: 'credit_card' as const,
    amount: 148,
    cardLabel: 'Mastercard •••• 4829',
    paidAt: '2026-11-27T20:05:00.000Z',
  };
  const fullStatus = computeTablePaymentStatus([hostFullCard], guests, split);
  assert.equal(fullStatus.isFullySettled, true);
  assert.equal(fullStatus.isPartiallyPaid, false);
  assert.equal(fullStatus.remainingTableAmount, 0);
  assert.deepEqual(fullStatus.paidGuestIds, ['host', 'guest-2']);

  // 3. Coupon basis: Você (full payer) gets coupon on R$ 148 (12% OFF, cap R$ 35);
  //    Lucas (covered by Você) gets welcome/return coupon on R$ 60 (10% OFF, cap R$ 20) with recordedPaidAmount = 0!
  const hostBasis = resolveGuestCouponBasis({
    guestId: 'host',
    rating: 5,
    individualShare: 88,
    tableTotal: 148,
    payFullTableSelected: true,
    isCollaborative: true,
    paymentStatus: fullStatus,
  });
  assert.equal(hostBasis.couponSpentBasis, 148);
  assert.equal(hostBasis.recordedPaidAmount, 148);
  assert.equal(hostBasis.coveredByFullPayer, null);
  assert.equal(calculateCouponRule(hostBasis.couponSpentBasis, 5).discountPercent, 12);

  const lucasBasisPromoter = resolveGuestCouponBasis({
    guestId: 'guest-2',
    rating: 5,
    individualShare: 60,
    tableTotal: 148,
    payFullTableSelected: false,
    isCollaborative: true,
    paymentStatus: fullStatus,
  });
  assert.equal(lucasBasisPromoter.couponSpentBasis, 60);
  assert.equal(lucasBasisPromoter.recordedPaidAmount, 0);
  assert.equal(lucasBasisPromoter.coveredByFullPayer?.payerName, 'Você');
  assert.equal(calculateCouponRule(lucasBasisPromoter.couponSpentBasis, 5).discountPercent, 10);

  // Zero-share covered guest still gets base welcome tier (10% OFF promoter / 20% OFF detractor)
  const zeroShareDetractor = resolveGuestCouponBasis({
    guestId: 'guest-2',
    rating: 2,
    individualShare: 0,
    tableTotal: 148,
    payFullTableSelected: false,
    isCollaborative: true,
    paymentStatus: fullStatus,
  });
  assert.equal(zeroShareDetractor.recordedPaidAmount, 0);
  assert.equal(calculateCouponRule(zeroShareDetractor.couponSpentBasis, 2).discountPercent, 20);

  // 4. Consolidated Table Economics NEVER double-counts when Você pays full table & both evaluate
  const hostReview = {
    guestId: 'host',
    guestName: 'Você',
    rating: 5,
    tags: ['Comida deliciosa'],
    isDetractor: false,
    paidAmount: 148,
    couponCode: 'HOST12',
    discountPercent: 12,
    maxDiscountCap: 35,
    estimatedIncrementalRevenue: 130.24,
    message: 'Obrigado!',
    createdAt: '2026-11-27T20:06:00.000Z',
  };
  const lucasReview = {
    guestId: 'guest-2',
    guestName: 'Lucas',
    rating: 5,
    tags: ['Ótimo atendimento'],
    isDetractor: false,
    paidAmount: 0,
    couponCode: 'LUCAS10',
    discountPercent: 10,
    maxDiscountCap: 20,
    estimatedIncrementalRevenue: 54,
    message: 'Volte sempre!',
    createdAt: '2026-11-27T20:07:00.000Z',
  };
  const econSummary = calculateTableEconomicsSummary(
    [hostReview, lucasReview],
    split.tableTotal,
    [hostFullCard]
  );
  assert.equal(econSummary.totalPaidAmount, 148);
  assert.equal(econSummary.totalMaxDiscountCap, 55);
  assert.equal(econSummary.totalEstimatedIncrementalRevenue, 184.24);
  assert.equal(econSummary.promoterCount, 2);

  // Even if legacy reviews accidentally summed above tableTotal, Real Table Total prevents double-counting
  const legacyDoubleReview = { ...lucasReview, paidAmount: 60 };
  const econSafe = calculateTableEconomicsSummary(
    [hostReview, legacyDoubleReview],
    split.tableTotal,
    [hostFullCard]
  );
  assert.equal(econSafe.totalPaidAmount, 148);

  // 5. Firebase RTDB paymentsMap round-trip & sync signature detection
  const res = {
    code: 'IFD-8842',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-27',
    dateLabel: 'Hoje, 27/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 2,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: [],
    tableGuests: guests,
    createdAt: '2026-11-27T19:00:00.000Z',
  };
  const cloudPayload = buildCloudTablePayload(res, orderItems, [hostReview], [hostFullCard]);
  assert.ok(cloudPayload.paymentsMap?.['pay-host-full']);
  const parsedCloud = parseCloudTablePayload(cloudPayload);
  assert.ok(parsedCloud);
  assert.equal(parsedCloud!.tablePayments.length, 1);
  assert.equal(parsedCloud!.tablePayments[0].scope, 'full');
  assert.equal(parsedCloud!.tablePayments[0].method, 'credit_card');
  assert.equal(parsedCloud!.tablePayments[0].amount, 148);
  assert.equal(parsedCloud!.tablePayments[0].cardLabel, 'Mastercard •••• 4829');

  const sigBeforePay = computeTableSyncSignature(guests, orderItems, [], []);
  const sigAfterPay = computeTableSyncSignature(guests, orderItems, [], [hostFullCard]);
  assert.notEqual(sigBeforePay, sigAfterPay);
});

test('23. Executive BI Analytics: parseAllCloudTables, non-doubled GMV, PLG, Sommelier margin lever, CRM ROI, filters & Excel UTF-8 BOM CSV', () => {
  const restA = RESTAURANTS[0];
  const restB = RESTAURANTS[25];

  const tableAPayload = buildCloudTablePayload(
    {
      code: 'IFD-7001',
      restaurantId: restA.id,
      restaurantName: restA.name,
      neighborhood: restA.neighborhood,
      cuisine: restA.cuisine,
      dateIso: '2026-11-28',
      dateLabel: '28/11',
      timeSlot: '20:00',
      mealPeriod: 'jantar',
      guests: 2,
      seatingArea: 'Principal',
      specialNote: '',
      bookingBenefit: getBookingBenefitForRestaurant(restA, 'jantar'),
      restrictions: [],
      tableGuests: [
        { id: 'host', name: 'Você', isHost: true, restrictions: [] },
        { id: 'guest-2', name: 'Emanuel', isHost: false, restrictions: [] },
      ],
      createdAt: '2026-11-28T19:00:00.000Z',
    },
    [
      {
        menuItemId: 101,
        name: 'Prato Principal A',
        category: 'Destaque',
        price: 120,
        quantity: 1,
        viaUpsellIA: false,
        orderedByGuestId: 'host',
        orderedByName: 'Você',
        sharedWithTable: false,
      },
      {
        menuItemId: 102,
        name: 'Vinho Sugerido IA',
        category: 'Bebida',
        price: 80,
        quantity: 1,
        viaUpsellIA: true,
        orderedByGuestId: 'guest-2',
        orderedByName: 'Emanuel',
        sharedWithTable: false,
      },
    ],
    [
      {
        guestId: 'host',
        guestName: 'Você',
        rating: 5,
        tags: ['Comida deliciosa', 'Ótimo atendimento'],
        isDetractor: false,
        paidAmount: 200,
        couponCode: 'PROMO5A',
        discountPercent: 15,
        maxDiscountCap: 55,
        estimatedIncrementalRevenue: 170,
        message: 'Excelente!',
        createdAt: '2026-11-28T20:10:00.000Z',
      },
      {
        guestId: 'guest-2',
        guestName: 'Emanuel',
        rating: 2,
        tags: ['Muito barulho', 'Demorou muito'],
        isDetractor: true,
        paidAmount: 0,
        couponCode: 'RECUP2A',
        discountPercent: 20,
        maxDiscountCap: 45,
        estimatedIncrementalRevenue: 110,
        message: 'Volte com 20% OFF!',
        createdAt: '2026-11-28T20:15:00.000Z',
      },
    ],
    [
      {
        id: 'pay-host-full',
        payerGuestId: 'host',
        payerName: 'Você',
        scope: 'full',
        method: 'credit_card',
        amount: 200,
        cardLabel: 'Mastercard •••• 4829',
        paidAt: '2026-11-28T20:05:00.000Z',
      },
    ]
  );

  const tableBPayload = buildCloudTablePayload(
    {
      code: 'IFD-7002',
      restaurantId: restB.id,
      restaurantName: restB.name,
      neighborhood: restB.neighborhood,
      cuisine: restB.cuisine,
      dateIso: '2026-11-28',
      dateLabel: '28/11',
      timeSlot: '12:30',
      mealPeriod: 'almoco',
      guests: 4,
      seatingArea: 'Varanda',
      specialNote: '',
      bookingBenefit: getBookingBenefitForRestaurant(restB, 'almoco'),
      restrictions: [],
      tableGuests: [
        { id: 'host', name: 'Você', isHost: true, restrictions: [] },
        { id: 'g2', name: 'Ana', isHost: false, restrictions: [] },
        { id: 'g3', name: 'Bruno', isHost: false, restrictions: [] },
        { id: 'g4', name: 'Carla', isHost: false, restrictions: [] },
      ],
      createdAt: '2026-11-28T12:00:00.000Z',
    },
    [
      {
        menuItemId: 201,
        name: 'Prato Executivo',
        category: 'Prato',
        price: 100,
        quantity: 2,
        viaUpsellIA: false,
        orderedByGuestId: 'host',
        orderedByName: 'Você',
        sharedWithTable: false,
      },
      {
        menuItemId: 202,
        name: 'Pudim da Casa',
        category: 'Sobremesa',
        price: 40,
        quantity: 1,
        viaUpsellIA: false,
        orderedByGuestId: 'g2',
        orderedByName: 'Ana',
        sharedWithTable: false,
      },
    ],
    [],
    [
      {
        id: 'pay-host-indiv',
        payerGuestId: 'host',
        payerName: 'Você',
        scope: 'individual',
        method: 'pix',
        amount: 200,
        paidAt: '2026-11-28T13:10:00.000Z',
      },
      {
        id: 'pay-g2-indiv',
        payerGuestId: 'g2',
        payerName: 'Ana',
        scope: 'individual',
        method: 'pix',
        amount: 40,
        paidAt: '2026-11-28T13:12:00.000Z',
      },
    ]
  );

  const parsedTables = parseAllCloudTables({
    'IFD-7001': tableAPayload,
    'IFD-7002': tableBPayload,
    corrupted: null,
  });
  assert.equal(parsedTables.length, 2);

  // Include a duplicate history record matching tableA's PROMO5A to prove ZERO double-counting
  const duplicateHistory = [
    {
      id: 'vis-dup-1',
      restaurantId: restA.id,
      restaurantName: restA.name,
      neighborhood: restA.neighborhood,
      reservationCode: 'IFD-7001',
      guestName: 'Você',
      date: '28/11 20:10',
      createdAt: '2026-11-28T20:10:00.000Z',
      rating: 5,
      feedbackTags: ['Comida deliciosa'],
      baseTicket: 120,
      aiUpsellAmount: 80,
      finalTicket: 200,
      aiUpsellPercent: 67,
      itemsCount: 2,
      couponCode: 'PROMO5A',
      discountPercent: 15,
      maxCap: 55,
    },
  ];

  const bi = computeBiAnalytics(parsedTables, duplicateHistory);

  // 1. GMV = 200 (Table A full card, NOT doubled by Emanuel's review) + 240 (Table B two Pix payments) = 440
  assert.equal(bi.kpis.gmvTotal, 440);
  assert.equal(bi.kpis.totalTablesCount, 2);
  assert.equal(bi.kpis.paidTablesCount, 2);
  assert.equal(bi.kpis.avgTicketPerTable, 220);
  assert.equal(bi.kpis.totalParticipants, 6);
  assert.equal(bi.kpis.plgAvgParticipantsPerTable, 3);
  assert.equal(bi.kpis.plgOrganicGuestsPerBooking, 2);

  // 2. CRM metrics deduplicated: 2 unique reviews (5★ & 2★ -> avg 3.5★, 1 detractor intercepted)
  assert.equal(bi.kpis.totalReviewsCount, 2);
  assert.equal(bi.kpis.avgRating, 3.5);
  assert.equal(bi.kpis.detractorsInterceptedCount, 1);
  // ROI: (170 + 110) / (55 + 45) = 280 / 100 = 2.8x
  assert.equal(bi.kpis.totalMaxCouponCost, 100);
  assert.equal(bi.kpis.totalEstimatedIncrementalRevenue, 280);
  assert.equal(bi.kpis.projectedRoiMultiple, 2.8);

  // 3. Payment mix: 2 Pix + 1 Credit Card = 3 payments; 1 Full + 2 Individual
  assert.equal(bi.paymentMix.totalPaymentsCount, 3);
  const pixSlice = bi.paymentMix.byMethod.find((s) => s.key === 'pix');
  const cardSlice = bi.paymentMix.byMethod.find((s) => s.key === 'credit_card');
  assert.equal(pixSlice?.count, 2);
  assert.equal(pixSlice?.amount, 240);
  assert.equal(cardSlice?.count, 1);
  assert.equal(cardSlice?.amount, 200);

  // 4. Margin lever: total command = 440; AI wine (80) + Pudim (40) = 120 (27.3%)
  assert.equal(bi.marginLever.totalCommandRevenue, 440);
  assert.equal(bi.marginLever.sommelierAiRevenue, 80);
  assert.equal(bi.marginLever.combinedLeverRevenue, 120);
  assert.equal(bi.marginLever.combinedLeverPercent, 27.3);

  // 5. Tag sentiment classification
  assert.equal(classifyTagSentiment('Comida deliciosa'), 'positive');
  assert.equal(classifyTagSentiment('Muito barulho'), 'alert');
  assert.equal(classifyTagSentiment('Demorou muito'), 'alert');

  // 6. Table filters
  assert.equal(filterBiDetailRows(bi.rows, 'all').length, 3);
  assert.equal(filterBiDetailRows(bi.rows, 'paid').length, 3);
  assert.equal(filterBiDetailRows(bi.rows, 'detractors').length, 1);
  assert.equal(filterBiDetailRows(bi.rows, 'detractors')[0].couponCode, 'RECUP2A');

  // 7. Excel UTF-8 BOM + semicolon CSV export
  const csv = buildBiCsvContent(bi.rows);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM for Excel accents');
  const csvLines = csv.slice(1).trim().split('\r\n');
  assert.equal(csvLines.length, 4, 'Header + 3 detail rows');
  assert.ok(csvLines[0].includes('Código da Mesa;Restaurante;Bairro;'));
  assert.ok(csv.includes('RECUP2A'));
  assert.ok(csv.includes('200,00'));
});

test('24. Session-locked collaborative profiles: perspective-aware names, host exclusion in welcome modal, owner-only comanda edits, and invite modal permissions', () => {
  // 1. Session storage key format
  assert.equal(getSessionGuestStorageKey('IFD-9021'), 'ifood_session_guest_IFD-9021');

  const guests = [
    { id: 'host', name: 'Você', isHost: true, restrictions: [] },
    { id: 'guest-2', name: 'Carlos', isHost: false, restrictions: [] },
    { id: 'guest-3', name: 'Marina', isHost: false, restrictions: ['Vegano' as const] },
    { id: 'guest-4', name: '', isHost: false, restrictions: [] },
  ];

  // 2. Host perspective (lockedGuestId = 'host')
  assert.equal(getDisplayGuestName(guests[0], 'host', 0), 'Você (titular)');
  assert.equal(getDisplayGuestName(guests[0], 'host', 0, { short: true }), 'Você');
  assert.equal(getDisplayGuestInitials(guests[0], 'host'), 'VO');
  assert.equal(getDisplayGuestName(guests[1], 'host', 1), 'Carlos');
  assert.equal(getDisplayGuestName(guests[2], 'host', 2), 'Marina');
  assert.equal(getDisplayGuestName(guests[3], 'host', 3), 'Convidado 4');

  // 3. Guest perspective (lockedGuestId = 'guest-2' / Carlos) — NEVER sees "Você" for the Host!
  assert.equal(getDisplayGuestName(guests[0], 'guest-2', 0), 'Anfitrião');
  assert.equal(getDisplayGuestName(guests[0], 'guest-2', 0, { short: true }), 'Anfitrião');
  assert.equal(getDisplayGuestInitials(guests[0], 'guest-2'), 'AN');
  assert.equal(getDisplayGuestName(guests[1], 'guest-2', 1), 'Carlos (você)');
  assert.equal(getDisplayGuestName(guests[1], 'guest-2', 1, { short: true }), 'Carlos');
  assert.equal(getDisplayGuestInitials(guests[1], 'guest-2'), 'CA');
  assert.equal(getDisplayGuestName(guests[2], 'guest-2', 2), 'Marina');
  assert.equal(getDisplayGuestInitials(guests[2], 'guest-2'), 'MA');
  assert.equal(getDisplayGuestName(guests[3], 'guest-2', 3), 'Convidado 4');

  // By-ID lookup for payments/orders also maps host's raw 'Você' to 'Anfitrião' on Carlos's device
  assert.equal(
    getDisplayGuestNameById(guests, 'host', 'guest-2', 'Você', { short: true }),
    'Anfitrião'
  );
  assert.equal(
    getDisplayGuestNameById([], 'host', 'guest-2', 'Você', { short: true }),
    'Anfitrião'
  );
  assert.equal(
    getDisplayGuestNameById(guests, 'guest-2', 'guest-2', 'Carlos', { short: true }),
    'Carlos'
  );

  // 4. GuestWelcomeModal NEVER lists the Host as a selectable option
  const selectable = getSelectableWelcomeGuests(guests);
  assert.deepEqual(
    selectable.map((g) => g.id),
    ['guest-2', 'guest-3']
  );
  assert.ok(!selectable.some((g) => g.isHost));

  // 5. Comanda ownership guard: Carlos can ONLY edit Carlos's items, never Host's or Marina's
  const hostItem = { orderedByGuestId: 'host' };
  const carlosItem = { orderedByGuestId: 'guest-2' };
  const marinaItem = { orderedByGuestId: 'guest-3' };
  assert.equal(canEditOrderItem(carlosItem, 'guest-2'), true);
  assert.equal(canEditOrderItem(hostItem, 'guest-2'), false);
  assert.equal(canEditOrderItem(marinaItem, 'guest-2'), false);
  assert.equal(canEditOrderItem(hostItem, 'host'), true);
  assert.equal(canEditOrderItem(carlosItem, 'host'), false);

  // 6. Invite modal permissions: Guest can ONLY edit their own restrictions (no renaming, no editing others)
  assert.deepEqual(canModifyGuestInInviteModal(guests[0], 'guest-2', false), {
    canEditName: false,
    canEditRestrictions: false,
  });
  assert.deepEqual(canModifyGuestInInviteModal(guests[1], 'guest-2', false), {
    canEditName: false,
    canEditRestrictions: true,
  });
  assert.deepEqual(canModifyGuestInInviteModal(guests[2], 'guest-2', false), {
    canEditName: false,
    canEditRestrictions: false,
  });
  // Host can edit guest names & guest restrictions
  assert.deepEqual(canModifyGuestInInviteModal(guests[1], 'host', true), {
    canEditName: true,
    canEditRestrictions: true,
  });
});

test('25. Birthday 8/8 mechanics ("Mesa de 8 = Aniversariante Grátis"), R$ 120 margin cap, DD/MM CRM opt-in, and Firebase/deep-link round-trip', () => {
  // 1. Catalog guarantees 2–3 birthdayFreeFor8 restaurants (cap R$ 120) in every single region
  for (const region of REGIONS) {
    const regional = RESTAURANTS.filter((r) => r.neighborhood === region);
    const birthdayHouses = regional.filter((r) => r.birthdayFreeFor8);
    assert.ok(
      birthdayHouses.length >= 2 && birthdayHouses.length <= 3,
      `Expected 2-3 birthday houses in ${region}, got ${birthdayHouses.length}`
    );
    for (const h of birthdayHouses) {
      assert.equal(h.birthdayMaxCap, DEFAULT_BIRTHDAY_MAX_CAP);
    }
  }

  // 2. Birthday intent detection & ranking boost in fallbackVibeSearch
  assert.equal(detectBirthdayIntent('aniversário na paulista'), true);
  assert.equal(detectBirthdayIntent('niver da maria no itaim'), true);
  assert.equal(detectBirthdayIntent('comemorar meu aniversario com 8 amigos'), true);
  assert.equal(detectBirthdayIntent('almoço barato na faria lima'), false);
  assert.deepEqual(
    extractCompanionsFromQuery('aniversário na paulista para 6 pessoas'),
    []
  );

  const pre = preFilterRestaurantsWithGeo(
    'aniversário na paulista',
    [],
    RESTAURANTS,
    15
  );
  const top3 = fallbackVibeSearch(
    'aniversário na paulista',
    [],
    pre.candidates,
    pre.detectedLocation
  );
  assert.equal(top3.length, 3);
  const top3Restaurants = top3.map((r) => getRestaurantById(r.restaurantId)!);
  assert.ok(
    top3Restaurants.filter((r) => r.birthdayFreeFor8).length >= 2,
    'Birthday search must prioritize birthdayFreeFor8 restaurants in top 3'
  );

  // 3. Benefit calculation: < 8 guests -> goal not reached, 0 discount
  const sixGuests = buildInitialTableGuests(6, []);
  const split6 = {
    tableTotal: 600,
    sharedTotal: 0,
    sharedPerGuest: 0,
    byGuest: sixGuests.map((g, i) => ({
      guestId: g.id,
      name: g.name || `Convidado ${i + 1}`,
      isHost: g.isHost,
      individualTotal: 100,
      sharedPortion: 0,
      totalShare: 100,
      itemsCount: 1,
    })),
  };
  const b6 = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: sixGuests,
    split: split6,
  });
  assert.equal(b6.targetGuests, BIRTHDAY_GOAL_GUESTS);
  assert.equal(b6.isGoalReached, false);
  assert.equal(b6.remainingGuests, 2);
  assert.equal(b6.discountAmount, 0);
  assert.equal(b6.netTableTotal, 600);

  // 4. Benefit calculation: 8 guests, host share R$ 95 (< R$ 120 cap) -> 100% covered!
  const eightGuests = buildInitialTableGuests(8, []);
  const split8UnderCap = {
    tableTotal: 795,
    sharedTotal: 0,
    sharedPerGuest: 0,
    byGuest: eightGuests.map((g, i) => ({
      guestId: g.id,
      name: g.name || `Convidado ${i + 1}`,
      isHost: g.isHost,
      individualTotal: i === 0 ? 95 : 100,
      sharedPortion: 0,
      totalShare: i === 0 ? 95 : 100,
      itemsCount: 1,
    })),
  };
  const b8Under = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: eightGuests,
    split: split8UnderCap,
  });
  assert.equal(b8Under.isGoalReached, true);
  assert.equal(b8Under.remainingGuests, 0);
  assert.equal(b8Under.discountAmount, 95);
  assert.equal(b8Under.hostNetShare, 0);
  assert.equal(b8Under.netTableTotal, 700);
  assert.equal(b8Under.payingGuestsCount, 7);
  assert.equal(b8Under.payingGuestsGrossRevenue, 700);

  // 5. Benefit calculation: 8 guests, host share R$ 180 (> R$ 120 cap) -> capped strictly at R$ 120!
  const split8OverCap = {
    tableTotal: 880,
    sharedTotal: 0,
    sharedPerGuest: 0,
    byGuest: eightGuests.map((g, i) => ({
      guestId: g.id,
      name: g.name || `Convidado ${i + 1}`,
      isHost: g.isHost,
      individualTotal: i === 0 ? 180 : 100,
      sharedPortion: 0,
      totalShare: i === 0 ? 180 : 100,
      itemsCount: 1,
    })),
  };
  const b8Over = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: eightGuests,
    split: split8OverCap,
  });
  assert.equal(b8Over.isGoalReached, true);
  assert.equal(b8Over.discountAmount, 120);
  assert.equal(b8Over.hostNetShare, 60);
  assert.equal(b8Over.netTableTotal, 760);
  assert.equal(b8Over.payingGuestsCount, 7);

  // computeTablePaymentStatus respects effectiveTableTotalOverride (netTableTotal)
  const payStatusNet = computeTablePaymentStatus(
    [],
    eightGuests,
    split8OverCap,
    b8Over.netTableTotal
  );
  assert.equal(payStatusNet.remainingTableAmount, 760);

  // 6. DD/MM input formatter & calendar validation
  assert.equal(formatBirthdayDayMonthInput('1405'), '14/05');
  assert.equal(formatBirthdayDayMonthInput('09/12extra'), '09/12');
  assert.equal(isValidBirthdayDayMonth('14/05'), true);
  assert.equal(isValidBirthdayDayMonth('29/02'), true);
  assert.equal(isValidBirthdayDayMonth('31/02'), false);
  assert.equal(isValidBirthdayDayMonth('15/13'), false);
  assert.equal(isValidBirthdayDayMonth('00/05'), false);

  // 7. Firebase RTDB & ?mesa= deep-link round-trip for birthday reservation + birthdayOptInsMap
  const bdayHouse = RESTAURANTS.find((r) => r.birthdayFreeFor8)!;
  const bdayRes = {
    code: 'IFD-8888',
    restaurantId: bdayHouse.id,
    restaurantName: bdayHouse.name,
    neighborhood: bdayHouse.neighborhood,
    cuisine: bdayHouse.cuisine,
    dateIso: '2026-11-28',
    dateLabel: '28/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 8,
    seatingArea: 'Varanda' as const,
    specialNote: 'Bolo às 21h',
    bookingBenefit: getBookingBenefitForRestaurant(bdayHouse, 'jantar'),
    isBirthdayReservation: true,
    birthdayMaxCap: 120,
    restrictions: [],
    tableGuests: eightGuests,
    createdAt: '2026-11-28T19:00:00.000Z',
  };
  const optIns = [
    {
      guestId: 'guest-2',
      guestName: 'Mariana',
      birthDayMonth: '14/05',
      createdAt: '2026-11-28T21:10:00.000Z',
    },
  ];

  // Deep-link round-trip
  const link = buildTableInviteLink(bdayRes, [], 'http://localhost:3000/');
  const rawMesa = new URL(link).searchParams.get('mesa')!;
  const decoded = decodeTableInvite(rawMesa)!;
  assert.equal(decoded.isBirthdayReservation, true);
  assert.equal(decoded.birthdayMaxCap, 120);
  const hydrated = hydrateInvitePayload(decoded)!;
  assert.equal(hydrated.reservation.isBirthdayReservation, true);
  assert.equal(hydrated.reservation.birthdayMaxCap, 120);

  // Firebase RTDB round-trip + signature change on opt-in
  const payload = buildCloudTablePayload(bdayRes, [], [], [], optIns);
  assert.equal(payload.isBirthdayReservation, true);
  assert.equal(payload.birthdayMaxCap, 120);
  assert.equal(payload.birthdayOptInsMap?.['guest-2']?.birthDayMonth, '14/05');
  const parsed = parseCloudTablePayload(payload)!;
  assert.equal(parsed.reservation.isBirthdayReservation, true);
  assert.equal(parsed.reservation.birthdayMaxCap, 120);
  assert.equal(parsed.birthdayOptIns.length, 1);
  assert.equal(parsed.birthdayOptIns[0].guestName, 'Mariana');
  assert.equal(parsed.birthdayOptIns[0].birthDayMonth, '14/05');

  const sigNoOptIn = computeTableSyncSignature(eightGuests, [], [], [], []);
  const sigWithOptIn = computeTableSyncSignature(eightGuests, [], [], [], optIns);
  assert.notEqual(sigNoOptIn, sigWithOptIn);
});

test('Real-time guest presence lock: per-tab session ID, occupied detection, exact warning copy, and Firebase claimedBySessionId round-trip + signature diff', () => {
  // 1. Session ID key and format
  assert.equal(CLIENT_SESSION_ID_KEY, 'ifood_client_session_id');
  const sessHost = generateClientSessionId();
  const sessA = generateClientSessionId();
  const sessB = generateClientSessionId();
  assert.match(sessHost, /^sess_\d+_[a-z0-9]+$/);
  assert.match(sessA, /^sess_\d+_[a-z0-9]+$/);
  assert.notEqual(sessA, sessB);

  // 2. Presence claim checks (unclaimed, own session, other session, host)
  const hostGuest = {
    id: 'host',
    name: 'Você',
    isHost: true,
    restrictions: [],
    claimedBySessionId: sessHost,
    claimedAt: '2026-11-28T21:00:00.000Z',
  };
  const freeGuest = {
    id: 'guest-2',
    name: 'Emanuel',
    isHost: false,
    restrictions: [],
  };
  const claimedByAGuest = {
    ...freeGuest,
    claimedBySessionId: sessA,
    claimedAt: '2026-11-28T21:01:00.000Z',
  };

  // Unclaimed guest is free for any invited session
  assert.equal(isGuestClaimedByOtherSession(freeGuest, sessA), false);
  assert.equal(canSessionClaimGuest(freeGuest, sessA), true);

  // Same session reloading their own tab is NEVER locked out
  assert.equal(isGuestClaimedByOtherSession(claimedByAGuest, sessA), false);
  assert.equal(canSessionClaimGuest(claimedByAGuest, sessA), true);

  // Different session sees the guest as occupied and blocked
  assert.equal(isGuestClaimedByOtherSession(claimedByAGuest, sessB), true);
  assert.equal(canSessionClaimGuest(claimedByAGuest, sessB), false);

  // Host is never claimable by invited guests
  assert.equal(canSessionClaimGuest(hostGuest, sessB), false);

  // 3. Exact required warning message
  assert.equal(
    buildGuestOccupiedWarningMessage('Emanuel'),
    "Emanuel já está na mesa em outro aparelho — você não pode clicar neste nome. Escolha o seu nome ou toque em 'Outro nome'."
  );

  // 4. Firebase RTDB payload round-trip preserves claimedBySessionId and claimedAt
  const rest = RESTAURANTS[0];
  const guestsBefore = [
    hostGuest,
    freeGuest,
    { id: 'guest-3', name: 'Carla', isHost: false, restrictions: [] },
  ];
  const guestsAfterClaim = [
    hostGuest,
    claimedByAGuest,
    { id: 'guest-3', name: 'Carla', isHost: false, restrictions: [] },
  ];
  const resObj = {
    code: 'IFD-7741',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-28',
    dateLabel: '28/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 3,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: [],
    tableGuests: guestsAfterClaim,
    createdAt: '2026-11-28T21:00:00.000Z',
  };

  const cloudPayload = buildCloudTablePayload(resObj, [], [], [], []);
  assert.equal(cloudPayload.guestsMap['host'].claimedBySessionId, sessHost);
  assert.equal(cloudPayload.guestsMap['guest-2'].claimedBySessionId, sessA);
  assert.equal(cloudPayload.guestsMap['guest-2'].claimedAt, '2026-11-28T21:01:00.000Z');
  assert.equal(cloudPayload.guestsMap['guest-3'].claimedBySessionId, undefined);

  const parsed = parseCloudTablePayload(cloudPayload)!;
  assert.equal(parsed.guests[0].claimedBySessionId, sessHost);
  assert.equal(parsed.guests[1].claimedBySessionId, sessA);
  assert.equal(parsed.guests[1].claimedAt, '2026-11-28T21:01:00.000Z');
  assert.equal(parsed.guests[2].claimedBySessionId, undefined);

  // 5. Polling signature changes immediately when a guest gets claimed by another session
  const sigBefore = computeTableSyncSignature(guestsBefore, []);
  const sigAfter = computeTableSyncSignature(guestsAfterClaim, []);
  assert.notEqual(sigBefore, sigAfter);
});

test('27. Anti-fraud Birthday Host checkout, real-time transparency panel, Firebase RTDB sync & BI analytics birthday_courtesy handling', () => {
  const bdayRest = RESTAURANTS.find((r) => r.birthdayFreeFor8);
  assert.ok(bdayRest, 'Catalog must include at least one birthdayFreeFor8 restaurant');

  const guests8 = [
    { id: 'host', name: 'Niklaus', isHost: true, isBirthdayPerson: true, restrictions: [] },
    { id: 'guest-2', name: 'Emanuel', isHost: false, restrictions: [] },
    { id: 'guest-3', name: 'Thiago', isHost: false, restrictions: [] },
    { id: 'guest-4', name: 'Marina', isHost: false, restrictions: [] },
    { id: 'guest-5', name: 'Lucas', isHost: false, restrictions: [] },
    { id: 'guest-6', name: 'Sofia', isHost: false, restrictions: [] },
    { id: 'guest-7', name: 'Rafael', isHost: false, restrictions: [] },
    { id: 'guest-8', name: 'Camila', isHost: false, restrictions: [] },
  ];

  // Scenario A: Host spent R$ 95 (<= R$ 120 cap), each of 7 friends spent R$ 100
  const itemsUnderCap = [
    {
      menuItemId: 1,
      name: 'Prato do Aniversariante',
      category: 'Destaque' as const,
      price: 95,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Niklaus',
      sharedWithTable: false,
    },
    ...guests8.slice(1).map((g, idx) => ({
      menuItemId: 10 + idx,
      name: `Prato ${g.name}`,
      category: 'Prato' as const,
      price: 100,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: g.id,
      orderedByName: g.name,
      sharedWithTable: false,
    })),
  ];

  const splitUnder = calculateTableSplit(itemsUnderCap, guests8);
  const bdayUnder = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: guests8,
    split: splitUnder,
  });
  assert.equal(bdayUnder.isGoalReached, true);
  assert.equal(bdayUnder.discountAmount, 95);
  assert.equal(bdayUnder.hostNetShare, 0);

  // 1. Only 5 of 7 paying guests paid -> Host MUST remain locked waiting for Thiago & Camila!
  const fivePayments = guests8.slice(1, 6).map((g, idx) => ({
    id: `pay-${g.id}-individual`,
    payerGuestId: g.id,
    payerName: g.name,
    scope: 'individual' as const,
    method: (idx % 2 === 0 ? 'pix' : 'credit_card') as 'pix' | 'credit_card',
    amount: 100,
    paidAt: `2026-11-28T21:0${idx}:00.000Z`,
  }));
  const status5 = computeTablePaymentStatus(
    fivePayments,
    guests8,
    splitUnder,
    bdayUnder.netTableTotal
  );
  const trans5 = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests8,
    split: splitUnder,
    paymentStatus: status5,
    birthdaySummary: bdayUnder,
    activeGuestId: 'host',
    isBirthdayReservation: true,
    birthdayHostName: 'Niklaus',
  });

  assert.equal(trans5.payingGuestsCount, 7);
  assert.equal(trans5.paidPayingGuestsCount, 5);
  assert.equal(trans5.allPayingGuestsSettled, false);
  assert.equal(trans5.birthdayCheckout.isCurrentUserBirthdayHost, true);
  assert.equal(trans5.birthdayCheckout.allOtherGuestsPaid, false);
  assert.equal(trans5.birthdayCheckout.otherGuestsPending.length, 2);
  assert.deepEqual(
    trans5.birthdayCheckout.otherGuestsPending.map((p) => p.name),
    ['Rafael', 'Camila']
  );
  assert.equal(trans5.birthdayCheckout.courtesyAmount, 95);
  assert.equal(trans5.birthdayCheckout.hostRemainingAfterCourtesy, 0);

  // 2. All 7 paying guests paid -> Host unlocks celebratory 100% zeroed courtesy!
  const all7Payments = guests8.slice(1).map((g, idx) => ({
    id: `pay-${g.id}-individual`,
    payerGuestId: g.id,
    payerName: g.name,
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 100,
    paidAt: `2026-11-28T21:1${idx}:00.000Z`,
  }));
  const status7 = computeTablePaymentStatus(
    all7Payments,
    guests8,
    splitUnder,
    bdayUnder.netTableTotal
  );
  const trans7 = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests8,
    split: splitUnder,
    paymentStatus: status7,
    birthdaySummary: bdayUnder,
    activeGuestId: 'host',
    isBirthdayReservation: true,
    birthdayHostName: 'Niklaus',
  });
  assert.equal(trans7.paidPayingGuestsCount, 7);
  assert.equal(trans7.allPayingGuestsSettled, true);
  assert.equal(trans7.birthdayCheckout.allOtherGuestsPaid, true);
  assert.equal(trans7.birthdayCheckout.otherGuestsPending.length, 0);
  assert.equal(trans7.birthdayCheckout.hostRemainingAfterCourtesy, 0);

  // Scenario B: Host spent R$ 174 (> R$ 120 cap) -> charges ONLY R$ 54 difference after all 7 pay!
  const itemsOverCap = [
    {
      menuItemId: 1,
      name: 'Prato Premium Aniversariante',
      category: 'Destaque' as const,
      price: 174,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Niklaus',
      sharedWithTable: false,
    },
    ...itemsUnderCap.slice(1),
  ];
  const splitOver = calculateTableSplit(itemsOverCap, guests8);
  const bdayOver = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: guests8,
    split: splitOver,
  });
  const status7Over = computeTablePaymentStatus(
    all7Payments,
    guests8,
    splitOver,
    bdayOver.netTableTotal
  );
  const transOver = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests8,
    split: splitOver,
    paymentStatus: status7Over,
    birthdaySummary: bdayOver,
    activeGuestId: 'host',
    isBirthdayReservation: true,
    birthdayHostName: 'Niklaus',
  });
  assert.equal(transOver.birthdayCheckout.allOtherGuestsPaid, true);
  assert.equal(transOver.birthdayCheckout.courtesyAmount, 120);
  assert.equal(transOver.birthdayCheckout.hostRemainingAfterCourtesy, 54);
  assert.equal(transOver.pendingRows.length, 1);
  assert.equal(transOver.pendingRows[0].amount, 54);
  assert.equal(transOver.pendingRows[0].isCourtesyDifference, true);

  // 3. Payment method label + Firebase RTDB round-trip for birthdayHostName, isBirthdayPerson & birthday_courtesy
  assert.equal(getPaymentMethodLabel('birthday_courtesy'), 'Cortesia Aniversário');

  const courtesyPayment = {
    id: 'pay-host-individual',
    payerGuestId: 'host',
    payerName: 'Niklaus',
    scope: 'individual' as const,
    method: 'birthday_courtesy' as const,
    amount: 0,
    cardLabel: 'Cortesia Aniversário',
    paidAt: '2026-11-28T21:20:00.000Z',
  };
  const bdayRes = {
    code: 'IFD-8812',
    restaurantId: bdayRest!.id,
    restaurantName: bdayRest!.name,
    neighborhood: bdayRest!.neighborhood,
    cuisine: bdayRest!.cuisine,
    dateIso: '2026-11-28',
    dateLabel: '28/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 8,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(bdayRest!, 'jantar'),
    restrictions: [],
    tableGuests: guests8,
    isBirthdayReservation: true,
    birthdayMaxCap: 120,
    birthdayHostName: 'Niklaus',
    createdAt: '2026-11-28T20:00:00.000Z',
  };
  const payload = buildCloudTablePayload(
    bdayRes,
    itemsUnderCap,
    [],
    [...all7Payments, courtesyPayment],
    []
  );
  const parsed = parseCloudTablePayload(payload)!;
  assert.equal(parsed.reservation.birthdayHostName, 'Niklaus');
  assert.equal(parsed.guests[0].isBirthdayPerson, true);
  const parsedCourtesy = parsed.tablePayments.find((p) => p.payerGuestId === 'host');
  assert.equal(parsedCourtesy?.method, 'birthday_courtesy');
  assert.equal(parsedCourtesy?.amount, 0);

  // 4. BI analytics: birthday_courtesy (R$ 0) does NOT inflate GMV or credit card count, and sets birthdayCourtesyApplied
  const bi = computeBiAnalytics([parsed], []);
  assert.equal(bi.kpis.gmvTotal, 700);
  const cardSlice = bi.paymentMix.byMethod.find((s) => s.key === 'credit_card');
  const pixSlice = bi.paymentMix.byMethod.find((s) => s.key === 'pix');
  assert.equal(cardSlice?.count, 0);
  assert.equal(pixSlice?.count, 7);
  assert.equal(bi.rows[0].birthdayCourtesyApplied, true);
});

test('28. State Coherence Refactoring (Acts 1-3) & Faithful BI Dashboard (closing behaviors, real financial mix, courtesies, coveredGuestIds & CSV)', () => {
  const rest = RESTAURANTS.find((r) => r.birthdayFreeFor8) ?? RESTAURANTS[0];

  // --- PART A: 3-person table with 1 zero-consumption guest (Camila R$ 0) ---
  const guests3 = [
    { id: 'host', name: 'Você', isHost: true, restrictions: [] },
    { id: 'guest-2', name: 'Emanuel', isHost: false, restrictions: [] },
    { id: 'guest-3', name: 'Camila', isHost: false, restrictions: [] },
  ];
  const items3 = [
    {
      menuItemId: 10,
      name: 'Bife Ancho',
      category: 'Destaque' as const,
      price: 120,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: false,
    },
    {
      menuItemId: 11,
      name: 'Risoto',
      category: 'Prato' as const,
      price: 80,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'guest-2',
      orderedByName: 'Emanuel',
      sharedWithTable: false,
    },
  ];
  const split3 = calculateTableSplit(items3, guests3);
  const bdayInactive = calculateBirthdayBenefitSummary({
    isBirthdayReservation: false,
    restaurantBirthdayEligible: true,
    tableGuests: guests3,
    split: split3,
  });

  // Before anyone pays:
  const pay0 = computeTablePaymentStatus([], guests3, split3);
  const trans0Host = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests3,
    split: split3,
    paymentStatus: pay0,
    birthdaySummary: bdayInactive,
    activeGuestId: 'host',
  });
  // Camila (R$ 0) is NEVER in pendingRows ("Faltam pagar")
  assert.deepEqual(
    trans0Host.pendingRows.map((p) => p.guestId),
    ['host', 'guest-2']
  );

  // Rule 4a: Host sees group_choice_full (2 pending, nobody paid yet)
  const cohHost0 = computeAct3PaymentCoherence({
    tableGuests: guests3,
    split: split3,
    paymentStatus: pay0,
    transparency: trans0Host,
    birthdaySummary: bdayInactive,
    lockedGuestId: 'host',
  });
  assert.equal(cohHost0.uiMode, 'group_choice_full');
  assert.equal(cohHost0.myRemainingAmount, 120);
  assert.equal(cohHost0.remainingTablePayableAmount, 200);
  assert.equal(cohHost0.canUnlockRating, false);

  // Rule 1: Camila (R$ 0) sees zero_consumption, rating unlocked, otherPendingTotal = 200
  const cohCamila0 = computeAct3PaymentCoherence({
    tableGuests: guests3,
    split: split3,
    paymentStatus: pay0,
    transparency: trans0Host,
    birthdaySummary: bdayInactive,
    lockedGuestId: 'guest-3',
  });
  assert.equal(cohCamila0.uiMode, 'zero_consumption');
  assert.equal(cohCamila0.myRemainingAmount, 0);
  assert.equal(cohCamila0.canUnlockRating, true);
  assert.equal(cohCamila0.otherPendingTotal, 200);

  // After Host pays individual (R$ 120):
  const hostIndivPay = {
    id: 'pay-host-individual',
    payerGuestId: 'host',
    payerName: 'Você',
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 120,
    coveredGuestIds: ['host'],
    paidAt: '2026-11-29T10:00:00.000Z',
  };
  const pay1 = computeTablePaymentStatus([hostIndivPay], guests3, split3);
  const trans1Emanuel = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests3,
    split: split3,
    paymentStatus: pay1,
    birthdaySummary: bdayInactive,
    activeGuestId: 'guest-2',
  });
  // Rule 3: Emanuel is the LAST remaining payer -> last_remaining_payer (NO "Vou pagar a conta toda")
  const cohEmanuel1 = computeAct3PaymentCoherence({
    tableGuests: guests3,
    split: split3,
    paymentStatus: pay1,
    transparency: trans1Emanuel,
    birthdaySummary: bdayInactive,
    lockedGuestId: 'guest-2',
  });
  assert.equal(cohEmanuel1.uiMode, 'last_remaining_payer');
  assert.equal(cohEmanuel1.myRemainingAmount, 80);
  assert.equal(cohEmanuel1.otherPendingPayers.length, 0);

  // --- PART B: Rule 2 (Solo 1-person table) ---
  const soloGuest = [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }];
  const soloItems = [items3[0]];
  const soloSplit = calculateTableSplit(soloItems, soloGuest);
  const soloPay0 = computeTablePaymentStatus([], soloGuest, soloSplit);
  const soloTrans0 = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: soloGuest,
    split: soloSplit,
    paymentStatus: soloPay0,
    birthdaySummary: calculateBirthdayBenefitSummary({
      isBirthdayReservation: false,
      restaurantBirthdayEligible: false,
      tableGuests: soloGuest,
      split: soloSplit,
    }),
    activeGuestId: 'host',
  });
  const cohSolo = computeAct3PaymentCoherence({
    tableGuests: soloGuest,
    split: soloSplit,
    paymentStatus: soloPay0,
    transparency: soloTrans0,
    birthdaySummary: calculateBirthdayBenefitSummary({
      isBirthdayReservation: false,
      restaurantBirthdayEligible: false,
      tableGuests: soloGuest,
      split: soloSplit,
    }),
    lockedGuestId: 'host',
  });
  assert.equal(cohSolo.uiMode, 'solo_direct');
  assert.equal(cohSolo.myRemainingAmount, 120);

  // --- PART C: Rule 4b + Rule 5 (4-person table with 'remaining' + coveredGuestIds) ---
  const guests4 = [
    { id: 'host', name: 'Você', isHost: true, restrictions: [] },
    { id: 'g2', name: 'Lucas', isHost: false, restrictions: [] },
    { id: 'g3', name: 'Mariana', isHost: false, restrictions: [] },
    { id: 'g4', name: 'Pedro', isHost: false, restrictions: [] },
  ];
  const items4 = guests4.map((g, idx) => ({
    menuItemId: 20 + idx,
    name: `Prato ${g.name}`,
    category: 'Prato' as const,
    price: 100,
    quantity: 1,
    viaUpsellIA: false,
    orderedByGuestId: g.id,
    orderedByName: g.name,
    sharedWithTable: false,
  }));
  const split4 = calculateTableSplit(items4, guests4);
  const bday4 = calculateBirthdayBenefitSummary({
    isBirthdayReservation: false,
    restaurantBirthdayEligible: false,
    tableGuests: guests4,
    split: split4,
  });

  // Lucas pays his own part (R$ 100)
  const lucasPay = {
    id: 'pay-g2-individual',
    payerGuestId: 'g2',
    payerName: 'Lucas',
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 100,
    coveredGuestIds: ['g2'],
    paidAt: '2026-11-29T10:05:00.000Z',
  };
  const status4Partial = computeTablePaymentStatus([lucasPay], guests4, split4);
  const trans4Mariana = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests4,
    split: split4,
    paymentStatus: status4Partial,
    birthdaySummary: bday4,
    activeGuestId: 'g3',
  });
  const cohMariana = computeAct3PaymentCoherence({
    tableGuests: guests4,
    split: split4,
    paymentStatus: status4Partial,
    transparency: trans4Mariana,
    birthdaySummary: bday4,
    lockedGuestId: 'g3',
  });
  // Rule 4b: Mariana sees group_choice_remaining with Host & Pedro remaining (R$ 300)
  assert.equal(cohMariana.uiMode, 'group_choice_remaining');
  assert.equal(cohMariana.remainingTablePayableAmount, 300);

  // Mariana pays 'remaining' covering herself, Host and Pedro
  const marianaRemainingPay = {
    id: 'pay-g3-remaining',
    payerGuestId: 'g3',
    payerName: 'Mariana',
    scope: 'remaining' as const,
    method: 'credit_card' as const,
    amount: 300,
    cardLabel: 'Visa •••• 1111',
    coveredGuestIds: ['g3', 'host', 'g4'],
    paidAt: '2026-11-29T10:08:00.000Z',
  };
  const status4Settled = computeTablePaymentStatus(
    [lucasPay, marianaRemainingPay],
    guests4,
    split4
  );
  assert.equal(status4Settled.isFullySettled, true);
  const trans4Pedro = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: guests4,
    split: split4,
    paymentStatus: status4Settled,
    birthdaySummary: bday4,
    activeGuestId: 'g4',
  });
  // Rule 5: Pedro sees covered_by_other with rating unlocked and recordedPaidAmount = 0!
  const cohPedro = computeAct3PaymentCoherence({
    tableGuests: guests4,
    split: split4,
    paymentStatus: status4Settled,
    transparency: trans4Pedro,
    birthdaySummary: bday4,
    lockedGuestId: 'g4',
  });
  assert.equal(cohPedro.uiMode, 'covered_by_other');
  assert.equal(cohPedro.coveredByOtherPayment?.payerName, 'Mariana');
  assert.equal(cohPedro.canUnlockRating, true);
  assert.equal(cohPedro.isTableFullySettled, true);

  const pedroCouponBasis = resolveGuestCouponBasis({
    guestId: 'g4',
    rating: 5,
    individualShare: 100,
    tableTotal: 400,
    payFullTableSelected: false,
    isCollaborative: true,
    paymentStatus: status4Settled,
  });
  assert.equal(pedroCouponBasis.recordedPaidAmount, 0);
  assert.equal(pedroCouponBasis.coveredByFullPayer?.payerName, 'Mariana');

  // --- PART D: Firebase RTDB round-trip for all 6 scopes & coveredGuestIds + BI closing behaviors ---
  assert.equal(
    classifyTableClosingBehavior(1, [{ ...hostIndivPay, scope: 'solo' }]),
    'solo'
  );
  assert.equal(
    classifyTableClosingBehavior(4, [lucasPay, marianaRemainingPay]),
    'mixed_remaining'
  );
  assert.equal(
    classifyTableClosingBehavior(3, [{ ...hostIndivPay, scope: 'full' }]),
    'full_single'
  );
  assert.equal(
    classifyTableClosingBehavior(3, [hostIndivPay]),
    'divided'
  );

  // Build 4 tables for BI verification:
  // 1) Solo table (paid R$ 120 via Pix) -> 'solo', Quitado 100%
  // 2) Mixed remaining table (paid R$ 100 Pix + R$ 300 Card = R$ 400) -> 'mixed_remaining', Quitado 100%
  // 3) Partial table (Host paid R$ 120 Pix, Emanuel R$ 80 pending, Camila R$ 0 open) -> 'divided', Parcial (1/3 pagos)
  // 4) Open table (no payment yet) -> Em aberto
  // 5) Birthday 8/8 table (7 paid R$ 100 Pix = R$ 700, Host courtesy R$ 0 abatendo R$ 95) -> 'divided', Quitado 100%, Cortesia R$ 95
  const makeBaseRes = (
    code: string,
    guests: typeof guests4,
    isBday = false
  ) => ({
    code,
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-29',
    dateLabel: '29/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: guests.length,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: [],
    tableGuests: guests,
    isBirthdayReservation: isBday,
    birthdayMaxCap: isBday ? 120 : undefined,
    birthdayHostName: isBday ? 'Aniversariante' : undefined,
    createdAt: '2026-11-29T10:00:00.000Z',
  });

  const soloParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      makeBaseRes('IFD-9101', soloGuest),
      soloItems,
      [],
      [
        {
          id: 'pay-host-solo',
          payerGuestId: 'host',
          payerName: 'Você',
          scope: 'solo',
          method: 'pix',
          amount: 120,
          coveredGuestIds: ['host'],
          paidAt: '2026-11-29T10:01:00.000Z',
        },
      ]
    )
  )!;
  assert.equal(soloParsed.tablePayments[0].scope, 'solo');
  assert.deepEqual(soloParsed.tablePayments[0].coveredGuestIds, ['host']);

  const mixedParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      makeBaseRes('IFD-9102', guests4),
      items4,
      [],
      [lucasPay, marianaRemainingPay]
    )
  )!;
  const parsedRemaining = mixedParsed.tablePayments.find(
    (p) => p.scope === 'remaining'
  );
  assert.ok(parsedRemaining, 'remaining scope must survive RTDB round-trip');
  assert.deepEqual(parsedRemaining?.coveredGuestIds, ['g3', 'host', 'g4']);

  const partialParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      makeBaseRes('IFD-9103', guests3),
      items3,
      [],
      [hostIndivPay]
    )
  )!;

  const openParsed = parseCloudTablePayload(
    buildCloudTablePayload(makeBaseRes('IFD-9104', guests3), items3, [], [])
  )!;

  const guests8 = Array.from({ length: 8 }, (_, idx) => ({
    id: idx === 0 ? 'host' : `g${idx + 1}`,
    name: idx === 0 ? 'Aniversariante' : `Amigo ${idx}`,
    isHost: idx === 0,
    isBirthdayPerson: idx === 0,
    restrictions: [],
  }));
  const items8 = [
    {
      menuItemId: 30,
      name: 'Prato Aniversariante',
      category: 'Destaque' as const,
      price: 95,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Aniversariante',
      sharedWithTable: false,
    },
    ...guests8.slice(1).map((g, idx) => ({
      menuItemId: 31 + idx,
      name: `Prato ${g.name}`,
      category: 'Prato' as const,
      price: 100,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: g.id,
      orderedByName: g.name,
      sharedWithTable: false,
    })),
  ];
  const bdayPayments = [
    ...guests8.slice(1).map((g, idx) => ({
      id: `pay-${g.id}-individual`,
      payerGuestId: g.id,
      payerName: g.name,
      scope: 'individual' as const,
      method: 'pix' as const,
      amount: 100,
      coveredGuestIds: [g.id],
      paidAt: `2026-11-29T10:1${idx}:00.000Z`,
    })),
    {
      id: 'pay-host-birthday_courtesy',
      payerGuestId: 'host',
      payerName: 'Aniversariante',
      scope: 'birthday_courtesy' as const,
      method: 'birthday_courtesy' as const,
      amount: 0,
      cardLabel: 'Cortesia Aniversário',
      coveredGuestIds: ['host'],
      paidAt: '2026-11-29T10:25:00.000Z',
    },
  ];
  const bdayParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      makeBaseRes('IFD-9105', guests8, true),
      items8,
      [],
      bdayPayments
    )
  )!;
  assert.ok(
    bdayParsed.tablePayments.some((p) => p.scope === 'birthday_courtesy'),
    'birthday_courtesy scope must survive RTDB round-trip'
  );

  const bi = computeBiAnalytics(
    [soloParsed, mixedParsed, partialParsed, openParsed, bdayParsed],
    []
  );

  // KPI 1: GMV Líquido Pago = 120 + 400 + 120 + 0 + 700 = 1340; Cortesias = R$ 95 (1 mesa)
  assert.equal(bi.kpis.gmvNetPaid, 1340);
  assert.equal(bi.kpis.totalBirthdayCourtesiesAmount, 95);
  assert.equal(bi.kpis.totalBirthdayCourtesiesCount, 1);

  // Payment Mix (Financeiro Real): strictly Pix (1+1+1+7 = 10) vs Card (1), excluding R$ 0 birthday_courtesy
  assert.equal(bi.paymentMix.totalPaymentsCount, 11);
  assert.equal(
    bi.paymentMix.byMethod.find((s) => s.key === 'pix')?.count,
    10
  );
  assert.equal(
    bi.paymentMix.byMethod.find((s) => s.key === 'credit_card')?.count,
    1
  );
  assert.equal(bi.paymentMix.birthdayCourtesies.count, 1);
  assert.equal(bi.paymentMix.birthdayCourtesies.amount, 95);

  // Table Closing Behavior (mutually exclusive, 1 per paid table = 4 paid tables)
  assert.equal(bi.paymentMix.totalClassifiedTablesCount, 4);
  assert.equal(
    bi.paymentMix.byTableClosing.find((s) => s.key === 'solo')?.count,
    1
  );
  assert.equal(
    bi.paymentMix.byTableClosing.find((s) => s.key === 'mixed_remaining')?.count,
    1
  );
  assert.equal(
    bi.paymentMix.byTableClosing.find((s) => s.key === 'divided')?.count,
    2
  );
  assert.equal(
    bi.paymentMix.byTableClosing.find((s) => s.key === 'full_single')?.count,
    0
  );
  const sumPercents = bi.paymentMix.byTableClosing.reduce(
    (s, x) => s + x.percent,
    0
  );
  assert.equal(sumPercents, 100);

  // Table row statuses
  const rowSolo = bi.rows.find((r) => r.tableCode === 'IFD-9101')!;
  const rowMixed = bi.rows.find((r) => r.tableCode === 'IFD-9102')!;
  const rowPartial = bi.rows.find((r) => r.tableCode === 'IFD-9103')!;
  const rowOpen = bi.rows.find((r) => r.tableCode === 'IFD-9104')!;
  const rowBday = bi.rows.find((r) => r.tableCode === 'IFD-9105')!;
  assert.equal(rowSolo.statusBadge, '🟢 Quitado 100%');
  assert.equal(rowMixed.statusBadge, '🟢 Quitado 100%');
  assert.equal(rowPartial.statusBadge, '🟡 Parcial (1/3 pagos)');
  assert.equal(rowOpen.statusBadge, '⚪ Em aberto');
  assert.equal(rowBday.statusBadge, '🟢 Quitado 100%');
  assert.equal(rowBday.grossConsumption, 795);
  assert.equal(rowBday.birthdayDiscountAmount, 95);
  assert.equal(rowBday.netPaidGmv, 700);

  // CSV columns check
  const csv = buildBiCsvContent(bi.rows);
  const header = csv.slice(1).split('\r\n')[0];
  assert.ok(header.includes('Tipo_Fechamento_Mesa'));
  assert.ok(header.includes('Consumo_Bruto'));
  assert.ok(header.includes('Desconto_Aniversario'));
  assert.ok(header.includes('GMV_Liquido_Pago'));
  assert.ok(header.includes('Status_Pagamento'));
});

test('29. Lean Executive BI: restaurant & status global filters, 4 KPIs (openPendingAmount, organicGuests), Mesa Solo label, partner tags & 1-row-per-table summary', () => {
  const restA = RESTAURANTS[0];
  const restB = RESTAURANTS[1];
  assert.notEqual(restA.name, restB.name);

  const makeTable = (
    code: string,
    rest: typeof restA,
    guests: { id: string; name: string; isHost: boolean; restrictions: [] }[],
    items: {
      menuItemId: number;
      name: string;
      category: 'Prato' | 'Bebida' | 'Sobremesa' | 'Entrada' | 'Destaque';
      price: number;
      quantity: number;
      viaUpsellIA: boolean;
      orderedByGuestId: string;
      orderedByName: string;
      sharedWithTable: boolean;
    }[],
    payments: {
      id: string;
      payerGuestId: string;
      payerName: string;
      scope: 'individual' | 'full' | 'remaining' | 'solo' | 'birthday_courtesy' | 'birthday_excess';
      method: 'pix' | 'credit_card' | 'birthday_courtesy';
      amount: number;
      coveredGuestIds: string[];
      paidAt: string;
    }[],
    reviews: {
      guestId: string;
      guestName: string;
      rating: number;
      tags: string[];
      isDetractor: boolean;
      paidAmount: number;
      couponCode: string;
      discountPercent: number;
      maxDiscountCap: number;
      estimatedIncrementalRevenue: number;
      message: string;
      createdAt: string;
    }[]
  ) =>
    parseCloudTablePayload(
      buildCloudTablePayload(
        {
          code,
          restaurantId: rest.id,
          restaurantName: rest.name,
          neighborhood: rest.neighborhood,
          cuisine: rest.cuisine,
          dateIso: '2026-11-29',
          dateLabel: '29/11',
          timeSlot: '20:00',
          mealPeriod: 'jantar',
          guests: guests.length,
          seatingArea: 'Principal',
          specialNote: '',
          bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
          restrictions: [],
          tableGuests: guests,
          createdAt: '2026-11-29T18:00:00.000Z',
        },
        items,
        reviews,
        payments
      )
    )!;

  // Table 1 (Rest A): Paid 2-person table with 2 reviews (5★ + 2★ detractor) & upsell drink
  const t1 = makeTable(
    'IFD-9201',
    restA,
    [
      { id: 'host', name: 'Você', isHost: true, restrictions: [] },
      { id: 'g2', name: 'Emanuel', isHost: false, restrictions: [] },
    ],
    [
      {
        menuItemId: 1,
        name: 'Prato Principal',
        category: 'Prato',
        price: 100,
        quantity: 1,
        viaUpsellIA: false,
        orderedByGuestId: 'host',
        orderedByName: 'Você',
        sharedWithTable: false,
      },
      {
        menuItemId: 2,
        name: 'Vinho Taça',
        category: 'Bebida',
        price: 50,
        quantity: 1,
        viaUpsellIA: true,
        orderedByGuestId: 'g2',
        orderedByName: 'Emanuel',
        sharedWithTable: false,
      },
    ],
    [
      {
        id: 'p1',
        payerGuestId: 'host',
        payerName: 'Você',
        scope: 'full',
        method: 'pix',
        amount: 150,
        coveredGuestIds: ['host', 'g2'],
        paidAt: '2026-11-29T19:00:00.000Z',
      },
    ],
    [
      {
        guestId: 'host',
        guestName: 'Você',
        rating: 5,
        tags: ['Comida deliciosa'],
        isDetractor: false,
        paidAmount: 150,
        couponCode: 'CUPA1',
        discountPercent: 12,
        maxDiscountCap: 25,
        estimatedIncrementalRevenue: 130,
        message: 'Ótimo!',
        createdAt: '2026-11-29T19:05:00.000Z',
      },
      {
        guestId: 'g2',
        guestName: 'Emanuel',
        rating: 2,
        tags: ['Muito barulho'],
        isDetractor: true,
        paidAmount: 0,
        couponCode: 'VOLTA1',
        discountPercent: 20,
        maxDiscountCap: 35,
        estimatedIncrementalRevenue: 110,
        message: 'Barulhento',
        createdAt: '2026-11-29T19:06:00.000Z',
      },
    ]
  );

  // Table 2 (Rest A): Open unpaid table with R$ 80 pending
  const t2 = makeTable(
    'IFD-9202',
    restA,
    [
      { id: 'host', name: 'Você', isHost: true, restrictions: [] },
      { id: 'g2', name: 'Carla', isHost: false, restrictions: [] },
      { id: 'g3', name: 'Lucas', isHost: false, restrictions: [] },
    ],
    [
      {
        menuItemId: 3,
        name: 'Massa',
        category: 'Prato',
        price: 80,
        quantity: 1,
        viaUpsellIA: false,
        orderedByGuestId: 'host',
        orderedByName: 'Você',
        sharedWithTable: false,
      },
    ],
    [],
    []
  );

  // Table 3 (Rest B): Paid Solo table (1 person, 5★)
  const t3 = makeTable(
    'IFD-9203',
    restB,
    [{ id: 'host', name: 'Você', isHost: true, restrictions: [] }],
    [
      {
        menuItemId: 4,
        name: 'Salmão',
        category: 'Prato',
        price: 90,
        quantity: 1,
        viaUpsellIA: false,
        orderedByGuestId: 'host',
        orderedByName: 'Você',
        sharedWithTable: false,
      },
    ],
    [
      {
        id: 'p3',
        payerGuestId: 'host',
        payerName: 'Você',
        scope: 'solo',
        method: 'credit_card',
        amount: 90,
        coveredGuestIds: ['host'],
        paidAt: '2026-11-29T19:15:00.000Z',
      },
    ],
    [
      {
        guestId: 'host',
        guestName: 'Você',
        rating: 5,
        tags: ['Ótimo atendimento'],
        isDetractor: false,
        paidAmount: 90,
        couponCode: 'CUPB1',
        discountPercent: 10,
        maxDiscountCap: 20,
        estimatedIncrementalRevenue: 80,
        message: 'Excelente',
        createdAt: '2026-11-29T19:20:00.000Z',
      },
    ]
  );

  const allTables = [t1, t2, t3];

  // 1) Dynamic restaurant selector options
  const options = extractBiRestaurantOptions(allTables, []);
  assert.equal(options.length, 2);
  assert.equal(options[0].name, restA.name);
  assert.equal(options[0].tablesCount, 2);
  assert.equal(options[1].name, restB.name);
  assert.equal(options[1].tablesCount, 1);

  // 2) Full network view ('all' + 'all')
  const netFiltered = filterBiDataset(allTables, [], {
    restaurantKey: 'all',
    statusFilter: 'all',
  });
  assert.deepEqual(netFiltered.statusCounts, { all: 3, paid: 2, detractors: 1 });
  const netBi = computeBiAnalytics(netFiltered.tables, netFiltered.history);
  assert.equal(netBi.kpis.gmvNetPaid, 240);
  assert.equal(netBi.kpis.openPendingAmount, 80);
  assert.equal(netBi.kpis.totalTablesCount, 3);
  assert.equal(netBi.kpis.totalParticipants, 6);
  assert.equal(netBi.kpis.totalOrganicGuestsPulled, 3);
  assert.equal(netBi.kpis.plgAvgParticipantsPerTable, 2);
  assert.equal(netBi.tableRows.length, 3, 'tableRows must be strictly 1 row per table (no duplicate IFD-9201)');
  assert.equal(BI_TABLE_CLOSING_LABELS.solo, 'Mesa Solo');
  assert.equal(
    netBi.tableRows.find((r) => r.tableCode === 'IFD-9203')?.closingTypeLabel,
    'Mesa Solo'
  );
  // Top restaurants keys must match getBiRestaurantKey so clicking a row selects the dropdown option
  assert.equal(netBi.topRestaurants[0].key, getBiRestaurantKey(restA.name));

  // 3) Single restaurant Partner View (Rest A + 'all')
  const restAFiltered = filterBiDataset(allTables, [], {
    restaurantKey: getBiRestaurantKey(restA.name),
    statusFilter: 'all',
  });
  assert.deepEqual(restAFiltered.statusCounts, { all: 2, paid: 1, detractors: 1 });
  const restABi = computeBiAnalytics(restAFiltered.tables, restAFiltered.history);
  assert.equal(restABi.kpis.gmvNetPaid, 150);
  assert.equal(restABi.kpis.openPendingAmount, 80);
  assert.equal(restABi.kpis.detractorsInterceptedCount, 1);
  assert.equal(restABi.tableRows.length, 2);
  // Partner tags strictly belong to Rest A (never Rest B's "Ótimo atendimento")
  assert.ok(restABi.experience.tagRanking.some((t) => t.tag === 'Muito barulho'));
  assert.ok(restABi.experience.tagRanking.some((t) => t.tag === 'Comida deliciosa'));
  assert.ok(!restABi.experience.tagRanking.some((t) => t.tag === 'Ótimo atendimento'));

  // 4) Status pill 'paid' on Rest A recalculates openPendingAmount -> 0 and excludes open t2
  const restAPaid = filterBiDataset(allTables, [], {
    restaurantKey: getBiRestaurantKey(restA.name),
    statusFilter: 'paid',
  });
  const restAPaidBi = computeBiAnalytics(restAPaid.tables, restAPaid.history);
  assert.equal(restAPaidBi.kpis.totalTablesCount, 1);
  assert.equal(restAPaidBi.kpis.openPendingAmount, 0);
  assert.equal(restAPaidBi.kpis.gmvNetPaid, 150);

  // 5) Status pill 'detractors' on Rest B yields 0 tables cleanly
  const restBDetractors = filterBiDataset(allTables, [], {
    restaurantKey: getBiRestaurantKey(restB.name),
    statusFilter: 'detractors',
  });
  assert.equal(restBDetractors.tables.length, 0);
  const restBDetBi = computeBiAnalytics(restBDetractors.tables, restBDetractors.history);
  assert.equal(restBDetBi.kpis.gmvNetPaid, 0);
  assert.equal(restBDetBi.tableRows.length, 0);
});

test('30. Premature table-closure fix, strict 8/8 birthday anti-fraud lock, shared-only lock after partial payment, birthday host deduplication, and BI 1/8 partial badge', () => {
  const bdayRest = RESTAURANTS.find((r) => r.birthdayFreeFor8) ?? RESTAURANTS[0];

  // 1) Deduplicate birthday host name ("Julia 🎂" must NOT create duplicate "Julia")
  const extracted = extractCompanionsFromQuery('aniversário da Julia para 8 pessoas');
  const dedupedCompanions = deduplicateCompanionsAgainstHost(
    [
      ...extracted,
      { name: 'julia', restrictions: [] },
      { name: 'Júlia', restrictions: [] },
      { name: 'Ana', restrictions: [] },
      { name: 'Bruno', restrictions: [] },
    ],
    'Julia'
  );
  assert.deepEqual(
    dedupedCompanions.map((c) => c.name),
    ['Ana', 'Bruno']
  );

  const bdayGuests = buildInitialTableGuests(
    8,
    [],
    [
      ...extracted,
      { name: 'Júlia', restrictions: [] },
      { name: 'Ana', restrictions: [] },
      { name: 'Bruno', restrictions: [] },
    ],
    { hostName: 'Julia', isBirthdayPerson: true }
  );
  assert.equal(bdayGuests.length, 8);
  assert.equal(bdayGuests[0].name, 'Julia');
  assert.equal(bdayGuests[0].isHost, true);
  assert.equal(bdayGuests[0].isBirthdayPerson, true);
  const juliaOccurrences = bdayGuests.filter(
    (g) => g.name.trim().toLowerCase() === 'julia' || g.name.trim().toLowerCase() === 'júlia'
  );
  assert.equal(juliaOccurrences.length, 1, 'Birthday host Julia must appear exactly once');
  assert.equal(bdayGuests[1].name, 'Ana');
  assert.equal(bdayGuests[2].name, 'Bruno');
  assert.equal(bdayGuests[3].name, '', 'Remaining slots stay blank');

  // 2) Individual payment by Ana while 6 others are at R$ 0,00 MUST NOT close table or unlock birthday courtesy
  const juliaId = bdayGuests[0].id;
  const anaId = bdayGuests[1].id;
  const brunoId = bdayGuests[2].id;

  const partialItems = [
    {
      menuItemId: 101,
      name: 'Risoto da Julia',
      category: 'Destaque' as const,
      price: 90,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: juliaId,
      orderedByName: 'Julia',
      sharedWithTable: false,
    },
    {
      menuItemId: 102,
      name: 'Massa da Ana',
      category: 'Prato' as const,
      price: 80,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: anaId,
      orderedByName: 'Ana',
      sharedWithTable: false,
    },
    {
      menuItemId: 103,
      name: 'Peixe do Bruno',
      category: 'Prato' as const,
      price: 70,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: brunoId,
      orderedByName: 'Bruno',
      sharedWithTable: false,
    },
  ];

  const anaPixPayment = {
    id: `pay-${anaId}-individual`,
    payerGuestId: anaId,
    payerName: 'Ana',
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 80,
    coveredGuestIds: [anaId],
    paidAt: '2026-11-29T20:10:00.000Z',
  };

  const splitPartial = calculateTableSplit(partialItems, bdayGuests);
  const bdaySummaryPartial = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: bdayGuests,
    split: splitPartial,
  });

  const statusAfterAna = computeTablePaymentStatus([anaPixPayment], bdayGuests, splitPartial);
  assert.equal(statusAfterAna.isTableFullyClosed, false, 'Individual payment must NEVER close table');
  assert.equal(statusAfterAna.isFullySettled, false);

  // Per-session lock state: Ana is locked; Bruno & Julia remain unlocked for individual orders, with shared locked
  const anaLock = computeGuestSessionLockState(statusAfterAna, anaId);
  assert.equal(anaLock.isMyPartPaid, true);
  assert.equal(anaLock.isMenuLockedForMe, true);
  assert.equal(anaLock.isTableFullyClosed, false);
  assert.equal(anaLock.hasPartialPayment, true);

  const brunoLock = computeGuestSessionLockState(statusAfterAna, brunoId);
  assert.equal(brunoLock.isMyPartPaid, false);
  assert.equal(brunoLock.isMenuLockedForMe, false, 'Unpaid guest Bruno keeps Act 2 menu unlocked');
  assert.equal(brunoLock.hasPartialPayment, true, 'Shared ordering must be locked after first partial payment');

  const slot4Lock = computeGuestSessionLockState(statusAfterAna, bdayGuests[3].id);
  assert.equal(slot4Lock.isMyPartPaid, false);
  assert.equal(slot4Lock.isMenuLockedForMe, false, 'Zero-consumption guest keeps Act 2 menu unlocked');
  assert.equal(slot4Lock.hasPartialPayment, true);

  // Birthday 8/8 anti-fraud check while 1 paid (Ana), 1 pending (Bruno), 5 not ordered (R$ 0,00)
  const transp1 = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: bdayGuests,
    split: splitPartial,
    paymentStatus: statusAfterAna,
    birthdaySummary: bdaySummaryPartial,
    activeGuestId: juliaId,
    isBirthdayReservation: true,
    birthdayHostName: 'Julia',
  });
  assert.equal(transp1.birthdayCheckout.allOtherGuestsPaid, false);
  assert.equal(transp1.birthdayCheckout.otherGuestsPending.length, 1);
  assert.equal(transp1.birthdayCheckout.otherGuestsNotOrdered.length, 5);
  assert.equal(transp1.notOrderedRows.length, 5);

  const juliaCoherence1 = computeAct3PaymentCoherence({
    tableGuests: bdayGuests,
    split: splitPartial,
    paymentStatus: statusAfterAna,
    transparency: transp1,
    birthdaySummary: bdaySummaryPartial,
    lockedGuestId: juliaId,
  });
  assert.equal(
    juliaCoherence1.uiMode,
    'birthday_host_waiting',
    'Julia must remain waiting when Bruno is pending and 5 friends are at R$ 0,00'
  );

  // Even after Bruno ALSO pays, 5 friends are still at R$ 0,00 -> courtesy STILL locked!
  const brunoPixPayment = {
    id: `pay-${brunoId}-individual`,
    payerGuestId: brunoId,
    payerName: 'Bruno',
    scope: 'individual' as const,
    method: 'pix' as const,
    amount: 70,
    coveredGuestIds: [brunoId],
    paidAt: '2026-11-29T20:15:00.000Z',
  };
  const statusAfterBruno = computeTablePaymentStatus(
    [anaPixPayment, brunoPixPayment],
    bdayGuests,
    splitPartial
  );
  const transpAfterBruno = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: bdayGuests,
    split: splitPartial,
    paymentStatus: statusAfterBruno,
    birthdaySummary: bdaySummaryPartial,
    activeGuestId: juliaId,
    isBirthdayReservation: true,
    birthdayHostName: 'Julia',
  });
  assert.equal(transpAfterBruno.birthdayCheckout.otherGuestsPending.length, 0);
  assert.equal(transpAfterBruno.birthdayCheckout.otherGuestsNotOrdered.length, 5);
  assert.equal(
    transpAfterBruno.birthdayCheckout.allOtherGuestsPaid,
    false,
    'Anti-fraud: 5 friends at R$ 0,00 MUST prevent birthday courtesy unlock'
  );
  const juliaCoherenceAfterBruno = computeAct3PaymentCoherence({
    tableGuests: bdayGuests,
    split: splitPartial,
    paymentStatus: statusAfterBruno,
    transparency: transpAfterBruno,
    birthdaySummary: bdaySummaryPartial,
    lockedGuestId: juliaId,
  });
  assert.equal(juliaCoherenceAfterBruno.uiMode, 'birthday_host_waiting');
  assert.equal(juliaCoherenceAfterBruno.isTableFullySettled, false);

  // 3) Faithful BI status: 8-person table with only Ana paid MUST show "🟡 Parcial (1/8 pagos)"
  const partialTableParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      {
        code: 'IFD-9301',
        restaurantId: bdayRest.id,
        restaurantName: bdayRest.name,
        neighborhood: bdayRest.neighborhood,
        cuisine: bdayRest.cuisine,
        dateIso: '2026-11-29',
        dateLabel: '29/11',
        timeSlot: '20:00',
        mealPeriod: 'jantar',
        guests: bdayGuests.length,
        seatingArea: 'Principal',
        specialNote: '',
        bookingBenefit: getBookingBenefitForRestaurant(bdayRest, 'jantar'),
        restrictions: [],
        tableGuests: bdayGuests,
        isBirthdayReservation: true,
        birthdayMaxCap: 120,
        birthdayHostName: 'Julia',
        createdAt: '2026-11-29T20:00:00.000Z',
      },
      partialItems,
      [],
      [anaPixPayment]
    )
  )!;
  const biPartial = computeBiAnalytics([partialTableParsed], []);
  assert.equal(biPartial.rows[0].statusCategory, 'partial');
  assert.equal(biPartial.rows[0].statusBadge, '🟡 Parcial (1/8 pagos)');
  assert.equal(biPartial.rows[0].birthdayDiscountAmount, 0, 'No premature birthday discount before all 7 friends pay');
  assert.equal(biPartial.kpis.totalBirthdayCourtesiesCount, 0);

  // 4) Once ALL 7 friends have consumption > 0 AND have paid, birthday courtesy unlocks!
  const remaining5Guests = bdayGuests.slice(3);
  const all8Items = [
    ...partialItems,
    ...remaining5Guests.map((g, i) => ({
      menuItemId: 200 + i,
      name: `Prato Amigo ${i + 3}`,
      category: 'Prato' as const,
      price: 60,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: g.id,
      orderedByName: g.name || `Convidado ${i + 4}`,
      sharedWithTable: false,
    })),
  ];
  const all7FriendPayments = [
    anaPixPayment,
    brunoPixPayment,
    ...remaining5Guests.map((g, i) => ({
      id: `pay-${g.id}-individual`,
      payerGuestId: g.id,
      payerName: g.name || `Convidado ${i + 4}`,
      scope: 'individual' as const,
      method: 'pix' as const,
      amount: 60,
      coveredGuestIds: [g.id],
      paidAt: `2026-11-29T20:2${i}:00.000Z`,
    })),
  ];

  const splitAll8 = calculateTableSplit(all8Items, bdayGuests);
  const bdaySummaryAll8 = calculateBirthdayBenefitSummary({
    isBirthdayReservation: true,
    restaurantBirthdayEligible: true,
    birthdayMaxCap: 120,
    tableGuests: bdayGuests,
    split: splitAll8,
  });
  const statusAll7 = computeTablePaymentStatus(all7FriendPayments, bdayGuests, splitAll8);

  const transpAll7 = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: bdayGuests,
    split: splitAll8,
    paymentStatus: statusAll7,
    birthdaySummary: bdaySummaryAll8,
    activeGuestId: juliaId,
    isBirthdayReservation: true,
    birthdayHostName: 'Julia',
  });
  assert.equal(transpAll7.birthdayCheckout.allOtherGuestsPaid, true);
  assert.equal(transpAll7.birthdayCheckout.otherGuestsNotOrdered.length, 0);
  assert.equal(transpAll7.birthdayCheckout.otherGuestsPending.length, 0);

  const juliaCoherenceUnlocked = computeAct3PaymentCoherence({
    tableGuests: bdayGuests,
    split: splitAll8,
    paymentStatus: statusAll7,
    transparency: transpAll7,
    birthdaySummary: bdaySummaryAll8,
    lockedGuestId: juliaId,
  });
  assert.equal(juliaCoherenceUnlocked.uiMode, 'birthday_host_courtesy');

  // After Julia claims courtesy, all 8 have payments -> isTableFullyClosed === true & BI shows Quitado 100%
  const all8Payments = [
    ...all7FriendPayments,
    {
      id: `pay-${juliaId}-birthday_courtesy`,
      payerGuestId: juliaId,
      payerName: 'Julia',
      scope: 'birthday_courtesy' as const,
      method: 'birthday_courtesy' as const,
      amount: 0,
      coveredGuestIds: [juliaId],
      paidAt: '2026-11-29T20:30:00.000Z',
    },
  ];
  const statusAll8 = computeTablePaymentStatus(all8Payments, bdayGuests, splitAll8);
  assert.equal(statusAll8.isTableFullyClosed, true);

  const fullTableParsed = parseCloudTablePayload(
    buildCloudTablePayload(
      {
        code: 'IFD-9302',
        restaurantId: bdayRest.id,
        restaurantName: bdayRest.name,
        neighborhood: bdayRest.neighborhood,
        cuisine: bdayRest.cuisine,
        dateIso: '2026-11-29',
        dateLabel: '29/11',
        timeSlot: '20:00',
        mealPeriod: 'jantar',
        guests: bdayGuests.length,
        seatingArea: 'Principal',
        specialNote: '',
        bookingBenefit: getBookingBenefitForRestaurant(bdayRest, 'jantar'),
        restrictions: [],
        tableGuests: bdayGuests,
        isBirthdayReservation: true,
        birthdayMaxCap: 120,
        birthdayHostName: 'Julia',
        createdAt: '2026-11-29T20:00:00.000Z',
      },
      all8Items,
      [],
      all8Payments
    )
  )!;
  const biFull = computeBiAnalytics([fullTableParsed], []);
  assert.equal(biFull.rows[0].statusCategory, 'settled');
  assert.equal(biFull.rows[0].statusBadge, '🟢 Quitado 100%');
  assert.equal(biFull.rows[0].birthdayDiscountAmount, 90);
});

test('31. Smart default partySize=1 (Mesa Solo), explicit couple/group/birthday inference, zero ghost guests in Firebase & 2+ benefit tag', () => {
  // 1. Neutral searches (no count, no friend names, no couple/group) -> extractedGuests null -> defaults strictly to 1
  for (const neutralQuery of [
    'almoço até 40 reais',
    'pizza em Pinheiros',
    'jantar rápido na Paulista',
  ]) {
    assert.equal(
      extractGuestCountFromQuery(neutralQuery),
      null,
      `Neutral query should not force 2+: "${neutralQuery}"`
    );
    const companions = extractCompanionsFromQuery(neutralQuery);
    assert.equal(companions.length, 0);
    assert.equal(resolveInitialReservationGuests(null, companions), 1);
  }

  // 2. Explicit solo query -> 1
  assert.equal(extractGuestCountFromQuery('jantar sozinho na Vila Madalena'), 1);
  assert.equal(resolveInitialReservationGuests(1, []), 1);

  // 3. Couple cues -> 2
  assert.equal(extractGuestCountFromQuery('jantar romântico nos Jardins'), 2);
  assert.equal(extractGuestCountFromQuery('date especial na Paulista'), 2);
  assert.equal(extractGuestCountFromQuery('jantar de casal em Pinheiros'), 2);

  // 4. Group cues -> 4
  assert.equal(extractGuestCountFromQuery('chopp com amigos na Vila Madalena'), 4);
  assert.equal(extractGuestCountFromQuery('happy hour da equipe na Faria Lima'), 4);

  // 5. Birthday cues without explicit number -> 8; with explicit number -> exact number
  assert.equal(extractGuestCountFromQuery('comemorar aniversário na Paulista'), 8);
  assert.equal(extractGuestCountFromQuery('aniversário para 6 pessoas na Paulista'), 6);
  assert.equal(extractGuestCountFromQuery('aniversário 8 pessoas no Itaim'), 8);
  assert.equal(extractGuestCountFromQuery('mesa para 4 na Barra Funda'), 4);

  // 6. Named companions -> 1 + companions.length
  const emanuel = extractCompanionsFromQuery('quero levar o Emanuel jantar');
  assert.equal(resolveInitialReservationGuests(null, emanuel), 2);
  const ana = extractCompanionsFromQuery('eu e a Ana almoçar em Pinheiros');
  assert.equal(resolveInitialReservationGuests(null, ana), 2);

  // 7. Manual choice of 1 guest produces ZERO ghost guests in local state & Firebase RTDB
  const soloGuests = buildInitialTableGuests(1, ['Sem glúten'], emanuel);
  assert.equal(soloGuests.length, 1);
  assert.equal(soloGuests[0].id, 'host');
  assert.equal(soloGuests[0].isHost, true);

  const rest = RESTAURANTS[0];
  const soloRes = {
    code: 'IFD-9401',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-30',
    dateLabel: '30/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 1,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: ['Sem glúten' as const],
    tableGuests: soloGuests,
    createdAt: '2026-11-30T20:00:00.000Z',
  };
  const soloMenu = getMenuByRestaurantId(rest.id);
  const soloItems = [
    {
      menuItemId: soloMenu[0].id,
      name: soloMenu[0].name,
      category: soloMenu[0].category,
      price: 85,
      quantity: 1,
      viaUpsellIA: false,
      orderedByGuestId: 'host',
      orderedByName: 'Você',
      sharedWithTable: false,
    },
  ];
  const soloPayments = [
    {
      id: 'pay-solo-1',
      payerGuestId: 'host',
      payerName: 'Você',
      scope: 'solo' as const,
      method: 'pix' as const,
      amount: 85,
      paidAt: '2026-11-30T21:00:00.000Z',
      coveredGuestIds: ['host'],
    },
  ];

  const payload = buildCloudTablePayload(soloRes, soloItems, [], soloPayments);
  assert.deepEqual(Object.keys(payload.guestsMap), ['host']);

  const parsedSolo = parseCloudTablePayload(payload)!;
  assert.equal(parsedSolo.guests.length, 1);
  assert.equal(parsedSolo.reservation.guests, 1);

  // Act 3 checkout coherence enters solo_direct automatically
  const split = calculateTableSplit(soloItems, parsedSolo.guests);
  const payStatus = computeTablePaymentStatus([], parsedSolo.guests, split);
  const transparency = computeTableTransparencyAndBirthdayCheckout({
    tableGuests: parsedSolo.guests,
    split,
    paymentStatus: payStatus,
    birthdaySummary: calculateBirthdayBenefitSummary({
      isBirthdayReservation: false,
      restaurantBirthdayEligible: false,
      tableGuests: parsedSolo.guests,
      split,
    }),
    activeGuestId: 'host',
  });
  const coh = computeAct3PaymentCoherence({
    lockedGuestId: 'host',
    tableGuests: parsedSolo.guests,
    split,
    paymentStatus: payStatus,
    transparency,
    birthdaySummary: calculateBirthdayBenefitSummary({
      isBirthdayReservation: false,
      restaurantBirthdayEligible: false,
      tableGuests: parsedSolo.guests,
      split,
    }),
  });
  assert.equal(coh.uiMode, 'solo_direct');

  // BI classifies strictly as Mesa Solo with 0 organic guests pulled
  const biSolo = computeBiAnalytics([parsedSolo], []);
  assert.equal(biSolo.kpis.totalOrganicGuestsPulled, 0);
  assert.equal(biSolo.kpis.plgAvgParticipantsPerTable, 1);
  assert.equal(biSolo.kpis.gmvNetPaid, 85);
  assert.equal(biSolo.tableRows[0].closingTypeLabel, 'Mesa Solo');

  // 8. Benefit 2+ detection flags 2-dish benefits cleanly without false-positives on arrival starters
  assert.equal(
    benefitRequiresTwoOrMore(
      'Sua reserva garante 1 sobremesa do chef na compra de 2 pratos principais — Válido no jantar.'
    ),
    true
  );
  assert.equal(
    benefitRequiresTwoOrMore(
      'Sua reserva garante 1 corniccione artesanal do forno a lenha na chegada — Válido no jantar.'
    ),
    false
  );
});

test('32. Native WhatsApp & Web Share invite message builders (normal, birthday & wa.me encoding)', () => {
  const sampleUrl = 'https://ifoodcomerfora.vercel.app/?code=IFD-5511&mesa=abc';

  // 1. Standard group invite message
  const normalMsg = buildTableInviteMessage({
    restaurantName: 'Mirante Mediterrâneo',
    neighborhood: 'Paulista',
    time: '20:00',
    benefit: 'Sobremesa do chef',
    url: sampleUrl,
    isBirthday: false,
    hostName: 'Você',
  });
  assert.ok(normalMsg.includes('🍽️ Bora comer no *Mirante Mediterrâneo* (Paulista) às 20:00?'));
  assert.ok(normalMsg.includes('🎁 Benefício da nossa mesa: Sobremesa do chef'));
  assert.ok(normalMsg.includes('👇 Entra na mesa pelo link pra ver o cardápio e fazer seu pedido no celular:'));
  assert.ok(normalMsg.endsWith(sampleUrl));

  // Without URL for Web Share API (avoids duplicate URL in native share sheets)
  const normalWithoutUrl = buildTableInviteMessageWithoutUrl({
    restaurantName: 'Mirante Mediterrâneo',
    neighborhood: 'Paulista',
    time: '20:00',
    benefit: 'Sobremesa do chef',
    isBirthday: false,
  });
  assert.equal(normalWithoutUrl.includes(sampleUrl), false);
  assert.equal(`${normalWithoutUrl}\n${sampleUrl}`, normalMsg);

  // 2. Birthday invite message with named host
  const bdayMsg = buildTableInviteMessage({
    restaurantName: 'Paulista Pizza Bar',
    neighborhood: 'Paulista',
    time: '20:30',
    benefit: 'Entrada cortesia',
    url: sampleUrl,
    isBirthday: true,
    hostName: 'Julia',
  });
  assert.ok(
    bdayMsg.includes(
      '🎂 Vem comemorar o aniversário de *Julia* no *Paulista Pizza Bar* (Paulista) às 20:30!'
    )
  );
  assert.ok(
    bdayMsg.includes(
      '🎉 Se fecharmos 8 pessoas na mesa, a conta do aniversariante sai por conta da casa.'
    )
  );
  assert.ok(
    bdayMsg.includes(
      '👇 Entra na mesa pelo link pra garantir seu lugar e pedir do seu celular:'
    )
  );
  assert.ok(bdayMsg.endsWith(sampleUrl));

  // 3. WhatsApp wa.me URL encoding round-trip
  const waUrl = buildWhatsAppShareUrl(bdayMsg);
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  const decodedText = decodeURIComponent(waUrl.slice('https://wa.me/?text='.length));
  assert.equal(decodedText, bdayMsg);

  // 4. resolveInviteHostName ignores generic "Você" and prefers birthdayHostName
  const rest = RESTAURANTS[0];
  const resWithHost = {
    code: 'IFD-5511',
    restaurantId: rest.id,
    restaurantName: rest.name,
    neighborhood: rest.neighborhood,
    cuisine: rest.cuisine,
    dateIso: '2026-11-30',
    dateLabel: '30/11',
    timeSlot: '20:00',
    mealPeriod: 'jantar' as const,
    guests: 8,
    seatingArea: 'Principal' as const,
    specialNote: '',
    bookingBenefit: getBookingBenefitForRestaurant(rest, 'jantar'),
    restrictions: [],
    tableGuests: buildInitialTableGuests(8, [], [], { hostName: 'Julia', isBirthdayPerson: true }),
    isBirthdayReservation: true,
    birthdayHostName: 'Julia',
    createdAt: '2026-11-30T20:00:00.000Z',
  };
  assert.equal(resolveInviteHostName(resWithHost), 'Julia');
  assert.equal(
    resolveInviteHostName({
      ...resWithHost,
      birthdayHostName: undefined,
      tableGuests: buildInitialTableGuests(2, []),
    }),
    ''
  );
});



