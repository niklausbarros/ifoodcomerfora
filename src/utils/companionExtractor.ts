import { normalizeGeoText, SP_GEO_LOCATIONS } from '../data/spGeo.ts';
import type { DietaryRestriction, ExtractedCompanion } from '../types/journey.ts';

export const MAX_COMPANIONS_EXTRACT = 9;

export interface BudgetIntent {
  rawAmount: number;
  perPersonMax: number;
  mode: 'per_person' | 'group_total';
  guestCountUsed: number | null;
}

const VALID_RESTRICTIONS: DietaryRestriction[] = [
  'Sem glúten',
  'Sem lactose',
  'Vegano',
  'Vegetariano',
];

// Build forbidden token set dynamically from all SP neighborhoods/hubs/aliases + common Portuguese non-person words
const GEO_FORBIDDEN_TOKENS = new Set<string>();
for (const loc of SP_GEO_LOCATIONS) {
  for (const phrase of [loc.name, ...loc.aliases]) {
    const norm = normalizeGeoText(phrase);
    if (norm) {
      GEO_FORBIDDEN_TOKENS.add(norm);
      for (const token of norm.split(/\s+/)) {
        if (token.length >= 2) {
          GEO_FORBIDDEN_TOKENS.add(token);
        }
      }
    }
  }
}

const STATIC_FORBIDDEN_WORDS = new Set<string>([
  // Generic group / relationship terms (must NOT become named companions)
  'amigos',
  'amigo',
  'amigas',
  'amiga',
  'familia',
  'pessoal',
  'galera',
  'turma',
  'equipe',
  'time',
  'colegas',
  'colega',
  'esposa',
  'marido',
  'namorada',
  'namorado',
  'noiva',
  'noivo',
  'conjuge',
  'parceiro',
  'parceira',
  'mae',
  'pai',
  'pais',
  'irmao',
  'irma',
  'irmaos',
  'filho',
  'filha',
  'filhos',
  'tio',
  'tia',
  'primo',
  'prima',
  'avo',
  'casal',
  'gente',
  'todos',
  'todas',
  'alguem',
  'ninguem',
  'grupo',
  'clientes',
  'cliente',
  'chefe',
  'socios',
  'socio',
  'voce',
  // Food, drink, venue, cuisine & vibe words
  'vista',
  'vinho',
  'vinhos',
  'chopp',
  'chope',
  'cerveja',
  'cervejas',
  'drink',
  'drinks',
  'drinque',
  'drinques',
  'suco',
  'sucos',
  'cafe',
  'agua',
  'comida',
  'prato',
  'pratos',
  'massa',
  'massas',
  'pizza',
  'pizzas',
  'pizzaria',
  'sushi',
  'sashimi',
  'lamen',
  'ramen',
  'carne',
  'carnes',
  'churrasco',
  'parrilla',
  'burger',
  'hamburguer',
  'hamburgueria',
  'salada',
  'bowl',
  'sobremesa',
  'entrada',
  'petisco',
  'petiscos',
  'peixe',
  'camarao',
  'frutos',
  'mar',
  'italiana',
  'italiano',
  'japonesa',
  'japones',
  'japa',
  'arabe',
  'nordestina',
  'nordestino',
  'brasileira',
  'francesa',
  'bistro',
  'cantina',
  'osteria',
  'trattoria',
  'restaurante',
  'restaurantes',
  'lugar',
  'lugares',
  'bar',
  'boteco',
  'padaria',
  'preco',
  'precos',
  'orcamento',
  'valor',
  'conta',
  'custo',
  'desconto',
  'promocao',
  'bom',
  'boa',
  'bons',
  'boas',
  'otimo',
  'otima',
  'excelente',
  'melhor',
  'barato',
  'barata',
  'baratinho',
  'caro',
  'economico',
  'rapido',
  'tranquilo',
  'silencioso',
  'acolhedor',
  'romantico',
  'romantica',
  'especial',
  'gostoso',
  'gostosa',
  'saudavel',
  'fit',
  'leve',
  'musica',
  'som',
  'clima',
  'ambiente',
  'atendimento',
  'servico',
  'espaco',
  'varanda',
  'terraço',
  'terraco',
  'salao',
  'balcao',
  'mesa',
  'reserva',
  'cardapio',
  'menu',
  'opcao',
  'opcoes',
  'restricao',
  'restricoes',
  'vegano',
  'vegana',
  'veganos',
  'vegetariano',
  'vegetariana',
  'gluten',
  'lactose',
  'celiaco',
  'celiaca',
  'intolerante',
  // Time / occasion / stop words
  'almoco',
  'almocar',
  'jantar',
  'janta',
  'happy',
  'hour',
  'executivo',
  'hoje',
  'amanha',
  'agora',
  'noite',
  'tarde',
  'manha',
  'dia',
  'semana',
  'sabado',
  'domingo',
  'sexta',
  'quinta',
  'quarta',
  'terca',
  'segunda',
  'reuniao',
  'trabalho',
  'negocio',
  'negocios',
  'festa',
  'aniversario',
  'comemoracao',
  'date',
  'encontro',
  'casa',
  'perto',
  'longe',
  'regiao',
  'bairro',
  'zona',
  'centro',
  'rua',
  'avenida',
  'shopping',
  'parque',
  'estacao',
  'metro',
  'sp',
  'sao',
  'paulo',
  'pessoa',
  'pessoas',
  'total',
  'cada',
  // Pronouns, articles, prepositions, verbs
  'eu',
  'nos',
  'eles',
  'elas',
  'meu',
  'minha',
  'meus',
  'minhas',
  'seu',
  'sua',
  'seus',
  'suas',
  'nosso',
  'nossa',
  'um',
  'uma',
  'uns',
  'umas',
  'este',
  'esta',
  'esse',
  'essa',
  'aquele',
  'aquela',
  'muito',
  'muita',
  'muitos',
  'muitas',
  'pouco',
  'pouca',
  'mais',
  'menos',
  'bem',
  'super',
  'ate',
  'por',
  'para',
  'pra',
  'pro',
  'pros',
  'pras',
  'sem',
  'com',
  'que',
  'quem',
  'onde',
  'como',
  'quando',
  'porque',
  'aqui',
  'ali',
  'la',
  'quero',
  'queria',
  'vou',
  'vamos',
  'ir',
  'sair',
  'comer',
  'beber',
  'pedir',
  'reservar',
  'gastar',
  'pagar',
  'levar',
  'chamar',
  'convidar',
]);

