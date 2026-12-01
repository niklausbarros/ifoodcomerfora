export type SpMacroZone =
  | 'Zona Sul'
  | 'Zona Oeste'
  | 'Centro Expandido'
  | 'Zona Leste'
  | 'Zona Norte'
  | 'Grande SP';

export interface SpGeoLocation {
  key: string;
  name: string;
  fromLabel: string; // e.g., "da Vila Olímpia", "do Itaim Bibi", "de Pinheiros"
  inLabel: string;   // e.g., "Na Vila Olímpia", "No Itaim Bibi", "Em Pinheiros"
  lat: number;
  lng: number;
  zona: SpMacroZone;
  aliases: string[];
}

export interface DetectedSearchLocation {
  kind: 'place' | 'macro';
  key: string;
  name: string;
  fromLabel: string;
  inLabel: string;
  headerLabel: string; // e.g., "3 lugares pertinho da Vila Olímpia" or "3 lugares na Zona Sul"
  lat: number;
  lng: number;
  zona: SpMacroZone;
  source?: 'query' | 'gps' | 'manual';
}

export const SP_CENTER_COORDS = {
  lat: -23.5505,
  lng: -46.6333,
} as const;

export const GRANDE_SP_MAX_RADIUS_KM = 45;

export interface PopularNeighborhoodChip {
  key: string;
  label: string;
}

export const POPULAR_NEIGHBORHOOD_CHIPS: PopularNeighborhoodChip[] = [
  { key: 'faria-lima', label: 'Faria Lima' },
  { key: 'vila-olimpia', label: 'Vila Olímpia' },
  { key: 'bela-vista', label: 'Bela Vista' },
  { key: 'pinheiros', label: 'Pinheiros' },
  { key: 'paulista', label: 'Paulista' },
  { key: 'itaim-bibi', label: 'Itaim Bibi' },
  { key: 'moema', label: 'Moema' },
  { key: 'centro-osasco', label: 'Osasco' },
];

