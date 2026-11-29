import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  getMenuByRestaurantId,
  getRestaurantById,
  RESTAURANTS,
} from './src/data/mockData.ts';
import type { DietaryRestriction, OrderItem } from './src/types/journey.ts';
import {
  fallbackCrmCampaign,
  fallbackSommelier,
  fallbackVibeSearch,
  preFilterRestaurantsWithGeo,
  validateAndHydrateVibeSearch,
  validateCrmCampaign,
  validateSommelierRecommendation,
} from './src/utils/aiFallback.ts';
import { extractGuestCountFromQuery } from './src/data/spGeo.ts';
import {
  mergeExtractedCompanions,
  resolveEffectiveGuestCount,
  sanitizeExtractedCompanions,
} from './src/utils/companionExtractor.ts';
import {
  calculateCouponRule,
  calculateOrderMetrics,
  detectBirthdayIntent,
} from './src/utils/metrics.ts';
import { MEAL_PERIOD_LABELS } from './src/utils/mealIntent.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-2.5-flash';
const AI_TIMEOUT_MS = 14000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Gemini request timeout')), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
      model: MODEL_NAME,
      restaurantsCount: RESTAURANTS.length,
    });
  });

  // Act 1: 2-Stage Geo Search (Haversine radius filter -> 15 best candidates -> Gemini picks & justifies Top 3)
  app.post('/api/vibe-search', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const restrictions: DietaryRestriction[] = Array.isArray(req.body?.restrictions)
      ? req.body.restrictions
      : [];

    if (!query) {
      res.status(400).json({ error: 'Conta o que você procura pra gente achar bons lugares.' });
      return;
    }

    // Stage 1: Strict Haversine geo pre-filter narrows 160 restaurants to the 15 closest & best candidates
    // Priority 1: Explicit neighborhood in query ALWAYS wins over active location
    const explicitGuestsFromQuery = extractGuestCountFromQuery(query);
    const preFilterOut = preFilterRestaurantsWithGeo(query, restrictions, RESTAURANTS, 15);

    let candidates15 = preFilterOut.candidates;
    let detectedLocation = preFilterOut.detectedLocation;
    const {
      extractedGuests: fallbackExtractedGuests,
      extractedCompanions: fallbackCompanions,
      budgetIntent,
      detectedMealIntent,
    } = preFilterOut;

    // Priority 2: If query did NOT mention a neighborhood, use LGPD-safe clientGeoContext (no raw GPS lat/lng!)
    const rawGeoCtx = req.body?.clientGeoContext;
    if (
      !detectedLocation &&
      rawGeoCtx &&
      typeof rawGeoCtx === 'object' &&
      (rawGeoCtx.source === 'gps' || rawGeoCtx.source === 'manual') &&
      typeof rawGeoCtx.neighborhoodName === 'string' &&
      rawGeoCtx.neighborhoodName.trim() &&
      Array.isArray(rawGeoCtx.candidates)
    ) {
      const hydratedClientCandidates = [];
      for (const entry of rawGeoCtx.candidates.slice(0, 15)) {
        if (!entry || typeof entry !== 'object') continue;
        const id = typeof entry.id === 'string' ? entry.id.trim().toUpperCase() : '';
        const rest = getRestaurantById(id);
        if (!rest) continue;
        const dist = Number(entry.distanceKm);
        hydratedClientCandidates.push({
          ...rest,
          ...(Number.isFinite(dist) && dist >= 0 ? { distanceKm: Number(dist.toFixed(2)) } : {}),
        });
      }

      if (hydratedClientCandidates.length >= 3) {
        const safeName = rawGeoCtx.neighborhoodName.trim().slice(0, 60);
        const safeFrom =
          typeof rawGeoCtx.fromLabel === 'string' && rawGeoCtx.fromLabel.trim()
            ? rawGeoCtx.fromLabel.trim().slice(0, 70)
            : `de ${safeName}`;
        const safeIn =
          typeof rawGeoCtx.inLabel === 'string' && rawGeoCtx.inLabel.trim()
            ? rawGeoCtx.inLabel.trim().slice(0, 70)
            : `Em ${safeName}`;
        const safeZona =
          typeof rawGeoCtx.zona === 'string' && rawGeoCtx.zona.trim()
            ? rawGeoCtx.zona.trim()
            : hydratedClientCandidates[0].zona;

        candidates15 = hydratedClientCandidates;
        detectedLocation = {
          kind: 'place',
          key: `active-${rawGeoCtx.source}`,
          name: safeName,
          fromLabel: safeFrom,
          inLabel: safeIn,
          headerLabel:
            rawGeoCtx.source === 'gps'
              ? `3 lugares pertinho de você (${safeName})`
              : `3 lugares pertinho ${safeFrom}`,
          // LGPD: never store or forward user GPS coordinates on server; use 0 placeholder only for type safety
          lat: 0,
          lng: 0,
          zona: safeZona,
          source: rawGeoCtx.source,
        };
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.json({
        results: fallbackVibeSearch(query, restrictions, candidates15, detectedLocation),
        detectedLocation,
        extractedGuests: fallbackExtractedGuests,
        extractedCompanions: fallbackCompanions,
        detectedMealIntent,
        source: 'fallback',
        candidatesEvaluated: candidates15.length,
        totalCatalog: RESTAURANTS.length,
      });
      return;
    }

    try {
      const birthdayIntent = detectBirthdayIntent(query);
      const catalogSummary = candidates15.map((r) => ({
        id: r.id,
        nome: r.name,
        bairro: r.neighborhood,
        zona: r.zona,
        ...(typeof r.distanceKm === 'number' ? { distanceKm: r.distanceKm } : {}),
        conceito: r.concept,
        cozinha: r.cuisine,
        clima: r.vibe,
        mediaPrecoPorPessoa: r.avgTicket,
        ...(r.birthdayFreeFor8
          ? {
              aniversarianteGratis8Pessoas: true,
              tetoAniversario: r.birthdayMaxCap ?? 120,
            }
          : {}),
        tags: r.tags,
      }));

      const geoContextLine = detectedLocation
        ? detectedLocation.source === 'gps'
          ? `Localização aproximada do cliente (via GPS no aparelho): pertinho de "${detectedLocation.name}" (${detectedLocation.zona}). Todos os candidatos já passaram por filtro geográfico de proximidade com distância aproximada em km (campo distanceKm).`
          : detectedLocation.source === 'manual'
            ? `Bairro ativo selecionado pelo cliente: "${detectedLocation.name}" (${detectedLocation.zona}). Todos os candidatos já passaram por filtro geográfico de proximidade com distância aproximada em km (campo distanceKm).`
            : `Bairro/região buscado pelo cliente: "${detectedLocation.name}" (${detectedLocation.zona}). Todos os candidatos já passaram por filtro geográfico de proximidade com distância real em km (campo distanceKm).`
        : 'Bairro/região buscado pelo cliente: Não especificado.';

      const mealContextLine =
        detectedMealIntent.period !== 'indefinido'
          ? `Turno/horário desejado pelo cliente: "${MEAL_PERIOD_LABELS[detectedMealIntent.period]}"${detectedMealIntent.preferredTime ? ` (por volta de ${detectedMealIntent.preferredTime})` : ''}. REGRA CRÍTICA DE COERÊNCIA: Fale EXCLUSIVAMENTE sobre esse turno (${MEAL_PERIOD_LABELS[detectedMealIntent.period]}). Se o turno for Almoço, NUNCA mencione "jantar", "à noite" ou "luz baixa à noite" no motivoMatch!`
          : 'Turno/horário desejado pelo cliente: Não especificado explicitamente.';

      const budgetContextLine = budgetIntent
        ? budgetIntent.mode === 'group_total' && budgetIntent.guestCountUsed
          ? `Orçamento detectado: até R$ ${budgetIntent.rawAmount} NO TOTAL para ${budgetIntent.guestCountUsed} pessoas (~R$ ${budgetIntent.perPersonMax}/pessoa). Compare SEMPRE com mediaPrecoPorPessoa.`
          : `Orçamento detectado: até R$ ${budgetIntent.perPersonMax} POR PESSOA. Compare SEMPRE com mediaPrecoPorPessoa.`
        : 'Orçamento detectado: Não especificado (o campo mediaPrecoPorPessoa representa o gasto médio individual por pessoa).';

      const birthdayContextLine = birthdayIntent
        ? 'INTENÇÃO DE ANIVERSÁRIO/COMEMORAÇÃO DETECTADA: Priorize no Top 3 os restaurantes com "aniversarianteGratis8Pessoas": true e destaque no motivoMatch que a casa oferece a conta do aniversariante por conta da casa (até R$ 120) com 8+ pessoas na mesa!'
        : '';

      const prompt = `Você ajuda clientes do iFood Comer Fora a escolher onde comer (retorne APENAS JSON estruturado).
Pedido do cliente: "${query}"
${geoContextLine}
${mealContextLine}
${budgetContextLine}
${birthdayContextLine}
Restrições alimentares: ${restrictions.length ? restrictions.join(', ') : 'Nenhuma'}

Lista pré-selecionada dos ${candidates15.length} melhores candidatos (USE EXCLUSIVAMENTE IDs desta lista):
${JSON.stringify(catalogSummary)}

Regras estritas para "results":
1. Escolha EXATAMENTE 3 restaurantes distintos ranqueados do mais aderente ao menos aderente (de preferência de conceitos culinários diferentes quando fizer sentido, para dar boas opções).
2. Nunca invente IDs ou restaurantes fora da lista de candidatos.
3. Considere proximidade (distanceKm), bairro, turno da refeição, clima, orçamento por pessoa (mediaPrecoPorPessoa), benefício de aniversário (aniversarianteGratis8Pessoas) e restrições alimentares.
4. "motivoMatch": 1 frase curta, simpática e natural em português do dia a dia (sem jargões técnicos), 100% coerente com o turno desejado. Quando houver distanceKm, mencione a proximidade naturalmente (ex: "Fica em Pinheiros, a só 650 m de você..." ou "Fica no Itaim Bibi, a só 1,4 km da Vila Olímpia...").
5. "destaqueVibe": rótulo curto (2 a 4 palavras, sem emojis).

Regras estritas para "extractedCompanions":
6. Leia o pedido do cliente com atenção e extraia APENAS nomes próprios reais de acompanhantes citados após qualquer verbo de convite, companhia ou celebração. Exemplos:
   - "quero levar o emanuel para jantar" -> [{"name":"Emanuel","restrictions":[]}]
   - "aniversário da maria no itaim" -> [{"name":"Maria","restrictions":[]}]
   - "almoço com o pedro (vegano) e a julia" -> [{"name":"Pedro","restrictions":["Vegano"]},{"name":"Julia","restrictions":[]}]
   - "surpreender o emanuel e a thainá" -> [{"name":"Emanuel","restrictions":[]},{"name":"Thainá","restrictions":[]}]
7. Capitalize corretamente a primeira letra de cada nome ("emanuel" -> "Emanuel").
8. Para "restrictions" de cada acompanhante, use APENAS valores exatos desta lista quando citados para aquela pessoa: ["Sem glúten", "Sem lactose", "Vegano", "Vegetariano"]. Caso contrário, [].
9. NUNCA confunda nomes de bairros, ruas, restaurantes ou tipos de comida com pessoas (ex: "Vila Olímpia", "Bela Vista", "Pinheiros", "Italiana" NÃO são acompanhantes).
10. Se o cliente mencionar apenas termos genéricos sem nome próprio (ex: "com minha esposa", "com amigos", "com a família", "para 4 pessoas"), retorne "extractedCompanions": [].`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                results: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      restaurantId: { type: Type.STRING },
                      matchScore: { type: Type.INTEGER },
                      motivoMatch: { type: Type.STRING },
                      destaqueVibe: { type: Type.STRING },
                    },
                    required: ['restaurantId', 'matchScore', 'motivoMatch', 'destaqueVibe'],
                  },
                },
                extractedCompanions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      restrictions: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['name', 'restrictions'],
                  },
                },
              },
              required: ['results', 'extractedCompanions'],
            },
          },
        }),
        AI_TIMEOUT_MS
      );

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        results?: unknown;
        extractedCompanions?: unknown;
      };
      const { results, hadInvalidIds } = validateAndHydrateVibeSearch(
        parsed.results,
        query,
        restrictions,
        candidates15,
        detectedLocation
      );

      // Merge Gemini's structured companions with local deterministic extractor so Gemini returning [] NEVER wipes real names
      const geminiCompanions = Array.isArray(parsed.extractedCompanions)
        ? sanitizeExtractedCompanions(parsed.extractedCompanions)
        : [];
      const finalCompanions = mergeExtractedCompanions(
        geminiCompanions,
        fallbackCompanions
      );
      const finalExtractedGuests = resolveEffectiveGuestCount(
        explicitGuestsFromQuery,
        finalCompanions
      );

      res.json({
        results,
        detectedLocation,
        extractedGuests: finalExtractedGuests,
        extractedCompanions: finalCompanions,
        detectedMealIntent,
        source: hadInvalidIds ? 'fallback' : 'gemini',
        candidatesEvaluated: candidates15.length,
        totalCatalog: RESTAURANTS.length,
      });
    } catch (error) {
      console.error('[vibe-search fallback]', error instanceof Error ? error.message : error);
      res.json({
        results: fallbackVibeSearch(query, restrictions, candidates15, detectedLocation),
        detectedLocation,
        extractedGuests: fallbackExtractedGuests,
        extractedCompanions: fallbackCompanions,
        detectedMealIntent,
        source: 'fallback',
        candidatesEvaluated: candidates15.length,
        totalCatalog: RESTAURANTS.length,
      });
    }
  });

  // Act 2: Digital Sommelier / "Combina com seu pedido" across ALL drinks & desserts of the restaurant
  app.post('/api/sommelier', async (req, res) => {
    const restaurantId = typeof req.body?.restaurantId === 'string' ? req.body.restaurantId : '';
    const mainDishIds: number[] = Array.isArray(req.body?.mainDishIds)
      ? req.body.mainDishIds.map(Number).filter(Number.isFinite)
      : [];
    const restrictions: DietaryRestriction[] = Array.isArray(req.body?.restrictions)
      ? req.body.restrictions
      : [];

    const guestCount = Math.max(1, Math.min(12, Number(req.body?.guestCount) || 1));
    const activeGuestName =
      typeof req.body?.activeGuest?.name === 'string' && req.body.activeGuest.name.trim()
        ? req.body.activeGuest.name.trim()
        : 'Você';
    const isHost = req.body?.activeGuest?.isHost !== false;
    const tableDishNames: string[] = Array.isArray(req.body?.tableDishNames)
      ? req.body.tableDishNames.filter((n: unknown): n is string => typeof n === 'string')
      : [];

    const guestContext = {
      activeGuestName,
      isHost,
      guestCount,
      tableDishNames,
    };

    const restaurant = getRestaurantById(restaurantId);
    if (!restaurant) {
      res.status(400).json({ error: 'Restaurante não encontrado.' });
      return;
    }

    const restaurantItems = getMenuByRestaurantId(restaurantId);
    const mainDishes = restaurantItems.filter((item) => mainDishIds.includes(item.id));
    const drinksAndDesserts = restaurantItems.filter(
      (item) => item.category === 'Bebida' || item.category === 'Sobremesa'
    );

    if (mainDishes.length === 0) {
      res.status(400).json({ error: 'Escolha ao menos um prato antes de pedir sugestões.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.json({
        recommendation: fallbackSommelier(
          mainDishes,
          restaurant,
          restaurantItems,
          restrictions,
          guestContext
        ),
        source: 'fallback',
      });
      return;
    }

    try {
      const groupInstruction =
        guestCount > 1
          ? `Mesa colaborativa com ${guestCount} pessoas! Quem está pedindo agora é "${activeGuestName}" (${isHost ? 'anfitrião da reserva' : 'amigo convidado na mesa'}).${
              tableDishNames.length > 0
                ? ` Outros pratos na mesa: ${tableDishNames.slice(0, 5).join(', ')}.`
                : ''
            }
- Fale diretamente com ${isHost ? 'quem está pedindo' : activeGuestName} (ex: "${isHost ? 'Com o prato que você escolheu...' : `Pra ${activeGuestName}, que pediu...`}").
- Como há ${guestCount} pessoas na mesa, na sobremesa (ou bebida) você pode destacar naturalmente se ela também é ótima pra dividir com a mesa!`
          : 'Mesa individual (1 pessoa).';

      const prompt = `Você dá a "Dica da Casa" de bebidas e sobremesas no restaurante "${restaurant.name}" (${restaurant.cuisine}, conceito ${restaurant.concept}).
${groupInstruction}
Prato(s) escolhidos por ${activeGuestName}: ${JSON.stringify(
        mainDishes.map((d) => ({ id: d.id, nome: d.name, descricao: d.description, tags: d.tags }))
      )}
Restrições alimentares de ${activeGuestName} (RESPEITE RIGOROSAMENTE): ${
        restrictions.length ? restrictions.join(', ') : 'Nenhuma'
      }

TODAS as bebidas e sobremesas disponíveis EXCLUSIVAMENTE neste restaurante:
${JSON.stringify(
  drinksAndDesserts.map((i) => ({
    id: i.id,
    categoria: i.category,
    nome: i.name,
    descricao: i.description,
    preco: i.price,
    tags: i.tags,
  }))
)}

Regras estritas:
1. Sugira 1 Bebida (objeto "drink") e 1 Sobremesa (objeto "dessert") usando APENAS IDs inteiros reais da lista acima.
2. Considere TODAS as bebidas da casa (sucos naturais, sodas artesanais, refrigerantes, cervejas/chopps, drinques ou vinhos) — escolha o que REALMENTE combina melhor com o prato e o estilo do restaurante, não apenas vinho!
3. Se nenhuma bebida ou nenhuma sobremesa da lista atender às restrições alimentares de ${activeGuestName}, retorne null naquele campo.
4. Use tom simpático, caloroso e natural em português do Brasil (sem jargões técnicos):
   - "pitchHarmonizacao": 1 frase apetitosa conectando o prato pedido (e ${isHost ? 'a mesa' : activeGuestName}) ao item sugerido.
   - "respostaPorQueCombina": explicação simples e gostosa (1-2 frases) sobre por que os sabores combinam.
   - "notaAlergenicos": confirmação clara baseada apenas nas tags reais do item.`;

      const suggestionSchema = {
        type: Type.OBJECT,
        nullable: true,
        properties: {
          itemId: { type: Type.INTEGER },
          pitchHarmonizacao: { type: Type.STRING },
          respostaPorQueCombina: { type: Type.STRING },
          notaAlergenicos: { type: Type.STRING },
        },
        required: ['itemId', 'pitchHarmonizacao', 'respostaPorQueCombina', 'notaAlergenicos'],
      };

      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                drink: suggestionSchema,
                dessert: suggestionSchema,
              },
              required: ['drink', 'dessert'],
            },
          },
        }),
        AI_TIMEOUT_MS
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const { recommendation, hadInvalidIds } = validateSommelierRecommendation(
        parsed,
        mainDishes,
        restaurant,
        restaurantItems,
        restrictions,
        guestContext
      );

      res.json({
        recommendation,
        source: hadInvalidIds ? 'fallback' : 'gemini',
      });
    } catch (error) {
      console.error('[sommelier fallback]', error instanceof Error ? error.message : error);
      res.json({
        recommendation: fallbackSommelier(
          mainDishes,
          restaurant,
          restaurantItems,
          restrictions,
          guestContext
        ),
        source: 'fallback',
      });
    }
  });

  // Act 3: Post-Visit Coupon with Deterministic Discount % & Max Cap
  app.post('/api/crm-campaign', async (req, res) => {
    const restaurantId = typeof req.body?.restaurantId === 'string' ? req.body.restaurantId : '';
    const orderItems: OrderItem[] = Array.isArray(req.body?.orderItems) ? req.body.orderItems : [];
    const restrictions: DietaryRestriction[] = Array.isArray(req.body?.restrictions)
      ? req.body.restrictions
      : [];
    const rating = Math.max(1, Math.min(5, Number(req.body?.rating) || 5));
    const feedbackTags: string[] = Array.isArray(req.body?.feedbackTags)
      ? req.body.feedbackTags
      : [];
    const effectiveSpentRaw = Number(req.body?.effectiveSpent);
    const evaluatorName =
      typeof req.body?.evaluatorName === 'string' && req.body.evaluatorName.trim()
        ? req.body.evaluatorName.trim()
        : undefined;
    const isHost = req.body?.isHost !== false;

    const restaurant = getRestaurantById(restaurantId);
    if (!restaurant) {
      res.status(400).json({ error: 'Restaurante não encontrado.' });
      return;
    }

    // Deterministic business rule computed BEFORE calling Gemini so AI never invents out-of-margin discounts
    const metrics = calculateOrderMetrics(orderItems);
    const resolvedSpent =
      Number.isFinite(effectiveSpentRaw) && effectiveSpentRaw > 0
        ? effectiveSpentRaw
        : metrics.finalTicket;
    const couponRule = calculateCouponRule(resolvedSpent, rating);
    const crmOptions = {
      spentOverride: resolvedSpent,
      evaluatorName,
      isHost,
    };

    const ai = getGeminiClient();
    if (!ai) {
      res.json({
        campaign: fallbackCrmCampaign(
          restaurant,
          orderItems,
          restrictions,
          rating,
          feedbackTags,
          crmOptions
        ),
        source: 'fallback',
      });
      return;
    }

    try {
      const personNote =
        evaluatorName && !isHost
          ? `Quem está avaliando agora é ${evaluatorName} (amigo convidado da mesa). Chame pelo nome com carinho.`
          : 'Quem está avaliando é o titular da reserva.';

      const toneGuide =
        couponRule.tipo === 'fidelizacao'
          ? `O cliente deu nota ${rating}/5 (adorou!). Escreva uma mensagem calorosa, leve e natural citando o prato real que ele comeu, nesse espírito: "Que bom ter você com a gente! Já estamos esperando sua volta — aproveita ${couponRule.discountPercent}% OFF na próxima visita (teto R$ ${couponRule.maxCap}) pra repetir ou provar outra delícia da casa." Defina janelaEnvio como ex: "Em 7 dias, quinta às 17h".`
          : `O cliente deu nota ${rating}/5 (não ficou satisfeito). Escreva uma mensagem acolhedora, humana e sem burocracia, adaptando levemente à tag reclamada (${feedbackTags.join(', ') || 'experiência abaixo do esperado'}), mantendo exatamente esse espírito: "Poxa, que pena que não foi dessa vez... Mas nossas portas seguem sempre abertas pra você! Volta pra gente caprichar e mudar essa impressão com um cupom especial de ${couponRule.discountPercent}% OFF (até R$ ${couponRule.maxCap})." Defina janelaEnvio OBRIGATORIAMENTE como "Imediato".`;

      const prompt = `Você escreve a mensagem do cupom pós-visita do restaurante "${restaurant.name}" (${restaurant.cuisine}, ${restaurant.neighborhood}).
${personNote}
Itens reais consumidos na mesa: ${JSON.stringify(orderItems.map((i) => i.name))}
Restrições alimentares salvas: ${restrictions.length ? restrictions.join(', ') : 'Nenhuma'}
Nota do cliente: ${rating}/5
Tags marcadas: ${feedbackTags.length ? feedbackTags.join(', ') : 'Nenhuma'}

REGRA FINANCEIRA FIXA (NÃO ALTERE ESSES NÚMEROS):
- Valor considerado na conta: R$ ${resolvedSpent.toFixed(2)}
- Desconto exato: ${couponRule.discountPercent}% OFF
- Teto máximo: R$ ${couponRule.maxCap}
- Validade: 15 dias

Tom da mensagem:
${toneGuide}

Regras:
- Nunca invente pratos fora da lista consumida.
- Nunca altere ${couponRule.discountPercent}% ou R$ ${couponRule.maxCap}.
- Linguagem 100% humana, afetuosa e natural em português do Brasil (zero jargão corporativo ou técnico).
- "codigoCupom": código curto em maiúsculas e números (ex: BELLINI12).`;

      const response = await withTimeout(
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                titulo: { type: Type.STRING },
                mensagem: { type: Type.STRING },
                codigoCupom: { type: Type.STRING },
                janelaEnvio: { type: Type.STRING },
                canal: { type: Type.STRING },
              },
              required: ['titulo', 'mensagem', 'codigoCupom', 'janelaEnvio', 'canal'],
            },
          },
        }),
        AI_TIMEOUT_MS
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const campaign = validateCrmCampaign(
        parsed,
        restaurant,
        orderItems,
        restrictions,
        rating,
        feedbackTags,
        crmOptions
      );

      res.json({
        campaign,
        source: 'gemini',
      });
    } catch (error) {
      console.error('[crm-campaign fallback]', error instanceof Error ? error.message : error);
      res.json({
        campaign: fallbackCrmCampaign(
          restaurant,
          orderItems,
          restrictions,
          rating,
          feedbackTags,
          crmOptions
        ),
        source: 'fallback',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`iFood Comer Fora server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