export function capitalizePersonName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return clean
    .split(' ')
    .map((part) => {
      if (!part) return '';
      const lower = part.toLocaleLowerCase('pt-BR');
      return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
    })
    .join(' ');
}

function isForbiddenCompanionToken(token: string): boolean {
  const norm = normalizeGeoText(token);
  if (!norm || norm.length < 2) return true;
  if (/^\d+$/.test(norm)) return true;
  if (STATIC_FORBIDDEN_WORDS.has(norm)) return true;
  if (GEO_FORBIDDEN_TOKENS.has(norm)) return true;
  return false;
}

function normalizeRestrictionLabel(raw: string): DietaryRestriction | null {
  const norm = normalizeGeoText(raw);
  if (!norm) return null;
  if (norm.includes('gluten') || norm.includes('celiac')) return 'Sem glúten';
  if (norm.includes('lactose') || norm.includes('leite')) return 'Sem lactose';
  if (norm.includes('vegano') || norm.includes('vegana') || norm.includes('plant')) {
    return 'Vegano';
  }
  if (norm.includes('vegetarian')) return 'Vegetariano';
  return null;
}

function extractRestrictionsFromSnippet(snippet: string): DietaryRestriction[] {
  const norm = normalizeGeoText(snippet);
  const found = new Set<DietaryRestriction>();
  if (norm.includes('sem gluten') || norm.includes('celiac') || norm.includes('nao come gluten')) {
    found.add('Sem glúten');
  }
  if (
    norm.includes('sem lactose') ||
    norm.includes('intolerante a lactose') ||
    norm.includes('nao come lactose') ||
    norm.includes('nao toma leite')
  ) {
    found.add('Sem lactose');
  }
  if (norm.includes('vegano') || norm.includes('vegana')) {
    found.add('Vegano');
  }
  if (norm.includes('vegetariano') || norm.includes('vegetariana')) {
    found.add('Vegetariano');
  }
  return Array.from(found);
}