export const SP_GEO_LOCATIONS: SpGeoLocation[] = [
  // Zona Sul / Eixo Corporativo (13)
  {
    key: 'vila-olimpia',
    name: 'Vila Olímpia',
    fromLabel: 'da Vila Olímpia',
    inLabel: 'Na Vila Olímpia',
    lat: -23.5955,
    lng: -46.6853,
    zona: 'Zona Sul',
    aliases: ['vila olimpia', 'vl olimpia', 'olimpia'],
  },
  {
    key: 'itaim-bibi',
    name: 'Itaim Bibi',
    fromLabel: 'do Itaim Bibi',
    inLabel: 'No Itaim Bibi',
    lat: -23.5844,
    lng: -46.6784,
    zona: 'Zona Sul',
    aliases: ['itaim bibi', 'itaim'],
  },
  {
    key: 'moema',
    name: 'Moema',
    fromLabel: 'de Moema',
    inLabel: 'Em Moema',
    lat: -23.6010,
    lng: -46.6625,
    zona: 'Zona Sul',
    aliases: ['moema', 'moema passaros', 'moema indios'],
  },
  {
    key: 'brooklin',
    name: 'Brooklin',
    fromLabel: 'do Brooklin',
    inLabel: 'No Brooklin',
    lat: -23.6111,
    lng: -46.6968,
    zona: 'Zona Sul',
    aliases: ['brooklin', 'brooklin novo', 'berrini', 'luis carlos berrini', 'av berrini'],
  },
  {
    key: 'campo-belo',
    name: 'Campo Belo',
    fromLabel: 'do Campo Belo',
    inLabel: 'No Campo Belo',
    lat: -23.6213,
    lng: -46.6710,
    zona: 'Zona Sul',
    aliases: ['campo belo'],
  },
  {
    key: 'vila-mariana',
    name: 'Vila Mariana',
    fromLabel: 'da Vila Mariana',
    inLabel: 'Na Vila Mariana',
    lat: -23.5895,
    lng: -46.6347,
    zona: 'Zona Sul',
    aliases: ['vila mariana', 'vl mariana'],
  },
  {
    key: 'paraiso',
    name: 'Paraíso',
    fromLabel: 'do Paraíso',
    inLabel: 'No Paraíso',
    lat: -23.5752,
    lng: -46.6424,
    zona: 'Zona Sul',
    aliases: ['paraiso'],
  },
  {
    key: 'saude',
    name: 'Saúde',
    fromLabel: 'da Saúde',
    inLabel: 'Na Saúde',
    lat: -23.6177,
    lng: -46.6386,
    zona: 'Zona Sul',
    aliases: ['saude', 'praca da arvore'],
  },
  {
    key: 'ipiranga',
    name: 'Ipiranga',
    fromLabel: 'do Ipiranga',
    inLabel: 'No Ipiranga',
    lat: -23.5920,
    lng: -46.6052,
    zona: 'Zona Sul',
    aliases: ['ipiranga'],
  },
  {
    key: 'santo-amaro',
    name: 'Santo Amaro',
    fromLabel: 'de Santo Amaro',
    inLabel: 'Em Santo Amaro',
    lat: -23.6528,
    lng: -46.7061,
    zona: 'Zona Sul',
    aliases: ['santo amaro', 'largo treze'],
  },
  {
    key: 'chacara-santo-antonio',
    name: 'Chácara Santo Antônio',
    fromLabel: 'da Chácara Santo Antônio',
    inLabel: 'Na Chácara Santo Antônio',
    lat: -23.6288,
    lng: -46.7002,
    zona: 'Zona Sul',
    aliases: ['chacara santo antonio', 'chacara sto antonio'],
  },
  {
    key: 'morumbi',
    name: 'Morumbi',
    fromLabel: 'do Morumbi',
    inLabel: 'No Morumbi',
    lat: -23.6003,
    lng: -46.7215,
    zona: 'Zona Sul',
    aliases: ['morumbi', 'panamby', 'real parque'],
  },
  {
    key: 'vila-nova-conceicao',
    name: 'Vila Nova Conceição',
    fromLabel: 'da Vila Nova Conceição',
    inLabel: 'Na Vila Nova Conceição',
    lat: -23.5906,
    lng: -46.6728,
    zona: 'Zona Sul',
    aliases: ['vila nova conceicao', 'vnc'],
  },

  // Zona Oeste (9)
  {
    key: 'faria-lima',
    name: 'Faria Lima',
    fromLabel: 'da Faria Lima',
    inLabel: 'Na Faria Lima',
    lat: -23.5784,
    lng: -46.6889,
    zona: 'Zona Oeste',
    aliases: ['faria lima', 'brigadeiro faria lima', 'av faria lima', 'avenida faria lima'],
  },
  {
    key: 'pinheiros',
    name: 'Pinheiros',
    fromLabel: 'de Pinheiros',
    inLabel: 'Em Pinheiros',
    lat: -23.5667,
    lng: -46.6929,
    zona: 'Zona Oeste',
    aliases: ['pinheiros', 'alto de pinheiros'],
  },
  {
    key: 'vila-madalena',
    name: 'Vila Madalena',
    fromLabel: 'da Vila Madalena',
    inLabel: 'Na Vila Madalena',
    lat: -23.5535,
    lng: -46.6915,
    zona: 'Zona Oeste',
    aliases: ['vila madalena', 'vila mada', 'vl madalena'],
  },
  {
    key: 'jardins',
    name: 'Jardins',
    fromLabel: 'dos Jardins',
    inLabel: 'Nos Jardins',
    lat: -23.5649,
    lng: -46.6660,
    zona: 'Zona Oeste',
    aliases: ['jardins', 'jardim paulista', 'jardim europa', 'jardim america', 'oscar freire', 'alameda santos'],
  },
  {
    key: 'perdizes',
    name: 'Perdizes',
    fromLabel: 'de Perdizes',
    inLabel: 'Em Perdizes',
    lat: -23.5367,
    lng: -46.6743,
    zona: 'Zona Oeste',
    aliases: ['perdizes'],
  },
  {
    key: 'pompeia',
    name: 'Pompeia',
    fromLabel: 'da Pompeia',
    inLabel: 'Na Pompeia',
    lat: -23.5318,
    lng: -46.6852,
    zona: 'Zona Oeste',
    aliases: ['pompeia', 'vila pompeia'],
  },
  {
    key: 'barra-funda',
    name: 'Barra Funda',
    fromLabel: 'da Barra Funda',
    inLabel: 'Na Barra Funda',
    lat: -23.5255,
    lng: -46.6674,
    zona: 'Zona Oeste',
    aliases: ['barra funda'],
  },
  {
    key: 'lapa',
    name: 'Lapa',
    fromLabel: 'da Lapa',
    inLabel: 'Na Lapa',
    lat: -23.5225,
    lng: -46.7016,
    zona: 'Zona Oeste',
    aliases: ['lapa', 'alto da lapa', 'vila romana'],
  },
  {
    key: 'butanta',
    name: 'Butantã',
    fromLabel: 'do Butantã',
    inLabel: 'No Butantã',
    lat: -23.5718,
    lng: -46.7082,
    zona: 'Zona Oeste',
    aliases: ['butanta', 'usp', 'cidade universitaria'],
  },

  // Centro Expandido (9)
  {
    key: 'paulista',
    name: 'Paulista',
    fromLabel: 'da Paulista',
    inLabel: 'Na Paulista',
    lat: -23.5614,
    lng: -46.6559,
    zona: 'Centro Expandido',
    aliases: ['paulista', 'av paulista', 'avenida paulista', 'masp', 'trianon'],
  },
  {
    key: 'bela-vista',
    name: 'Bela Vista',
    fromLabel: 'da Bela Vista',
    inLabel: 'Na Bela Vista',
    lat: -23.5597,
    lng: -46.6470,
    zona: 'Centro Expandido',
    aliases: ['bela vista', 'bixiga', 'bexiga'],
  },
  {
    key: 'consolacao',
    name: 'Consolação',
    fromLabel: 'da Consolação',
    inLabel: 'Na Consolação',
    lat: -23.5538,
    lng: -46.6584,
    zona: 'Centro Expandido',
    aliases: ['consolacao', 'rua augusta', 'augusta'],
  },
  {
    key: 'higienopolis',
    name: 'Higienópolis',
    fromLabel: 'de Higienópolis',
    inLabel: 'Em Higienópolis',
    lat: -23.5457,
    lng: -46.6580,
    zona: 'Centro Expandido',
    aliases: ['higienopolis', 'mackenzie'],
  },
  {
    key: 'santa-cecilia',
    name: 'Santa Cecília',
    fromLabel: 'de Santa Cecília',
    inLabel: 'Em Santa Cecília',
    lat: -23.5389,
    lng: -46.6524,
    zona: 'Centro Expandido',
    aliases: ['santa cecilia', 'vila buarque'],
  },
  {
    key: 'republica',
    name: 'República',
    fromLabel: 'da República',
    inLabel: 'Na República',
    lat: -23.5432,
    lng: -46.6424,
    zona: 'Centro Expandido',
    aliases: ['republica', 'centro sp', 'centro de sp', 'centro historico', 'praca da republica'],
  },
  {
    key: 'liberdade',
    name: 'Liberdade',
    fromLabel: 'da Liberdade',
    inLabel: 'Na Liberdade',
    lat: -23.5558,
    lng: -46.6353,
    zona: 'Centro Expandido',
    aliases: ['liberdade'],
  },
  {
    key: 'aclimacao',
    name: 'Aclimação',
    fromLabel: 'da Aclimação',
    inLabel: 'Na Aclimação',
    lat: -23.5724,
    lng: -46.6317,
    zona: 'Centro Expandido',
    aliases: ['aclimacao'],
  },
  {
    key: 'bom-retiro',
    name: 'Bom Retiro',
    fromLabel: 'do Bom Retiro',
    inLabel: 'No Bom Retiro',
    lat: -23.5276,
    lng: -46.6391,
    zona: 'Centro Expandido',
    aliases: ['bom retiro'],
  },

  // Zona Leste & Norte (5)
  {
    key: 'tatuape',
    name: 'Tatuapé',
    fromLabel: 'do Tatuapé',
    inLabel: 'No Tatuapé',
    lat: -23.5404,
    lng: -46.5764,
    zona: 'Zona Leste',
    aliases: ['tatuape'],
  },
  {
    key: 'analia-franco',
    name: 'Anália Franco',
    fromLabel: 'do Anália Franco',
    inLabel: 'No Anália Franco',
    lat: -23.5608,
    lng: -46.5618,
    zona: 'Zona Leste',
    aliases: ['analia franco', 'jardim analia franco'],
  },
  {
    key: 'mooca',
    name: 'Mooca',
    fromLabel: 'da Mooca',
    inLabel: 'Na Mooca',
    lat: -23.5579,
    lng: -46.5993,
    zona: 'Zona Leste',
    aliases: ['mooca', 'alto da mooca'],
  },
  {
    key: 'santana',
    name: 'Santana',
    fromLabel: 'de Santana',
    inLabel: 'Em Santana',
    lat: -23.5015,
    lng: -46.6251,
    zona: 'Zona Norte',
    aliases: ['santana', 'alto de santana'],
  },
  {
    key: 'tucuruvi',
    name: 'Tucuruvi',
    fromLabel: 'do Tucuruvi',
    inLabel: 'No Tucuruvi',
    lat: -23.4800,
    lng: -46.6033,
    zona: 'Zona Norte',
    aliases: ['tucuruvi'],
  },

  // Grande SP / ABC / Osasco (7)
  {
    key: 'centro-osasco',
    name: 'Centro de Osasco',
    fromLabel: 'de Osasco',
    inLabel: 'Em Osasco',
    lat: -23.5325,
    lng: -46.7917,
    zona: 'Grande SP',
    aliases: ['centro de osasco', 'centro osasco', 'osasco'],
  },
  {
    key: 'vila-yara',
    name: 'Vila Yara',
    fromLabel: 'da Vila Yara',
    inLabel: 'Na Vila Yara',
    lat: -23.5467,
    lng: -46.7662,
    zona: 'Grande SP',
    aliases: ['vila yara', 'vila yara osasco', 'vila yara (osasco)'],
  },
  {
    key: 'alphaville',
    name: 'Alphaville',
    fromLabel: 'de Alphaville',
    inLabel: 'Em Alphaville',
    lat: -23.4956,
    lng: -46.8488,
    zona: 'Grande SP',
    aliases: ['alphaville', 'barueri', 'tambore'],
  },
  {
    key: 'guarulhos',
    name: 'Guarulhos',
    fromLabel: 'de Guarulhos',
    inLabel: 'Em Guarulhos',
    lat: -23.4628,
    lng: -46.5333,
    zona: 'Grande SP',
    aliases: ['guarulhos'],
  },
  {
    key: 'santo-andre',
    name: 'Santo André',
    fromLabel: 'de Santo André',
    inLabel: 'Em Santo André',
    lat: -23.6572,
    lng: -46.5322,
    zona: 'Grande SP',
    aliases: ['santo andre'],
  },
  {
    key: 'sao-bernardo',
    name: 'São Bernardo',
    fromLabel: 'de São Bernardo',
    inLabel: 'Em São Bernardo',
    lat: -23.6914,
    lng: -46.5646,
    zona: 'Grande SP',
    aliases: ['sao bernardo', 'sao bernardo do campo', 'sbc'],
  },
  {
    key: 'sao-caetano',
    name: 'São Caetano',
    fromLabel: 'de São Caetano',
    inLabel: 'Em São Caetano',
    lat: -23.6229,
    lng: -46.5548,
    zona: 'Grande SP',
    aliases: ['sao caetano', 'sao caetano do sul', 'scs'],
  },
];

// Macro-regions supported explicitly in queries
interface MacroRegionDef {
  terms: string[];
  zona: SpMacroZone;
  name: string;
  fromLabel: string;
  inLabel: string;
  headerLabel: string;
  lat: number;
  lng: number;
}

const MACRO_REGIONS: MacroRegionDef[] = [
  {
    terms: ['zona sul', 'zs'],
    zona: 'Zona Sul',
    name: 'Zona Sul',
    fromLabel: 'da Zona Sul',
    inLabel: 'Na Zona Sul',
    headerLabel: '3 lugares na Zona Sul',
    lat: -23.5955,
    lng: -46.6784,
  },
  {
    terms: ['zona oeste', 'zo'],
    zona: 'Zona Oeste',
    name: 'Zona Oeste',
    fromLabel: 'da Zona Oeste',
    inLabel: 'Na Zona Oeste',
    headerLabel: '3 lugares na Zona Oeste',
    lat: -23.5667,
    lng: -46.6889,
  },
  {
    terms: ['zona leste', 'zl'],
    zona: 'Zona Leste',
    name: 'Zona Leste',
    fromLabel: 'da Zona Leste',
    inLabel: 'Na Zona Leste',
    headerLabel: '3 lugares na Zona Leste',
    lat: -23.5450,
    lng: -46.5800,
  },
  {
    terms: ['zona norte', 'zn'],
    zona: 'Zona Norte',
    name: 'Zona Norte',
    fromLabel: 'da Zona Norte',
    inLabel: 'Na Zona Norte',
    headerLabel: '3 lugares na Zona Norte',
    lat: -23.4950,
    lng: -46.6200,
  },
  {
    terms: ['abc', 'grande abc', 'abc paulista'],
    zona: 'Grande SP',
    name: 'ABC',
    fromLabel: 'do ABC',
    inLabel: 'No ABC',
    headerLabel: '3 lugares pertinho do ABC',
    lat: -23.6572,
    lng: -46.5500,
  },
  {
    terms: ['centro expandido'],
    zona: 'Centro Expandido',
    name: 'Centro Expandido',
    fromLabel: 'do Centro Expandido',
    inLabel: 'No Centro Expandido',
    headerLabel: '3 lugares no Centro Expandido',
    lat: -23.5550,
    lng: -46.6480,
  },
];