/**
 * Sanitizes and validates companion records coming from Gemini or local extraction.
 * Strictly strips SP neighborhoods, cuisines, generic group words, and invalid restrictions.
 */
export function sanitizeExtractedCompanions(raw: unknown): ExtractedCompanion[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const sanitized: ExtractedCompanion[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!rawName) continue;

    // Strip leading articles if any slipped in ("o emanuel" -> "emanuel")
    const strippedName = rawName.replace(/^(?:o|a|os|as)\s+/i, '').trim();
    const words = strippedName.split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.length > 3) continue;

    // Reject if full name or any core word is a forbidden geo/generic/food word
    const normFull = normalizeGeoText(strippedName);
    if (GEO_FORBIDDEN_TOKENS.has(normFull)) continue;
    if (words.some((w) => isForbiddenCompanionToken(w))) continue;

    const cleanName = capitalizePersonName(strippedName);
    const dedupeKey = normalizeGeoText(cleanName);
    if (!dedupeKey || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const rawRestrictions = Array.isArray(obj.restrictions) ? obj.restrictions : [];
    const restrictions: DietaryRestriction[] = [];
    for (const r of rawRestrictions) {
      if (typeof r !== 'string') continue;
      const matched = VALID_RESTRICTIONS.includes(r as DietaryRestriction)
        ? (r as DietaryRestriction)
        : normalizeRestrictionLabel(r);
      if (matched && !restrictions.includes(matched)) {
        restrictions.push(matched);
      }
    }

    sanitized.push({
      name: cleanName,
      restrictions,
    });

    if (sanitized.length >= MAX_COMPANIONS_EXTRACT) break;
  }

  return sanitized;
}

/**
 * Local deterministic fallback extractor for Portuguese companion phrases:
 * - "vou jantar com o emanuel" -> [{ name: "Emanuel", restrictions: [] }]
 * - "almoço com a Maria e o Pedro que é vegano" -> [{ name: "Maria", restrictions: [] }, { name: "Pedro", restrictions: ["Vegano"] }]
 * - "jantar com minha esposa" / "para 4 pessoas" -> []
 */
export function extractCompanionsFallback(query: string): ExtractedCompanion[] {
  if (!query || typeof query !== 'string') return [];

  const found: ExtractedCompanion[] = [];
  const seen = new Set<string>();

  const pushCandidate = (rawToken: string, trailingContext: string) => {
    const cleanToken = rawToken.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, '').trim();
    if (!cleanToken) return;
    if (isForbiddenCompanionToken(cleanToken)) return;

    const normKey = normalizeGeoText(cleanToken);
    if (seen.has(normKey)) return;
    seen.add(normKey);

    found.push({
      name: capitalizePersonName(cleanToken),
      restrictions: extractRestrictionsFromSnippet(trailingContext),
    });
  };

  // Segment clauses initiated by "com ..." or "eu e ..."
  // Require whitespace after optional articles so "com amigos" NEVER splits into "com a" + "migos"
  const clauseRegex =
    /(?:(?:^|[\s,;.!?])(?:com\s+(?:(?:o|a|os|as)\s+)?|eu\s*(?:,|e)\s*(?:(?:o|a|os|as)\s+)?))(.+?)(?=(?:\s+(?:na|no|nas|nos|em|para|pra|pro|ate|até|perto|aqui|hoje|amanha|amanhã|as|às)\b|[.!?;]|$))/gi;

  let clauseMatch: RegExpExecArray | null;
  while ((clauseMatch = clauseRegex.exec(query)) !== null) {
    const segment = clauseMatch[1]?.trim();
    if (!segment) continue;

    // Split lists by "," or " e " while preserving inline restriction clauses like "Pedro que é vegano"
    const parts = segment
      .split(/\s*,\s*|\s+e\s+/i)
      .map((p) => p.trim())
      .filter(Boolean);

    for (const part of parts) {
      // Skip explicit relationship possessives like "minha esposa", "meu marido", "meus amigos"
      if (/^(?:meu|minha|meus|minhas|seu|sua|nosso|nossa)\b/i.test(part)) {
        continue;
      }

      const cleanedPart = part.replace(/^(?:o|a|os|as)\s+/i, '').trim();
      const firstWordMatch = cleanedPart.match(/^([A-Za-zÀ-ÿ]{2,})(.*)$/);
      if (!firstWordMatch) continue;

      const candidateWord = firstWordMatch[1];
      const remainder = firstWordMatch[2] ?? '';

      // If this part starts with a multi-word SP location (e.g. "Vila Olímpia"), skip
      const twoWordNorm = normalizeGeoText(
        cleanedPart.split(/\s+/).slice(0, 2).join(' ')
      );
      if (GEO_FORBIDDEN_TOKENS.has(twoWordNorm)) continue;

      pushCandidate(candidateWord, remainder);
    }
  }

  return sanitizeExtractedCompanions(found);
}