// Anti-bug guard: generic standalone prefixes must NEVER match on their own
export const FORBIDDEN_GENERIC_GEO_WORDS = new Set([
  'vila',
  'jardim',
  'parque',
  'santo',
  'santa',
  'sao',
  'centro',
  'nova',
]);

export function normalizeGeoText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExactPhrase(normalizedQuery: string, phrase: string): boolean {
  if (!phrase || FORBIDDEN_GENERIC_GEO_WORDS.has(phrase)) return false;
  const regex = new RegExp(`(?:^|\\s)${escapeRegex(phrase)}(?:$|\\s)`);
  return regex.test(normalizedQuery);
}

// Precompute longest-match-first lookup index once at module load
interface GeoTermEntry {
  term: string;
  location: SpGeoLocation;
}

const SORTED_GEO_TERMS: GeoTermEntry[] = (() => {
  const entries: GeoTermEntry[] = [];
  for (const loc of SP_GEO_LOCATIONS) {
    const terms = new Set<string>([
      normalizeGeoText(loc.name),
      ...loc.aliases.map(normalizeGeoText),
    ]);
    for (const term of terms) {
      if (term.length >= 2 && !FORBIDDEN_GENERIC_GEO_WORDS.has(term)) {
        entries.push({ term, location: loc });
      }
    }
  }
  entries.sort((a, b) => b.term.length - a.term.length);
  return entries;
})();

const SORTED_MACRO_TERMS: Array<{ term: string; def: MacroRegionDef }> = (() => {
  const list: Array<{ term: string; def: MacroRegionDef }> = [];
  for (const def of MACRO_REGIONS) {
    for (const raw of def.terms) {
      const term = normalizeGeoText(raw);
      if (term.length >= 2) {
        list.push({ term, def });
      }
    }
  }
  list.sort((a, b) => b.term.length - a.term.length);
  return list;
})();

/**
 * Detects a São Paulo / Grande SP neighborhood, avenue, hub, or macro-zone
 * using strict longest-match-first phrase matching with word boundaries.
 * Never triggers on isolated generic tokens ("vila", "jardim", "centro", etc.).
 */
export function detectLocationInQuery(query: string): DetectedSearchLocation | null {
  const normalized = normalizeGeoText(query);
  if (!normalized) return null;

  // 1. Specific neighborhood / avenue / hub (longest-match first)
  for (const { term, location } of SORTED_GEO_TERMS) {
    if (hasExactPhrase(normalized, term)) {
      return {
        kind: 'place',
        key: location.key,
        name: location.name,
        fromLabel: location.fromLabel,
        inLabel: location.inLabel,
        headerLabel: `3 lugares pertinho ${location.fromLabel}`,
        lat: location.lat,
        lng: location.lng,
        zona: location.zona,
      };
    }
  }

  // 2. Macro-region match ("zona sul", "zona oeste", "zona leste", "zona norte", "abc")
  for (const { term, def } of SORTED_MACRO_TERMS) {
    if (hasExactPhrase(normalized, term)) {
      return {
        kind: 'macro',
        key: `macro-${normalizeGeoText(def.name).replace(/\s+/g, '-')}`,
        name: def.name,
        fromLabel: def.fromLabel,
        inLabel: def.inLabel,
        headerLabel: def.headerLabel,
        lat: def.lat,
        lng: def.lng,
        zona: def.zona,
      };
    }
  }

  return null;
}