/**
 * Resolves effective guest count:
 * - If query gave explicit guest count (e.g. "para 4 pessoas"), keep at least max(explicit, 1 + companions.length).
 * - If no explicit guest count was given, infer 1 + companions.length whenever named companions exist.
 */
export function resolveEffectiveGuestCount(
  explicitGuests: number | null,
  companions: ExtractedCompanion[]
): number | null {
  const fromCompanions = companions.length > 0 ? 1 + companions.length : null;
  if (explicitGuests !== null && fromCompanions !== null) {
    return Math.min(10, Math.max(explicitGuests, fromCompanions));
  }
  if (explicitGuests !== null) {
    return Math.min(10, Math.max(1, explicitGuests));
  }
  if (fromCompanions !== null) {
    return Math.min(10, fromCompanions);
  }
  return null;
}

/**
 * Smart budget parser that differentiates per-person budgets vs. group-total budgets:
 * - "até R$ 50 por pessoa" / "almoço barato até R$ 50" -> perPersonMax = 50 (mode: 'per_person')
 * - "até R$ 200 no total para 4 pessoas" -> perPersonMax = 50 (mode: 'group_total')
 */
export function extractBudgetIntent(
  query: string,
  effectiveGuestCount: number | null
): BudgetIntent | null {
  const normalized = normalizeGeoText(query);
  if (!normalized) return null;

  // Note: normalizeGeoText strips '$', turning "R$ 50" into "r 50"
  const amountMatch =
    normalized.match(
      /(?:ate|maximo|no maximo|orcamento(?:\s+de)?|gastar(?:\s+ate|\s+no maximo)?|por|menos de|de)\s*(?:r\s+)?(\d{2,4})(?:\s*reais)?\b/i
    ) ||
    query.match(/R\$\s*(\d{2,4})\b/i);
  if (!amountMatch) return null;

  const rawAmount = Number(amountMatch[1]);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return null;

  const hasExplicitPerPerson =
    /\b(?:por pessoa|p pessoa|p\/ pessoa|\/pessoa|cada|por cabeca|individual)\b/i.test(
      normalized
    ) || /\/\s*pessoa/i.test(query);

  const hasExplicitGroupTotal =
    /\b(?:no total|ao todo|total|juntos|juntas|pra mesa|para a mesa|da mesa|para todos|pra todos|pros \d+|para os \d+|pras \d+|para as \d+)\b/i.test(
      normalized
    );

  if (
    !hasExplicitPerPerson &&
    hasExplicitGroupTotal &&
    effectiveGuestCount !== null &&
    effectiveGuestCount >= 2
  ) {
    return {
      rawAmount,
      perPersonMax: Math.max(15, Math.round(rawAmount / effectiveGuestCount)),
      mode: 'group_total',
      guestCountUsed: effectiveGuestCount,
    };
  }

  return {
    rawAmount,
    perPersonMax: rawAmount,
    mode: 'per_person',
    guestCountUsed: effectiveGuestCount,
  };
}