/**
 * Computes great-circle distance in kilometers between two lat/lng points (Haversine).
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371; // Earth radius in km
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export function formatExactDistanceShort(distanceKm: number): string {
  const safeKm = Math.max(0, Number.isFinite(distanceKm) ? distanceKm : 0);
  if (safeKm < 1) {
    const meters = Math.max(50, Math.round((safeKm * 1000) / 10) * 10);
    return `${meters} m`;
  }
  return `${safeKm.toFixed(1).replace('.', ',')} km`;
}

export function formatDistanceBadge(
  distanceKm: number,
  location: DetectedSearchLocation
): string {
  if (location.kind === 'macro') {
    return location.inLabel;
  }
  if (location.source === 'gps') {
    return `${formatExactDistanceShort(distanceKm)} de você`;
  }
  if (location.source === 'manual') {
    return `${formatExactDistanceShort(distanceKm)} ${location.fromLabel}`;
  }
  if (distanceKm < 0.8) {
    return location.inLabel;
  }
  const formatted = distanceKm.toFixed(1).replace('.', ',');
  return `${formatted} km ${location.fromLabel}`;
}

/**
 * Extracts requested party size from natural Portuguese queries:
 * - Explicit numbers ("para 4 pessoas", "pra 6", "aniversário 8 pessoas") -> exact number
 * - Solo cues ("sozinho", "individual", "pra um") -> 1
 * - Couple cues ("jantar romântico", "date", "casal", "a dois") -> 2
 * - Birthday cues ("aniversário", "niver") without explicit number -> 8
 * - Group cues ("com amigos", "happy hour da equipe", "galera", "turma") -> 4
 * - Neutral queries without party context ("almoço até 40 reais", "pizza em Pinheiros") -> null (defaults to 1)
 */
export function extractGuestCountFromQuery(query: string): number | null {
  const normalized = normalizeGeoText(query);
  if (!normalized) return null;

  // 1. Explicit numeric patterns: "para 4 pessoas", "pra 6", "mesa para 3", "p/ 5", "4 pessoas", "somos 4"
  const numericPatterns = [
    /(?:para|pra|mesa para|mesa pra|p)\s+(\d{1,2})(?:\s+(?:pessoas|pessoa|amigos|lugares|adultos))?(?:\b|$)/,
    /(\d{1,2})\s+(?:pessoas|pessoa|lugares|amigos|adultos)(?:\b|$)/,
    /(?:somos|em)\s+(\d{1,2})(?:\s+(?:pessoas|amigos))?(?:\b|$)/,
  ];

  for (const regex of numericPatterns) {
    const match = normalized.match(regex);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 12) {
        return parsed;
      }
    }
  }

  // 2. Explicit solo expressions
  if (
    /\b(?:sozinho|sozinha|individual|pra um|para um|so para mim|so pra mim|apenas para mim|apenas pra mim)\b/.test(
      normalized
    )
  ) {
    return 1;
  }

  // 3. Explicit written Portuguese numbers
  if (/\b(?:para dois|pra dois|duas pessoas|para duas|pra duas)\b/.test(normalized)) {
    return 2;
  }
  if (/\b(?:para tres|pra tres|tres pessoas)\b/.test(normalized)) {
    return 3;
  }
  if (/\b(?:para quatro|pra quatro|quatro pessoas)\b/.test(normalized)) {
    return 4;
  }
  if (/\b(?:para cinco|pra cinco|cinco pessoas)\b/.test(normalized)) {
    return 5;
  }
  if (/\b(?:para seis|pra seis|seis pessoas)\b/.test(normalized)) {
    return 6;
  }
  if (/\b(?:para sete|pra sete|sete pessoas)\b/.test(normalized)) {
    return 7;
  }
  if (/\b(?:para oito|pra oito|oito pessoas)\b/.test(normalized)) {
    return 8;
  }
  if (/\b(?:para nove|pra nove|nove pessoas)\b/.test(normalized)) {
    return 9;
  }
  if (/\b(?:para dez|pra dez|dez pessoas)\b/.test(normalized)) {
    return 10;
  }

  // 4. Couple / romantic intent -> 2
  if (
    /\b(?:casal|a dois|romantico|romantica|date|namorad[oa]|espos[oa]|marido|noiv[oa])\b/.test(
      normalized
    )
  ) {
    return 2;
  }

  // 5. Birthday intent without explicit count -> 8 (aligned with "Mesa de 8 = Aniversariante Grátis")
  if (/\b(?:aniversario|niver)\b/.test(normalized)) {
    return 8;
  }

  // 6. Explicit group intent ("com amigos", "happy hour da equipe", "galera", "turma", "colegas") -> 4
  if (
    /\b(?:com\s+(?:os\s+|as\s+|meus\s+|minhas\s+|uns\s+|umas\s+)?amig[oa]s|grupo\s+de\s+amig[oa]s|da\s+equipe|com\s+a\s+equipe|do\s+time|com\s+o\s+time|com\s+(?:a\s+)?galera|com\s+(?:a\s+)?turma|com\s+(?:os\s+|as\s+)?colegas|happy\s+hour\s+(?:da|do|com)\s+(?:equipe|time|pessoal|trabalho|escritorio|firma|galera|turma|amig[oa]s))\b/.test(
      normalized
    )
  ) {
    return 4;
  }

  return null;
}

export function getGeoAnchorForCatalogRegion(regionName: string): SpGeoLocation {
  const normalized = normalizeGeoText(regionName);
  const direct = SP_GEO_LOCATIONS.find(
    (loc) =>
      normalizeGeoText(loc.name) === normalized ||
      loc.aliases.some((alias) => normalizeGeoText(alias) === normalized)
  );
  if (direct) return direct;

  // Fallback to Paulista center if ever unmapped
  return SP_GEO_LOCATIONS.find((l) => l.key === 'paulista')!;
}

export function getSpGeoLocationByKey(key: string): SpGeoLocation | null {
  return SP_GEO_LOCATIONS.find((loc) => loc.key === key) ?? null;
}

export interface NearestSpLookup {
  location: SpGeoLocation;
  distanceKm: number;
  distanceToSpCenterKm: number;
  isWithinGrandeSp: boolean;
}

/**
 * Finds the closest São Paulo / Grande SP neighborhood to arbitrary GPS coordinates
 * and checks whether the user is within the 45 km Grande SP coverage radius.
 */
export function findNearestSpNeighborhood(lat: number, lng: number): NearestSpLookup {
  const distanceToSpCenterKm = haversineDistanceKm(
    lat,
    lng,
    SP_CENTER_COORDS.lat,
    SP_CENTER_COORDS.lng
  );

  let bestLocation = SP_GEO_LOCATIONS[0];
  let bestDistanceKm = haversineDistanceKm(lat, lng, bestLocation.lat, bestLocation.lng);

  for (let i = 1; i < SP_GEO_LOCATIONS.length; i += 1) {
    const loc = SP_GEO_LOCATIONS[i];
    const dist = haversineDistanceKm(lat, lng, loc.lat, loc.lng);
    if (dist < bestDistanceKm) {
      bestDistanceKm = dist;
      bestLocation = loc;
    }
  }

  return {
    location: bestLocation,
    distanceKm: bestDistanceKm,
    distanceToSpCenterKm,
    isWithinGrandeSp: distanceToSpCenterKm <= GRANDE_SP_MAX_RADIUS_KM,
  };
}

/**
 * Accent-insensitive live filter over all 42+ SP / Grande SP neighborhoods.
 */
export function filterSpGeoLocations(searchText: string): SpGeoLocation[] {
  const normalized = normalizeGeoText(searchText);
  if (!normalized) return SP_GEO_LOCATIONS;

  return SP_GEO_LOCATIONS.filter((loc) => {
    if (normalizeGeoText(loc.name).includes(normalized)) return true;
    if (normalizeGeoText(loc.zona).includes(normalized)) return true;
    return loc.aliases.some((alias) => normalizeGeoText(alias).includes(normalized));
  });
}

export function activeLocationToSearchLocation(active: {
  mode: 'gps' | 'manual';
  lat: number;
  lng: number;
  label: string;
  locationKey: string;
  fromLabel: string;
  inLabel: string;
  zona: SpMacroZone;
}): DetectedSearchLocation {
  return {
    kind: 'place',
    key: active.locationKey,
    name: active.label,
    fromLabel: active.fromLabel,
    inLabel: active.inLabel,
    headerLabel:
      active.mode === 'gps'
        ? `3 lugares pertinho de você (${active.label})`
        : `3 lugares pertinho ${active.fromLabel}`,
    lat: active.lat,
    lng: active.lng,
    zona: active.zona,
    source: active.mode,
  };
}

/**
 * Returns the closest N restaurants from arbitrary coordinates using Haversine,
 * preferring distinct concepts when distances are very close for visual diversity.
 */
export function getNearbyRestaurants<
  T extends { id: string; lat: number; lng: number; concept: string }
>(
  restaurants: T[],
  lat: number,
  lng: number,
  count = 4
): Array<T & { distanceKm: number }> {
  const withDist = restaurants
    .map((r) => ({
      ...r,
      distanceKm: haversineDistanceKm(lat, lng, r.lat, r.lng),
    }))
    .sort((a, b) => {
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      return a.id.localeCompare(b.id);
    });

  const chosen: Array<T & { distanceKm: number }> = [];
  const usedConcepts = new Set<string>();

  for (const r of withDist) {
    if (chosen.length >= count) break;
    if (!usedConcepts.has(r.concept)) {
      chosen.push(r);
      usedConcepts.add(r.concept);
    }
  }

  for (const r of withDist) {
    if (chosen.length >= count) break;
    if (!chosen.some((c) => c.id === r.id)) {
      chosen.push(r);
    }
  }

  return chosen.sort((a, b) => a.distanceKm - b.distanceKm);
}
