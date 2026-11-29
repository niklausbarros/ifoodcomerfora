import type { CulinaryConcept, MenuItem, Restaurant } from '../types/journey.ts';
import { getGeoAnchorForCatalogRegion } from './spGeo.ts';

// 10 distinct editorial culinary images — 1 unique photo per concept (zero repetition across cards)
const IMG_ITALIAN = '/src/assets/images/vibe_italian_exec_1795717441727.jpg';
const IMG_ASIAN = '/src/assets/images/vibe_asian_izakaya_1795717445079.jpg';
const IMG_PARRILLA = '/src/assets/images/vibe_parrilla_grill_1795717442982.jpg';
const IMG_BURGER = '/src/assets/images/concept_burger_craft_1795745102395.jpg';
const IMG_FRESH = '/src/assets/images/vibe_fresh_plant_1795717444487.jpg';
const IMG_PIZZA = '/src/assets/images/concept_pizza_forno_1795745105005.jpg';
const IMG_NORDESTINA = '/src/assets/images/concept_nordestina_raiz_1795745105114.jpg';
const IMG_ARABE = '/src/assets/images/concept_arabe_mezze_1795745105532.jpg';
const IMG_PLANT = '/src/assets/images/concept_plant_botanica_1795745106791.jpg';
const IMG_BISTRO = '/src/assets/images/concept_bistro_mar_1795745107281.jpg';

export const REGIONS = [
  'Faria Lima',
  'Bela Vista',
  'Pinheiros',
  'Itaim Bibi',
  'Vila Olímpia',
  'Jardins',
  'Vila Madalena',
  'Paulista',
  'Liberdade',
  'Moema',
  'Tatuapé',
  'Santana',
  'Barra Funda',
  'Vila Mariana',
  'Centro (Osasco)',
  'Vila Yara (Osasco)',
] as const;

export const CONCEPTS: CulinaryConcept[] = [
  'Italiana',
  'Japonesa',
  'Parrilla',
  'Hamburgueria',
  'Saudável & Fit',
  'Pizzaria',
  'Nordestina & Raiz',
  'Árabe',
  'Plant-Based',
  'Bistrô & Mar',
];

// Deterministic PRNG (Mulberry32) so IDs, names, and menus never drift across reloads
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// 16 unique, authentic restaurant names per concept (16 x 10 = 160 unique restaurants)
const CONCEPT_NAMES: Record<CulinaryConcept, string[]> = {
  Italiana: [
    'Osteria Bellini',
    'Cantina Dona Carmela',
    'Trattoria Casa Nostra',
    'Pasta & Vino Itaim',
    'Cantina Olímpia',
    'Ristorante Villa Fiore',
    'Tavola Vila Madalena',
    'Bottega San Marco',
    'Cantina da Nonna Lucia',
    'Osteria del Parco',
    'Massa Viva Tatuapé',
    'Trattoria Piemonte',
    'Officina della Pasta',
    'Casa Toscana Mariana',
    'Cantina Bella Osasco',
    'Osteria Vila Yara',
  ],
  Japonesa: [
    'Sushi Hanami Faria Lima',
    'Izakaya Bento Bela Vista',
    'Kuroi Izakaya',
    'Nori & Saquê Itaim',
    'Haru Sushi Vila Olímpia',
    'Omakase Kaze Jardins',
    'Tora Sushi Bar',
    'Mirai Cozinha Japonesa',
    'Ramen House Tori',
    'Aoi Sushi Moema',
    'Kibo Izakaya Tatuapé',
    'Sora Lámen & Sushi',
    'Yuki Balcão Japonês',
    'Katsu & Broth Mariana',
    'Midori Sushi Osasco',
    'Taki Izakaya Vila Yara',
  ],
  Parrilla: [
    'Corte & Brasa Faria Lima',
    'Parrilla do Bixiga',
    'Fogo de Chão Pinheiros',
    'Brasa & Fumaça',
    'Parrilla Funchal Olímpia',
    'Estância Jardins Parrilla',
    'Lenha & Corte Madalena',
    'Grelha Paulista',
    'Brasa Oriental Grill',
    'Parrilla Don Mateo',
    'Fogo Alto Tatuapé',
    'Boi na Brasa Santana',
    'Forja Parrilla Bar',
    'Parrilla da Vila',
    'Brasa Centro Osasco',
    'Churrasco & Vinho Yara',
  ],
  Hamburgueria: [
    'Brigadeiro Burger Lab',
    'Bela Smash Burger',
    'Pinheiros Craft Burger',
    'Itaim Prime Burger',
    'Olímpia Smash House',
    'Jardins Gourmet Smash',
    'Beco do Smash Madalena',
    'Paulista Burger House',
    'Liberdade Bao & Burger',
    'Moema Fire Burger',
    'Tatuapé Smash Club',
    'Santana Chapa Quente',
    'Galpão Burger Barra Funda',
    'Mariana Craft Smash',
    'Central Smash Osasco',
    'Smash & Chopp Osasco',
  ],
  'Saudável & Fit': [
    'Verde & Grão Faria Lima',
    'Bela Bowl Natural',
    'Pinheiros Fresh Kitchen',
    'Itaim Equilíbrio Grill',
    'Olímpia Fresh & Bowl',
    'Jardim Leve Bistro',
    'Alma Fresca Madalena',
    'Paulista Vita Bowl',
    'Zen Bowl Liberdade',
    'Moema Fit & Co',
    'Tatuapé Saúde na Tigela',
    'Santana Natural Grill',
    'Levante Fresh Barra',
    'Vila Verde Bowls',
    'Osasco Bowl & Grill',
    'Yara Fresh & Fit',
  ],
  Pizzaria: [
    'Forneria Faria Lima',
    'Pizzaria Treze de Maio',
    'Massa Madre Pinheiros',
    'Napoli Itaim Forneria',
    'Forneria Vila Olímpia',
    'Verace Jardins Pizza',
    'Fornalha Vila Madalena',
    'Paulista Pizza Bar',
    'Forno Liberdade',
    'Pizzaria Moema Antiga',
    'Lenha Nobre Tatuapé',
    'Santana Forno a Lenha',
    'Galpão da Pizza Barra',
    'Forno & Fermento',
    'Pizzaria do Centro Osasco',
    'Forneria Vila Yara',
  ],
  'Nordestina & Raiz': [
    'Sertão Contemporâneo FL',
    'Casa do Baião Bela Vista',
    'Cozinha de Raiz Pinheiros',
    'Nordeste Chic Itaim',
    'Baião & Brasa Olímpia',
    'Engenho Jardins',
    'Varanda do Sertão',
    'Raiz Paulista',
    'Sabor do Brasil Liberdade',
    'Quintal Nordestino Moema',
    'Estação do Baião',
    'Fogão de Barro',
    'Armazém Caipira Barra',
    'Casa Mineira & Baião',
    'Tempero da Terra Osasco',
    'Quintal Sertanejo Yara',
  ],
  Árabe: [
    'Cedro Executivo FL',
    'Esfiha & Mezze Bela Vista',
    'Beirute Moderno Pinheiros',
    'Al-Qasr Itaim',
    'Al-Noor Vila Olímpia',
    'Damasco Jardins',
    'Zatar Vila Madalena',
    'Oriente na Paulista',
    'Casa do Kibe Liberdade',
    'Mezze & Vinho Moema',
    'Sabor Libanês Tatuapé',
    'Empório Árabe Santana',
    'Mercado Levante',
    'Pita & Brasa Mariana',
    'Al-Basha Centro Osasco',
    'Cedro Grill Vila Yara',
  ],
  'Plant-Based': [
    'Botânica Kitchen FL',
    'Horta da Bela Vista',
    'Raiz Urbana Pinheiros',
    'Flora Itaim Plant-Based',
    'Horta Olímpia Botânica',
    'Atelier Verde Jardins',
    'Verde Raiz',
    'Folha & Grão Paulista',
    'Tofu & Horta Liberdade',
    'Jardim Veg Moema',
    'Semente Viva Tatuapé',
    'Quintal Vegano Santana',
    'Estufa Barra Funda',
    'Brotar Cozinha Mariana',
    'Raiz Natural Osasco',
    'Verde Vida Vila Yara',
  ],
  'Bistrô & Mar': [
    'Bistrô da Praça FL',
    'Terraço Paulista',
    'Maré & Vinho Pinheiros',
    'Bistrô Maré Itaim',
    'Bistrô Funchal & Mar',
    "Bistrô L'Étoile",
    'Atelier do Mar Madalena',
    'Mirante Mediterrâneo',
    'Bistrô do Parque',
    'Casa Tapas & Vinho',
    'Porto Tatuapé Bistrô',
    'Bistrô do Alto Santana',
    'Cais Barra Funda',
    'Vila Bistrô & Adega',
    'Bistrô Parque Osasco',
    'Vila Yara Wine Bistro',
  ],
};

interface ConceptMeta {
  cuisineLabel: string;
  imageUrl: string;
  accentTone: string;
  baseTicket: number;
  vibePool: string[];
  baseTags: string[];
}

const CONCEPT_META: Record<CulinaryConcept, ConceptMeta> = {
  Italiana: {
    cuisineLabel: 'Italiana Artesanal',
    imageUrl: IMG_ITALIAN,
    accentTone: 'from-amber-950/80 via-stone-900/45 to-transparent',
    baseTicket: 98,
    vibePool: [
      'Almoço tranquilo para conversa e boa carta de vinhos',
      'Clima acolhedor de cantina perto de casa com massas frescas',
      'Salão elegante com luz baixa e serviço atencioso',
    ],
    baseTags: ['vegetariano', 'vinhos', 'acolhedor', 'massas', 'italiana'],
  },
  Japonesa: {
    cuisineLabel: 'Japonesa & Izakaya',
    imageUrl: IMG_ASIAN,
    accentTone: 'from-zinc-950/85 via-zinc-900/45 to-transparent',
    baseTicket: 96,
    vibePool: [
      'Balcão animado de drinques e peixes frescos do dia',
      'Ambiente intimista e ágil para almoço ou date à noite',
      'Caldos artesanais e combinados autorais para dias corridos',
    ],
    baseTags: ['sem lactose', 'pescetariano', 'drinks', 'japonesa', 'date'],
  },
  Parrilla: {
    cuisineLabel: 'Parrilla & Cortes na Brasa',
    imageUrl: IMG_PARRILLA,
    accentTone: 'from-stone-950/85 via-stone-900/50 to-transparent',
    baseTicket: 145,
    vibePool: [
      'Sofisticado, luz baixa, cortes nobres e adega completa',
      'Salão espaçoso com fogo aparente ideal para celebrar',
      'Almoço executivo com grelhados rápidos e cortes selecionados',
    ],
    baseTags: ['sem glúten', 'sem lactose', 'vinhos', 'parrilla', 'alta gastronomia', 'sofisticado'],
  },
  Hamburgueria: {
    cuisineLabel: 'Hamburgueria Artesanal',
    imageUrl: IMG_BURGER,
    accentTone: 'from-stone-950/80 via-stone-900/45 to-transparent',
    baseTicket: 46,
    vibePool: [
      'Descontraído e rápido, perfeito para pós-expediente com amigos',
      'Bom custo-benefício com chapa quente e chopp gelado',
      'Clima jovem e som ambiente para matar a fome sem frescura',
    ],
    baseTags: ['econômico', 'rápido', 'happy hour', 'amigos', 'hamburguer', 'vegetariano'],
  },
  'Saudável & Fit': {
    cuisineLabel: 'Saudável & Grelhados',
    imageUrl: IMG_FRESH,
    accentTone: 'from-emerald-950/75 via-stone-900/40 to-transparent',
    baseTicket: 44,
    vibePool: [
      'Rápido, leve e excelente custo-benefício para almoço no trabalho',
      'Salão iluminado com ingredientes frescos e opções sem glúten',
      'Descomplicado e nutritivo para manter a rotina em dia',
    ],
    baseTags: ['fit', 'sem glúten', 'sem lactose', 'vegetariano', 'econômico', 'rápido'],
  },
  Pizzaria: {
    cuisineLabel: 'Pizzaria Fermentação Natural',
    imageUrl: IMG_PIZZA,
    accentTone: 'from-red-950/75 via-stone-900/45 to-transparent',
    baseTicket: 78,
    vibePool: [
      'Forno à lenha aparente, clima gostoso para casais e amigos',
      'Casual chique de bairro com massa leve de longa fermentação',
      'Noite animada com drinques italianos e pizzas individuais',
    ],
    baseTags: ['vegetariano', 'vegano', 'pizza', 'casais', 'acolhedor'],
  },
  'Nordestina & Raiz': {
    cuisineLabel: 'Brasileira & Nordestina',
    imageUrl: IMG_NORDESTINA,
    accentTone: 'from-amber-950/80 via-stone-900/45 to-transparent',
    baseTicket: 62,
    vibePool: [
      'Vibrante, porções fartas e clima caloroso para família e grupos',
      'Comida afetiva com tempero de casa e serviço simpático',
      'Almoço farto e bem servido com ótimo preço na região',
    ],
    baseTags: ['sem glúten', 'sem lactose', 'família', 'grupos', 'acolhedor', 'econômico'],
  },
  Árabe: {
    cuisineLabel: 'Árabe Contemporânea',
    imageUrl: IMG_ARABE,
    accentTone: 'from-stone-950/80 via-stone-900/45 to-transparent',
    baseTicket: 66,
    vibePool: [
      'Ágil no almoço e animado à noite com pratos para compartilhar',
      'Salão moderno, especiarias frescas e boas opções veganas',
      'Hospitalidade generosa com mezze quentinhos saindo na hora',
    ],
    baseTags: ['vegano', 'vegetariano', 'sem lactose', 'árabe', 'compartilhar', 'rápido'],
  },
  'Plant-Based': {
    cuisineLabel: 'Plant-Based & Botânica',
    imageUrl: IMG_PLANT,
    accentTone: 'from-emerald-950/75 via-stone-900/40 to-transparent',
    baseTicket: 64,
    vibePool: [
      'Jardim aberto, pet-friendly e cozinha criativa 100% vegetal',
      'Calmo, arborizado e ideal para almoço leve ou café da tarde',
      'Moderno e colorido com ingredientes orgânicos da estação',
    ],
    baseTags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose', 'pet-friendly', 'silencioso'],
  },
  'Bistrô & Mar': {
    cuisineLabel: 'Bistrô, Mar & Vinhos',
    imageUrl: IMG_BISTRO,
    accentTone: 'from-slate-950/85 via-slate-900/45 to-transparent',
    baseTicket: 175,
    vibePool: [
      'Romântico, exclusivo e silencioso com carta premiada de vinhos',
      'Vista charmosa, perfeito para almoço executivo ou celebração',
      'Alta gastronomia despretensiosa com frutos do mar frescos',
    ],
    baseTags: ['sem glúten', 'vinhos', 'romântico', 'alta gastronomia', 'exclusivo', 'executivo', 'silencioso'],
  },
};

// Region-specific pricing multiplier and context tags so Faria Lima/Jardins lean executive/upscale and Osasco/Tatuapé/Santana have great affordable gems
const REGION_PROFILE: Record<
  (typeof REGIONS)[number],
  { ticketFactor: number; extraTags: string[] }
> = {
  'Faria Lima': { ticketFactor: 1.15, extraTags: ['executivo', 'silencioso', 'reunião'] },
  'Bela Vista': { ticketFactor: 0.92, extraTags: ['acolhedor', 'delivery', 'familiar'] },
  Pinheiros: { ticketFactor: 1.05, extraTags: ['date', 'happy hour', 'moderno'] },
  'Itaim Bibi': { ticketFactor: 1.18, extraTags: ['sofisticado', 'executivo', 'vinhos'] },
  'Vila Olímpia': { ticketFactor: 1.02, extraTags: ['executivo', 'happy hour', 'rápido', 'almoço'] },
  Jardins: { ticketFactor: 1.25, extraTags: ['exclusivo', 'romântico', 'alta gastronomia'] },
  'Vila Madalena': { ticketFactor: 0.98, extraTags: ['pet-friendly', 'amigos', 'descontraído'] },
  Paulista: { ticketFactor: 1.05, extraTags: ['executivo', 'rápido', 'celebração'] },
  Liberdade: { ticketFactor: 0.85, extraTags: ['afetivo', 'econômico', 'rápido'] },
  Moema: { ticketFactor: 1.02, extraTags: ['família', 'compartilhar', 'acolhedor'] },
  Tatuapé: { ticketFactor: 0.88, extraTags: ['grupos', 'família', 'animado'] },
  Santana: { ticketFactor: 0.86, extraTags: ['família', 'porções generosas', 'econômico'] },
  'Barra Funda': { ticketFactor: 0.92, extraTags: ['moderno', 'almoço', 'amigos'] },
  'Vila Mariana': { ticketFactor: 0.92, extraTags: ['casais', 'acolhedor', 'amigos'] },
  'Centro (Osasco)': { ticketFactor: 0.78, extraTags: ['econômico', 'rápido', 'almoço'] },
  'Vila Yara (Osasco)': { ticketFactor: 0.82, extraTags: ['econômico', 'happy hour', 'amigos'] },
};

// Rich culinary building blocks per concept -> guarantees >1,000 truly unique, delicious dish names & descriptions across the 150 restaurants
interface DishTemplateBank {
  signatures: Array<{ name: string; desc: string; price: number; tags: string[] }>;
  starters: Array<{ name: string; desc: string; price: number; tags: string[] }>;
  mainBases: Array<{ label: string; tags: string[] }>;
  mainProteinsOrToppings: Array<{ label: string; desc: string; priceDelta: number; tags: string[] }>;
  mainFinishes: Array<{ label: string; desc: string; tags: string[] }>;
  desserts: Array<{ name: string; desc: string; price: number; tags: string[] }>;
  specialtyDrinks: Array<{ name: string; desc: string; price: number; tags: string[] }>;
}

const DISH_BANKS: Record<CulinaryConcept, DishTemplateBank> = {
  Italiana: {
    signatures: [
      { name: 'Risoto de Cogumelos Trufado', desc: 'Arroz arbóreo cremoso com mix de cogumelos frescos e azeite de trufa branca', price: 94, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Tagliatelle ao Ragù de Ossobuco', desc: 'Massa fresca artesanal servida com ragù de cozimento lento de 8 horas', price: 98, tags: ['sem lactose'] },
      { name: 'Lasanha à Bolonhesa da Nonna', desc: 'Camadas finas de massa fresca, molho rústico da casa e leve gratinado', price: 72, tags: ['tradicional'] },
      { name: 'Polpettone Recheado com Burrata', desc: 'Carne bovina macia recheada com burrata fresca sobre polenta cremosa', price: 89, tags: ['sem glúten'] },
      { name: 'Nhoque de Mandioquinha ao Pesto', desc: 'Massa leve artesanal com pesto de manjericão, nozes tostadas e parmesão', price: 68, tags: ['vegetariano'] },
      { name: 'Spaghetti alla Carbonara Romana', desc: 'Massa grano duro com guanciale crocante, gemas caipiras e pecorino', price: 78, tags: ['tradicional'] },
    ],
    starters: [
      { name: 'Burrata Cremosa com Tomates Confit', desc: 'Servida com pesto de manjericão, flor de sal e azeite extravirgem', price: 54, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Bruschetta Clássica no Pão Italiano', desc: 'Fatias tostadas na brasa com tomate pelati, alho assado e manjericão', price: 34, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Carpaccio de Filé com Alcaparras', desc: 'Lâminas finas de filé mignon, rúcula selvagem, limão siciliano e lascas de grana', price: 48, tags: ['sem glúten'] },
      { name: 'Arancini de Queijo Brie e Limão', desc: 'Bolinhos crocantes de risoto com aioli artesanal de ervas', price: 38, tags: ['vegetariano'] },
    ],
    mainBases: [
      { label: 'Risoto', tags: ['sem glúten'] },
      { label: 'Tagliatelle', tags: [] },
      { label: 'Pappardelle', tags: [] },
      { label: 'Ravióli Artesanal', tags: [] },
      { label: 'Nhoque Dourado', tags: [] },
      { label: 'Polenta Cremosa', tags: ['sem glúten'] },
      { label: 'Spaghetti Grano Duro', tags: [] },
      { label: 'Fettuccine Fresco', tags: [] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Camarão Rosa', desc: 'com camarões salteados no alho e vinho branco', priceDelta: 24, tags: ['pescetariano', 'sem lactose'] },
      { label: 'ao Ragù de Cordeiro', desc: 'com paleta de cordeiro desfiada no vinho tinto', priceDelta: 22, tags: ['sem lactose'] },
      { label: 'de Funghi Porcini', desc: 'com cogumelos italianos hidratados e caldo aromático', priceDelta: 14, tags: ['vegetariano', 'vegano', 'sem lactose'] },
      { label: 'ao Limão Siciliano', desc: 'com raspas frescas de limão, manteiga de garrafa e pimenta-do-reino', priceDelta: 8, tags: ['vegetariano'] },
      { label: 'de Alcachofra e Aspargos', desc: 'com corações de alcachofra grelhados e azeite de ervas', priceDelta: 12, tags: ['vegetariano', 'vegano', 'sem lactose'] },
      { label: 'com Mignon ao Poivre', desc: 'com tiras de filé mignon grelhado e molho de pimenta verde', priceDelta: 26, tags: ['sem lactose'] },
      { label: 'ao Pomodoro Basílico', desc: 'com molho de tomates San Marzano e folhas frescas de manjericão', priceDelta: 4, tags: ['vegetariano', 'vegano', 'sem lactose'] },
      { label: 'de Abóbora Cabotiá e Sálvia', desc: 'com creme aveludado de abóbora assada e folhas crocantes de sálvia', priceDelta: 8, tags: ['vegetariano'] },
    ],
    mainFinishes: [
      { label: 'e Azeite Trufado', desc: 'finalizado com toque aromático de trufa', tags: [] },
      { label: 'com Crosta de Pistache', desc: 'finalizado com pistache siciliano tostado', tags: [] },
      { label: 'ao Molho de Ervas Frescas', desc: 'com tomilho, alecrim e salsinha picada na hora', tags: [] },
      { label: 'com Tomate Confitado', desc: 'acompanhado de tomatinhos assados lentamente', tags: [] },
      { label: 'e Pangrattato Crocante', desc: 'com farofinha cítrica de ervas', tags: [] },
    ],
    desserts: [
      { name: 'Tiramisù Clássico da Casa', desc: 'Creme leve de mascarpone, café espresso recém-tirado e cacau amargo', price: 36, tags: ['vegetariano'] },
      { name: 'Cannoli Siciliano de Ricota', desc: 'Massa crocante recheada na hora com ricota doce e pistache', price: 28, tags: ['vegetariano'] },
      { name: 'Panna Cotta de Baunilha e Frutas Vermelhas', desc: 'Textura delicada com calda fresca de morango e amora', price: 30, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Sorbetto Artesanal de Limão Siciliano', desc: 'Refrescante, leve e 100% à base de fruta natural', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Torta Caprese de Chocolate 70%', desc: 'Bolo italiano úmido de amêndoas e chocolate meio amargo sem farinha', price: 34, tags: ['vegetariano', 'sem glúten'] },
    ],
    specialtyDrinks: [
      { name: 'Taça Chianti Classico DOCG', desc: 'Tinto seco italiano com acidez equilibrada para massas e trufas', price: 52, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Pinot Grigio Delle Venezie', desc: 'Branco leve, fresco e mineral para frutos do mar e risotos cítricos', price: 46, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Aperol Spritz Clássico', desc: 'Espumante brut, Aperol, água com gás e fatia de laranja Bahia', price: 36, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Soda Italiana de Limão Siciliano', desc: 'Xarope artesanal cítrico, água gaseificada e ramo de alecrim', price: 19, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Negroni Envelhecido da Casa', desc: 'Gin seco, Campari e vermute tinto com casca de laranja', price: 42, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  Japonesa: {
    signatures: [
      { name: 'Combinado do Chef 18 Peças', desc: 'Seleção diária com peixes brancos, salmão maçaricado e vieira fresca', price: 98, tags: ['pescetariano', 'sem lactose', 'sem glúten'] },
      { name: 'Shoyu Ramen Tradicional', desc: 'Caldo rico de 12 horas, macarrão artesanal, chashu suíno e ovo ajitama', price: 56, tags: ['sem lactose'] },
      { name: 'Karaage de Frango com Maionese Yuzu', desc: 'Cubos crocantes de frango marinado no saquê, gengibre e toque cítrico', price: 46, tags: ['sem lactose'] },
      { name: 'Salmão Grelhado no Missô Doce', desc: 'Posta alta caramelizada servida com gohan e brócolis tostado no gergelim', price: 82, tags: ['pescetariano', 'sem lactose', 'sem glúten'] },
      { name: 'Ususukuri de Peixe Branco com Ponzu', desc: 'Fatias translúcidas de peixe branco fresco com molho cítrico e raspas de yuzu', price: 68, tags: ['pescetariano', 'sem lactose', 'sem glúten'] },
    ],
    starters: [
      { name: 'Guioza Suína Selada na Chapa (6 un)', desc: 'Massa fina dourada com recheio suculento e molho tare da casa', price: 32, tags: ['sem lactose'] },
      { name: 'Edamame no Sal Maldon e Togarashi', desc: 'Vagens de soja cozidas no vapor com flor de sal e leve pimenta japonesa', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Sunomono de Pepino e Gergelim', desc: 'Salada refrescante agridoce com sementes de gergelim tostado', price: 22, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Tempura Crocante de Legumes', desc: 'Cenoura, abobrinha e shimeji em massa levíssima com caldo tentsuyu', price: 34, tags: ['vegano', 'vegetariano', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Sashimi', tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Donburi', tags: ['sem lactose'] },
      { label: 'Uramaki Especial', tags: ['sem lactose'] },
      { label: 'Lámen Artesanal', tags: ['sem lactose'] },
      { label: 'Teishoku', tags: ['sem lactose'] },
      { label: 'Temaki Crocante', tags: ['sem lactose'] },
      { label: 'Yakisoba na Chapa', tags: ['sem lactose'] },
      { label: 'Chirashi Bowl', tags: ['sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Salmão Maçaricado', desc: 'com toque de tarê leve e cebolinha fresca', priceDelta: 18, tags: ['pescetariano', 'sem lactose'] },
      { label: 'de Atum Bluefin', desc: 'cortado na ponta da faca com molho cítrico ponzu', priceDelta: 24, tags: ['pescetariano', 'sem lactose'] },
      { label: 'de Peixe Branco da Costa', desc: 'com flor de sal, raspas de limão cravo e azeite de gergelim', priceDelta: 16, tags: ['pescetariano', 'sem lactose'] },
      { label: 'de Camarão Empanado', desc: 'crocante por fora e macio por dentro com molho picante suave', priceDelta: 20, tags: ['pescetariano', 'sem lactose'] },
      { label: 'de Shimeji e Shiitake na Manteiga de Soja', desc: 'salteados no fogo alto com shoyu fermentado', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { label: 'de Barriga Suína Chashu', desc: 'cozida lentamente no mirin e gengibre fresco', priceDelta: 14, tags: ['sem lactose'] },
      { label: 'de Frango Teriyaki', desc: 'glaceado na chapa com gergelim torrado', priceDelta: 10, tags: ['sem lactose'] },
      { label: 'de Tofu Dourado e Legumes', desc: 'servido com molho de gengibre e cebolinha', priceDelta: 4, tags: ['vegano', 'vegetariano', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'com Yuzu e Gengibre', desc: 'notas cítricas que limpam o paladar', tags: [] },
      { label: 'ao Óleo de Gergelim Tostado', desc: 'aroma amendoado e finalização na chapa', tags: [] },
      { label: 'com Raspas de Limão Taiti', desc: 'frescor equilibrado a cada garfada', tags: [] },
      { label: 'e Crocante de Alho-Poró', desc: 'textura leve por cima do preparo', tags: [] },
      { label: 'com Nori Tostado na Hora', desc: 'alga crocante servida à mesa', tags: [] },
    ],
    desserts: [
      { name: 'Choux Cream de Matcha', desc: 'Massa leve recheada com creme gelado de chá verde japonês', price: 28, tags: ['vegetariano'] },
      { name: 'Mochi Gelado de Morango', desc: 'Bolinho macio de arroz glutinoso com recheio cremoso de morango', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Cheesecake Japonês Aerado', desc: 'Fatia leve e fofinha servida com calda de frutas vermelhas', price: 32, tags: ['vegetariano'] },
      { name: 'Sorvete de Gergelim Preto', desc: 'Sabor intenso e cremoso com tuile crocante', price: 26, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Mochi de Yuzu e Melão', desc: 'Doçura delicada e refrescante de inspiração oriental', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Highball de Yuzu e Gengibre', desc: 'Uísque japonês, água com gás e toque cítrico; limpa o paladar', price: 39, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Chá Gelado de Pêssego e Jasmim', desc: 'Infusão natural refrescante levemente adocicada', price: 17, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Dose de Saquê Junmai Gelado', desc: 'Notas florais e final seco, perfeito para peixes brancos', price: 36, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Cerveja Lager Japonesa Long Neck', desc: 'Seca, leve e super gelada para acompanhar frituras e lámen', price: 22, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Soda Artesanal de Lichia e Hortelã', desc: 'Refrescante e aromática sem álcool', price: 19, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  Parrilla: {
    signatures: [
      { name: 'Ancho Angus 350g na Parrilla', desc: 'Corte marmorizado selado na brasa com flor de sal e legumes assados', price: 148, tags: ['sem glúten', 'sem lactose'] },
      { name: 'Polvo Grelhado com Páprica Defumada', desc: 'Tentáculos macios na brasa com batatas ao murro e azeite de ervas', price: 136, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Chorizo Dry Aged 320g', desc: 'Maturação controlada com chimichurri artesanal e farofa na manteiga de garrafa', price: 142, tags: ['sem glúten'] },
      { name: 'Costela Bovina 12 Horas na Lenha', desc: 'Desmanchando no garfo, servida com mandioca dourada e vinagrete', price: 128, tags: ['sem glúten', 'sem lactose'] },
      { name: 'Fraldinha Especial na Brasa', desc: 'Suculenta e selada em alta temperatura com chimichurri fresco', price: 112, tags: ['sem glúten', 'sem lactose'] },
    ],
    starters: [
      { name: 'Provoleta na Brasa com Orégano', desc: 'Queijo provolone derretido com casquinha dourada e chimichurri', price: 42, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Empanada Porteña de Carne (2 un)', desc: 'Assadas no forno a lenha com carne cortada na faca', price: 32, tags: ['sem lactose'] },
      { name: 'Linguiça Artesanal de Parrilla', desc: 'Servida fatiada com limão cravo e pão de fermentação natural', price: 38, tags: ['sem lactose'] },
      { name: 'Legumes Tostados na Brasa', desc: 'Berinjela, abobrinha, pimentão e cebola roxa no azeite de alecrim', price: 36, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Bife de Chorizo', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Bife Ancho', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Assado de Tira', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Picanha na Brasa', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Galeto Desossado na Lenha', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Prime Rib', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Salmão na Prancha de Cedro', tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Couve-Flor Inteira na Brasa', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'com Batatas ao Murro', desc: 'acompanhado de batatas rústicas com alecrim e alho confit', priceDelta: 12, tags: [] },
      { label: 'com Arroz Biro-Biro', desc: 'servido com arroz soltinho, batata palha artesanal e cheiro-verde', priceDelta: 14, tags: [] },
      { label: 'com Farofa de Panko e Castanhas', desc: 'toque crocante e manteiga de ervas', priceDelta: 10, tags: [] },
      { label: 'com Legumes Grelhados', desc: 'abóbora, cenoura baby e aspargos direto da parrilla', priceDelta: 10, tags: ['sem glúten', 'sem lactose'] },
      { label: 'com Purê de Mandioquinha', desc: 'cremoso com toque de azeite extravirgem', priceDelta: 12, tags: ['sem glúten'] },
      { label: 'com Salada de Rúcula e Parmesão', desc: 'frescor equilibrado com limão siciliano', priceDelta: 8, tags: ['sem glúten'] },
      { label: 'com Mandioca Dourada', desc: 'crocante por fora e macia por dentro', priceDelta: 8, tags: ['sem glúten', 'sem lactose'] },
      { label: 'com Milho Tostado na Brasa', desc: 'finalizado com páprica doce e manteiga de garrafa', priceDelta: 8, tags: ['sem glúten'] },
    ],
    mainFinishes: [
      { label: 'e Chimichurri da Casa', desc: 'molho tradicional de ervas frescas', tags: [] },
      { label: 'na Flor de Sal', desc: 'realçando o sabor natural da brasa', tags: [] },
      { label: 'ao Molho Criollo', desc: 'vinagrete fresco de pimentões e cebola roxa', tags: [] },
      { label: 'com Alho Assado Inteiro', desc: 'doce e cremoso direto do fogo', tags: [] },
      { label: 'e Azeite Defumado', desc: 'notas sutis de lenha frutífera', tags: [] },
    ],
    desserts: [
      { name: 'Panqueca de Doce de Leite Uruguaio', desc: 'Massa fina caramelizada na brasa com sorvete de baunilha', price: 42, tags: ['vegetariano'] },
      { name: 'Pudim de Leite Condensado na Brasa', desc: 'Cremoso com calda de caramelo âmbar sem furinhos', price: 30, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Abacaxi Assado na Parrilla com Canela', desc: 'Caramelizado no açúcar mascavo com raspas de limão e hortelã', price: 26, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Flan de Doce de Leite com Flor de Sal', desc: 'Clássico porteño suave e equilibrado', price: 32, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Sorvete Artesanal de Chocolate Belga', desc: 'Duas bolas cremosas com calda quente', price: 28, tags: ['vegetariano', 'sem glúten'] },
    ],
    specialtyDrinks: [
      { name: 'Taça Malbec Reserva Mendoza', desc: 'Encorpado com notas de ameixa e carvalho; perfeito para brasa', price: 58, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Cabernet Sauvignon Chileno', desc: 'Taninos firmes e especiarias suaves para cortes marmorizados', price: 54, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Chopp Pilsen Puro Malte 400ml', desc: 'Creme denso e refrescância impecável', price: 21, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Gin Tônica com Zimbro e Limão Cravo', desc: 'Seco, aromático e refrescante', price: 38, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Clericot Individual de Frutas Frescas', desc: 'Vinho branco gelado com frutas da estação', price: 42, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  Hamburgueria: {
    signatures: [
      { name: 'Double Smash Bacon Cheddar', desc: 'Dois discos de 90g prensados, cheddar inglês, bacon crocante e pão brioche', price: 38, tags: ['tradicional'] },
      { name: 'Burger da Casa na Brasa 180g', desc: 'Blend bovino grelhado, queijo prato derretido, picles e maionese defumada', price: 42, tags: ['tradicional'] },
      { name: 'Crispy Chicken Honey Mustard', desc: 'Sobrecoxa empanada super crocante, coleslaw fresco e mel com mostarda', price: 36, tags: ['sem lactose'] },
      { name: 'Veggie Cogumelo & Cheddar', desc: 'Burger artesanal de cogumelos e grão-de-bico, rúcula e cebola caramelizada', price: 38, tags: ['vegetariano'] },
      { name: 'Smash Trufado com Queijo Emmental', desc: 'Carne prensada com crostinha, maionese de trufa e cebola crispy', price: 44, tags: ['tradicional'] },
    ],
    starters: [
      { name: 'Batata Frita Crinkle com Páprica', desc: 'Porção crocante servida com maionese verde da casa', price: 22, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Onion Rings Empanadas na Cerveja', desc: 'Anéis de cebola dourados com molho barbecue artesanal', price: 26, tags: ['vegetariano', 'sem lactose'] },
      { name: 'Fritas com Cheddar e Bacon', desc: 'Cobertura generosa de creme de cheddar e farofa de bacon', price: 32, tags: ['sem glúten'] },
      { name: 'Nuggets Artesanais de Frango (8 un)', desc: 'Peito de frango temperado na hora com ketchup de goiabada', price: 28, tags: ['sem lactose'] },
    ],
    mainBases: [
      { label: 'Smash Burger', tags: [] },
      { label: 'Double Smash', tags: [] },
      { label: 'Burger na Brasa', tags: [] },
      { label: 'Chicken Burger', tags: [] },
      { label: 'Veggie Burger', tags: ['vegetariano'] },
      { label: 'Cheese Salada Clássico', tags: [] },
      { label: 'Triple Smash', tags: [] },
      { label: 'Melt no Pão Australiano', tags: [] },
    ],
    mainProteinsOrToppings: [
      { label: 'com Cheddar Inglês', desc: 'derretido na chapa e pão selado na manteiga', priceDelta: 4, tags: [] },
      { label: 'com Queijo Gorgonzola e Cebola Roxa', desc: 'contraste marcante e salada crocante', priceDelta: 8, tags: [] },
      { label: 'com Bacon Defumado', desc: 'fatias crocantes curadas artesanalmente', priceDelta: 7, tags: [] },
      { label: 'com Queijo Prato e Picles', desc: 'clássico equilibrado de lanchonete paulistana', priceDelta: 2, tags: [] },
      { label: 'com Jalapeño e Barbecue', desc: 'picância leve e toque agridoce defumado', priceDelta: 6, tags: [] },
      { label: 'com Cogumelos Salteados', desc: 'paris frescos no shoyu e alho', priceDelta: 8, tags: ['vegetariano'] },
      { label: 'com Queijo Minas Padrão', desc: 'derretimento suave com tomate caqui', priceDelta: 5, tags: [] },
      { label: 'Plant-Based com Alface e Tomate', desc: 'hambúrguer vegetal suculento no pão vegano', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'e Maionese Verde', desc: 'receita fresca de ervas da casa', tags: [] },
      { label: 'com Cebola Caramelizada', desc: 'cozida lentamente no açúcar mascavo', tags: [] },
      { label: 'e Molho Especial da Casa', desc: 'cremoso com toque levemente adocicado', tags: [] },
      { label: 'no Pão Brioche Selado', desc: 'macio e levemente tostado', tags: [] },
      { label: 'com Alho Tostado', desc: 'maionese artesanal de alho assado', tags: [] },
    ],
    desserts: [
      { name: 'Brownie Quente com Sorvete de Creme', desc: 'Chocolate meio amargo denso com calda quente de cacau', price: 24, tags: ['vegetariano'] },
      { name: 'Milkshake Clássico de Ovomaltine', desc: 'Cremoso e bem gelado com crocante por cima', price: 26, tags: ['vegetariano'] },
      { name: 'Cookie Recheado de Nutella', desc: 'Assado na hora com borda crocante e centro macio', price: 19, tags: ['vegetariano'] },
      { name: 'Picolé Artesanal de Frutas Vermelhas', desc: 'Feito com fruta pura, leve e refrescante', price: 16, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Banoffee no Pote', desc: 'Base de biscoito, doce de leite, banana fresca e chantilly leve', price: 22, tags: ['vegetariano'] },
    ],
    specialtyDrinks: [
      { name: 'Chopp IPA Artesanal 473ml', desc: 'Amargor equilibrado e aroma cítrico; realça o sabor da brasa', price: 24, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Chopp Pilsen Gelado 400ml', desc: 'Leve, refrescante e fácil de beber', price: 18, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Pink Lemonade da Casa', desc: 'Limão tahiti espremido na hora com hibisco e hortelã', price: 16, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Soda Artesanal de Gengibre e Limão', desc: 'Refrescante com leve picância natural', price: 17, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Long Neck Witbier Cítrica', desc: 'Cerveja de trigo com casca de laranja e coentro', price: 22, tags: ['alcoólico', 'vegano', 'sem lactose'] },
    ],
  },
  'Saudável & Fit': {
    signatures: [
      { name: 'Bowl Executivo de Frango Grelhado', desc: 'Arroz integral, peito de frango na chapa, abóbora assada e molho tahine', price: 38, tags: ['fit', 'sem glúten', 'sem lactose'] },
      { name: 'Filé de Tilápia com Purê de Batata-Doce', desc: 'Peixe grelhado nas ervas cítricas com salada verde crocante', price: 42, tags: ['fit', 'pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Poke Fresh de Salmão e Manga', desc: 'Base de arroz gohan ou mix de folhas, salmão fresco, abacate e gergelim', price: 49, tags: ['fit', 'pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Bowl Proteico Vegano de Quinoa', desc: 'Quinoa tricolor, grão-de-bico crocante, tofu grelhado e abobrinha', price: 39, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Saint Peter com Legumes no Vapor', desc: 'Filé leve com brócolis, cenoura e azeite de limão siciliano', price: 44, tags: ['fit', 'pescetariano', 'sem glúten', 'sem lactose'] },
    ],
    starters: [
      { name: 'Creme de Abóbora com Gengibre', desc: 'Aveludado e leve com sementes de abóbora tostadas', price: 22, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Salada Caprese Funcional', desc: 'Mix orgânico, tomate sweet, castanhas e pesto leve', price: 26, tags: ['fit', 'vegetariano', 'sem glúten'] },
      { name: 'Chips de Batata-Doce Assados', desc: 'Crocantes com alecrim e pasta de homus', price: 20, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Guacamole Fresca com Palitos de Cenoura', desc: 'Abacate amassado na hora com limão e coentro', price: 24, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Bowl Fit', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Prato Grelhado', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Salada Completa', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Wrap Integral', tags: ['fit', 'sem lactose'] },
      { label: 'Poke Fresco', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Combinado Low Carb', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Tigela Funcional', tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'Executivo Leve', tags: ['fit', 'sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Frango às Ervas', desc: 'peito suculento grelhado com alecrim e limão', priceDelta: 2, tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'de Salmão Selado', desc: 'rico em ômega 3 com gergelim torrado', priceDelta: 14, tags: ['fit', 'pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Tilápia Cítrica', desc: 'filé branco leve grelhado na chapa quente', priceDelta: 6, tags: ['fit', 'pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Patinho Desfiado', desc: 'carne magra cozida lentamente com tomate fresco', priceDelta: 8, tags: ['fit', 'sem glúten', 'sem lactose'] },
      { label: 'de Tofu Tostado', desc: 'marinado no gengibre e cúrcuma natural', priceDelta: 0, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Falafel Assado', desc: 'bolinhos leves de grão-de-bico e ervas frescas', priceDelta: 2, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Ovos Caipiras e Avocado', desc: 'combinação proteica cremosa e equilibrada', priceDelta: 2, tags: ['fit', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Cogumelos Grelhados', desc: 'paris e shimeji no azeite extravirgem', priceDelta: 6, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'com Purê de Batata-Doce', desc: 'carboidrato leve e cremoso', tags: [] },
      { label: 'com Arroz 7 Grãos', desc: 'soltinho com cenoura e salsinha', tags: [] },
      { label: 'com Mix de Folhas e Tahine', desc: 'molho cremoso de gergelim', tags: [] },
      { label: 'com Abóbora Cabotiá Assada', desc: 'caramelizada naturalmente no forno', tags: [] },
      { label: 'com Quinoa e Castanhas', desc: 'crocância nutritiva e leve', tags: [] },
    ],
    desserts: [
      { name: 'Mousse de Cacau 70% com Chia', desc: 'Sem açúcar refinado, base cremosa de abacate e cacau puro', price: 18, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Salada de Frutas da Estação com Granola', desc: 'Manga, morango, melão e granola crocante sem glúten', price: 16, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Torta Fit de Limão com Base de Amêndoas', desc: 'Doçura equilibrada e textura aerada', price: 22, tags: ['fit', 'vegetariano', 'sem glúten'] },
      { name: 'Chia Pudding de Coco e Manga', desc: 'Leite de coco artesanal com calda natural de manga', price: 19, tags: ['fit', 'vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Suco Verde Energético (400ml)', desc: 'Abacaxi, couve, gengibre e hortelã batidos na hora', price: 15, tags: ['sem álcool', 'fit', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Kombucha Artesanal de Hibisco', desc: 'Fermentado natural refrescante com notas florais', price: 19, tags: ['sem álcool', 'fit', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Chá Mate Gelado com Limão Siciliano', desc: 'Infusão natural sem conservantes', price: 13, tags: ['sem álcool', 'fit', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Água de Coco Natural 350ml', desc: 'Gelada e hidratante, direto do coco verde', price: 14, tags: ['sem álcool', 'fit', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Shot Imunidade (Limão, Cúrcuma e Própolis)', desc: 'Refrescante para acompanhar o almoço leve', price: 12, tags: ['sem álcool', 'fit', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  Pizzaria: {
    signatures: [
      { name: 'Pizza Margherita Verace (Individual)', desc: 'Massa 48h de fermentação, tomate pelati, fior di latte e manjericão', price: 58, tags: ['vegetariano'] },
      { name: 'Pizza Diavola com Mel Picante', desc: 'Salame picante artesanal, mozzarella fresca e fio de mel de florada silvestre', price: 68, tags: ['tradicional'] },
      { name: 'Pizza Marinara Vegana Trufada', desc: 'Molho de tomate italiano, cogumelos assados, alho laminado e orégano fresco', price: 62, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Pizza Carbonara no Forno a Lenha', desc: 'Creme de pecorino, guanciale crocante e pimenta-do-reino moída na hora', price: 72, tags: ['tradicional'] },
      { name: 'Pizza Burrata & Parma', desc: 'Presunto cru curado, burrata inteira fresca e rúcula selvagem', price: 78, tags: ['tradicional'] },
    ],
    starters: [
      { name: 'Corniccione com Alecrim e Sal Grosso', desc: 'Massa de fermentação natural assada na lenha com azeite extravirgem', price: 28, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Focaccia Quentinha de Tomate Cereja', desc: 'Alta, aerada e finalizada com flor de sal', price: 30, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Polpette ao Sugo no Forno a Lenha', desc: 'Almôndegas macias servidas com pão italiano tostado', price: 42, tags: ['sem lactose'] },
      { name: 'Burrata com Pesto de Manjericão', desc: 'Servida gelada para contrastar com a massa quente', price: 52, tags: ['vegetariano', 'sem glúten'] },
    ],
    mainBases: [
      { label: 'Pizza Individual', tags: [] },
      { label: 'Pizza Napoletana', tags: [] },
      { label: 'Pizza Romana Fina', tags: [] },
      { label: 'Calzone Assado na Lenha', tags: [] },
      { label: 'Pizza Massa Integral', tags: [] },
      { label: 'Pizza Branca', tags: [] },
      { label: 'Pizza da Casa', tags: [] },
      { label: 'Pizza Artesanal', tags: [] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Calabresa Artesanal', desc: 'fatiada fina com cebola roxa marinada', priceDelta: 6, tags: ['sem lactose'] },
      { label: 'de Quatro Queijos Italianos', desc: 'fior di latte, gorgonzola, parmesão e fontina', priceDelta: 10, tags: ['vegetariano'] },
      { label: 'de Abobrinha e Queijo de Cabra', desc: 'lâminas grelhadas com raspas de limão siciliano', priceDelta: 10, tags: ['vegetariano'] },
      { label: 'de Pepperoni Crocante', desc: 'bordas douradas e molho pelati', priceDelta: 12, tags: [] },
      { label: 'de Cogumelos e Tomilho', desc: 'mix de shiitake e paris assados na lenha', priceDelta: 12, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { label: 'de Portuguesa Clássica', desc: 'presunto royale, ovos caipiras, azeitonas pretas e cebola', priceDelta: 8, tags: [] },
      { label: 'de Tomate Seco e Rúcula', desc: 'folhas frescas colocadas ao sair do forno', priceDelta: 6, tags: ['vegetariano'] },
      { label: 'de Frango Caipira com Catupiry', desc: 'desfiado na casa com toque de salsinha', priceDelta: 8, tags: [] },
    ],
    mainFinishes: [
      { label: 'com Borda Aerada', desc: 'fermentação natural de 48 horas', tags: [] },
      { label: 'e Azeite de Ervas', desc: 'infusionado com alecrim e alho', tags: [] },
      { label: 'com Manjericão Fresco', desc: 'folhas colhidas na hora', tags: [] },
      { label: 'e Pimenta Calabresa Suave', desc: 'toque leve de calor', tags: [] },
      { label: 'com Mel Artesanal', desc: 'contraste agridoce especial', tags: [] },
    ],
    desserts: [
      { name: 'Pizza Doce de Chocolate 70% e Avelã', desc: 'Disco individual crocante com chocolate belga e avelãs tostadas', price: 42, tags: ['vegetariano', 'sem lactose'] },
      { name: 'Tiramisù da Forneria', desc: 'Creme suave de mascarpone com café espresso', price: 32, tags: ['vegetariano'] },
      { name: 'Calzone Doce de Banana e Canela', desc: 'Recheado com banana assada e doce de leite cremoso', price: 36, tags: ['vegetariano'] },
      { name: 'Sorbet de Morango com Manjericão', desc: 'Leve, fresco e sem ingredientes de origem animal', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Aperol Spritz Clássico', desc: 'Espumante brut, Aperol, água com gás e fatia de laranja', price: 34, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Primitivo di Puglia', desc: 'Tinto macio e frutado que abraça o tomate pelati', price: 48, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Chopp Lager Artesanal 400ml', desc: 'Fresco e leve para acompanhar massa de fermentação natural', price: 20, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Soda Italiana de Maçã Verde', desc: 'Refrescante com toque ácido na medida', price: 18, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Negroni Sbagliato', desc: 'Versão leve com espumante brut, Campari e vermute', price: 38, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  'Nordestina & Raiz': {
    signatures: [
      { name: 'Baião de Dois com Carne de Sol na Nata', desc: 'Arroz, feijão-fradinho, queijo coalho tostado e mandioca cozida', price: 58, tags: ['sem glúten'] },
      { name: 'Feijão Tropeiro com Costelinha Suína', desc: 'Costelinha assada lentamente, couve refogada, torresmo e ovo caipira', price: 62, tags: ['sem glúten', 'sem lactose'] },
      { name: 'Escondidinho de Carne Seca Cremoso', desc: 'Purê de macaxeira gratinado com carne seca desfiada e cebola roxa', price: 54, tags: ['sem glúten'] },
      { name: 'Moqueca Baiana de Peixe Branco', desc: 'Cozida no leite de coco fresco, dendê suave, arroz soltinho e pirão', price: 76, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Galinhada Caipira com Pequi Suave', desc: 'Arroz dourado no açafrão-da-terra, frango macio e quiabo grelhado', price: 52, tags: ['sem glúten', 'sem lactose'] },
    ],
    starters: [
      { name: 'Dadinho de Tapioca com Geleia de Pimenta', desc: 'Crocantes por fora e macios por dentro com queijo coalho', price: 30, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Bolinho de Macaxeira com Carne Seca (6 un)', desc: 'Fritos na hora com casquinha sequinha', price: 32, tags: ['sem glúten', 'sem lactose'] },
      { name: 'Queijo Coalho na Brasa com Mel de Engenho', desc: 'Tostado no ponto certo com toque de orégano', price: 26, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Mandioca Frita Sequinhha na Manteiga', desc: 'Porção generosa para compartilhar na mesa', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Baião de Dois', tags: ['sem glúten'] },
      { label: 'Prato Mineiro', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Escondidinho', tags: ['sem glúten'] },
      { label: 'Arrumadinho', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Picadinho Brasileiro', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Moqueca da Casa', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Virado Brasileiro', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Cozido Nordestino', tags: ['sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Carne de Sol Acebolada', desc: 'curada artesanalmente e selada na manteiga de garrafa', priceDelta: 12, tags: ['sem glúten'] },
      { label: 'de Costelinha ao Molho de Goiabada', desc: 'assada por horas até soltar do osso', priceDelta: 10, tags: ['sem glúten', 'sem lactose'] },
      { label: 'de Frango Caipira com Quiabo', desc: 'temperado com alho, cheiro-verde e colorau natural', priceDelta: 4, tags: ['sem glúten', 'sem lactose'] },
      { label: 'de Camarão no Leite de Coco', desc: 'com pimentões coloridos e coentro fresco', priceDelta: 18, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Banana-da-Terra e Palmito', desc: 'opção vegetal rica e aromática', priceDelta: 4, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Cupim Desmanchando', desc: 'servido com mandioca cozida e farofa amarela', priceDelta: 14, tags: ['sem glúten', 'sem lactose'] },
      { label: 'de Queijo Coalho e Legumes', desc: 'grelhados na chapa com ervas frescas', priceDelta: 2, tags: ['vegetariano', 'sem glúten'] },
      { label: 'de Peixe Robalo na Telha', desc: 'com tomates assados e farofa de dendê leve', priceDelta: 18, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'com Farofa Crocante', desc: 'feita na hora com cebola dourada', tags: [] },
      { label: 'e Vinagrete de Feijão Fradinho', desc: 'refrescante com toque de coentro', tags: [] },
      { label: 'com Mandioca Cozida', desc: 'macia com salsinha fresca', tags: [] },
      { label: 'e Couve na Manteiga', desc: 'cortada fininha e refogada no alho', tags: [] },
      { label: 'com Pirão Quentinho', desc: 'feito no próprio caldo do preparo', tags: [] },
    ],
    desserts: [
      { name: 'Cartola Pernambucana', desc: 'Banana dourada na manteiga de garrafa, queijo coalho e canela', price: 24, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Pudim de Leite com Calda de Café', desc: 'Textura lisa com caramelo infusionado em café coado', price: 22, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Cocada Cremosa de Forno', desc: 'Servida morna com coco fresco ralado grosso', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Romeu e Julieta Quente', desc: 'Goiabada cascão derretida com queijo minas meia cura', price: 22, tags: ['vegetariano', 'sem glúten'] },
    ],
    specialtyDrinks: [
      { name: 'Caipirinha de Caju com Limão Cravo', desc: 'Cachaça de alambique, caju fresco macerado e gelo', price: 29, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Limonada Suíça com Rapadura', desc: 'Limão tahiti batido na hora com raspas de rapadura orgânica', price: 16, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Cerveja Original 600ml Bem Gelada', desc: 'Clássica de boteco servida no ponto certo', price: 22, tags: ['alcoólico', 'vegano', 'sem lactose'] },
      { name: 'Suco Natural de Cajá (400ml)', desc: 'Polpa fresca do Nordeste, refrescante e cítrico', price: 17, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Batida Cremosa de Maracujá', desc: 'Cachaça suave e fruta fresca', price: 28, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  Árabe: {
    signatures: [
      { name: 'Combinado Mezze e Kafta na Brasa', desc: 'Homus, babaganoush, tabule, pão pita quentinho e kafta de cordeiro', price: 68, tags: ['sem lactose'] },
      { name: 'Kibe Cru Especial da Casa', desc: 'Carne fresca moída na hora com trigo fino, hortelã, cebola e azeite', price: 56, tags: ['sem lactose'] },
      { name: 'Arroz com Lentilhas e Cordeiro Assado', desc: 'Mjadra com cebola bem dourada e paleta desfiada nas 7 especiarias', price: 74, tags: ['sem glúten', 'sem lactose'] },
      { name: 'Prato Vegano Levante', desc: 'Falafel crocante, homus cremoso, tabule de salsinha e charutinho de folha de uva', price: 58, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Michui de Filé Mignon no Espeto', desc: 'Cubos macios grelhados no carvão com arroz sírio e coalhada seca', price: 78, tags: ['sem glúten'] },
    ],
    starters: [
      { name: 'Trio de Pastas com Pão Pita', desc: 'Homus tahine, babaganoush defumado e coalhada seca com azeite', price: 38, tags: ['vegetariano'] },
      { name: 'Esfiha Aberta Artesanal (3 un)', desc: 'Massa fininha assada na hora: carne, queijo ou zatar', price: 28, tags: ['tradicional'] },
      { name: 'Porção de Falafel Crocante (6 un)', desc: 'Bolinhos de grão-de-bico e ervas com molho tarator de tahine', price: 30, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Tabule Fresco de Salsinha e Hortelã', desc: 'Tomate picadinho, limão fresco e azeite extravirgem', price: 26, tags: ['vegano', 'vegetariano', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Prato Executivo Árabe', tags: ['sem lactose'] },
      { label: 'Kafta na Brasa', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Shawarma no Prato', tags: ['sem lactose'] },
      { label: 'Combinado Mezze', tags: ['sem lactose'] },
      { label: 'Charuto de Folha de Uva', tags: ['sem glúten', 'sem lactose'] },
      { label: 'Kibe Assado Recheado', tags: ['sem lactose'] },
      { label: 'Arroz Sírio Completo', tags: ['sem lactose'] },
      { label: 'Michui no Carvão', tags: ['sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Cordeiro nas 7 Especiarias', desc: 'aromatizado com canela, pimenta síria e cardamomo', priceDelta: 16, tags: ['sem lactose'] },
      { label: 'de Frango Marinado no Limão', desc: 'grelhado na brasa com alho assado', priceDelta: 6, tags: ['sem lactose'] },
      { label: 'de Carne Bovina e Snoubar', desc: 'com pinholes tostados e cebola dourada', priceDelta: 12, tags: ['sem lactose'] },
      { label: 'de Falafel e Homus', desc: 'crocante por fora com pasta aveludada de grão-de-bico', priceDelta: 2, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { label: 'de Berinjela Recheada', desc: 'assada no molho de romã e nozes', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'com Coalhada Seca e Zatar', desc: 'cremosa com ervas árabes e azeite', priceDelta: 4, tags: ['vegetariano'] },
      { label: 'com Babaganoush Defumado', desc: 'pasta de berinjela na brasa com tahine', priceDelta: 4, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Abobrinha Recheada', desc: 'cozida lentamente no molho leve de tomate e hortelã', priceDelta: 6, tags: ['sem glúten', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'com Mjadra e Cebola Crispy', desc: 'arroz com lentilhas bem temperado', tags: [] },
      { label: 'e Pão Pita Quentinho', desc: 'assado na hora em forno de pedra', tags: [] },
      { label: 'com Melaço de Romã', desc: 'toque agridoce autêntico', tags: [] },
      { label: 'e Salada Fatouche', desc: 'folhas crocantes, rabanete e sumac', tags: [] },
      { label: 'com Molho Tarator', desc: 'tahine cítrico de limão', tags: [] },
    ],
    desserts: [
      { name: 'Baklava de Pistache e Água de Flor', desc: 'Massa folhada crocante com pistache torrado e calda aromática', price: 28, tags: ['vegetariano', 'sem lactose'] },
      { name: 'Malabie com Calda de Damasco', desc: 'Manjar árabe delicado perfumado com água de flor de laranjeira', price: 24, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Ninho de Nozes com Mel', desc: 'Fios crocantes de massa kataifi recheados com nozes', price: 26, tags: ['vegetariano', 'sem lactose'] },
      { name: 'Tâmaras Recheadas com Pasta de Amêndoas', desc: 'Doçura natural sem açúcar refinado', price: 22, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Limonada com Hortelã e Água de Rosas', desc: 'Clássico refrescante árabe; equilibra perfeitamente especiarias', price: 18, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Chá de Hortelã Fresca Gelado', desc: 'Leve, aromático e super digestivo', price: 15, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Dose de Arak com Gelo e Água', desc: 'Destilado tradicional de anis servido bem gelado', price: 32, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Vinho Tinto Libanês / Syrah', desc: 'Notas de especiarias que acompanham kafta e cordeiro', price: 48, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Soda de Romã e Cardamomo', desc: 'Refrescante e levemente adocicada sem álcool', price: 19, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  'Plant-Based': {
    signatures: [
      { name: 'Moqueca de Banana-da-Terra e Palmito', desc: 'Leite de coco artesanal, dendê suave, arroz de coco e farofa crocante', price: 58, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Cogumelos na Brasa com Purê de Baroa', desc: 'Eryngui e portobello glaceados no missô sobre mousseline cremosa', price: 62, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Lasanha de Berinjela e Ricota de Castanha', desc: 'Molho de tomate assado, creme artesanal de caju e manjericão fresco', price: 56, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Curry Tailandês de Grão-de-Bico e Manga', desc: 'Leite de coco, curry amarelo suave, arroz jasmim e castanha de caju', price: 54, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Risoto de Beterraba com Queijo de Amêndoas', desc: 'Arroz arbóreo vibrante finalizado com crocante de sementes', price: 59, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    starters: [
      { name: 'Carpaccio de Abobrinha com Pesto de Castanha', desc: 'Lâminas frescas, limão siciliano e brotos orgânicos', price: 28, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Croquete de Jaca Verde Desfiada (4 un)', desc: 'Crocante por fora e bem temperado com maionese de cúrcuma', price: 32, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Homus de Beterraba com Pão de Fermentação', desc: 'Cremoso, colorido e servido com azeite de ervas', price: 29, tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { name: 'Dadinho de Tapioca Vegano com Melado', desc: 'Feito com queijo vegetal de castanha-de-caju', price: 30, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Moqueca Vegetal', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Risoto Botânico', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Curry Cremoso', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Nhoque Vegano', tags: ['vegano', 'vegetariano', 'sem lactose'] },
      { label: 'Bowl da Horta', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Tacos de Milho', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Estrogonofe Plant-Based', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Assado de Raízes', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'de Cogumelos Portobello', desc: 'salteados no azeite de ervas e tomilho', priceDelta: 8, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Palmito Pupunha', desc: 'assado na brasa com manteiga vegetal de sálvia', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Tofu Orgânico Defumado', desc: 'dourado na chapa com molho de gengibre', priceDelta: 4, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Grão-de-Bico e Espinafre', desc: 'rico em proteínas vegetais e especiarias suaves', priceDelta: 2, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Abóbora Cabotiá e Leite de Coco', desc: 'cremoso com toque de capim-santo', priceDelta: 4, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Jaca Desfiada na Brasa', desc: 'textura macia com páprica defumada', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Lentilha Beluga e Cenoura', desc: 'cozimento lento com ervas da horta', priceDelta: 2, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'de Berinjela Glaceada no Missô', desc: 'caramelizada e super aromática', priceDelta: 6, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'com Farofa de Castanha-do-Pará', desc: 'crocante e brasileira', tags: [] },
      { label: 'e Arroz de Coco', desc: 'soltinho e perfumado', tags: [] },
      { label: 'com Pesto de Coentro', desc: 'fresco e vibrante', tags: [] },
      { label: 'e Brotos Orgânicos', desc: 'colhidos no dia', tags: [] },
      { label: 'com Creme de Caju Cítrico', desc: 'aveludado e sem lactose', tags: [] },
    ],
    desserts: [
      { name: 'Torta Cremosa de Cupuaçu', desc: 'Base de castanha-do-pará com creme aerado de cupuaçu', price: 26, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Mousse de Chocolate 70% com Flor de Sal', desc: 'Intensa, aveludada e 100% vegetal', price: 24, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Cheesecake Vegano de Frutas Vermelhas', desc: 'Creme de castanha-de-caju com calda rústica de amoras', price: 28, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Crumble Quente de Maçã com Canela', desc: 'Aveia crocante servida com sorvete vegano de baunilha', price: 25, tags: ['vegano', 'vegetariano', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Kombucha Artesanal de Hibisco e Cravo', desc: 'Fermentado natural levemente gaseificado', price: 19, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Mocktail Botânico de Pepino e Hortelã', desc: 'Refrescante com água tônica artesanal e limão siciliano', price: 22, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Suco Prensado de Melancia com Gengibre', desc: 'Natural, gelado e sem açúcar adicionado', price: 16, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Vinho Orgânico Biodinâmico', desc: 'Produção natural, leve e gastronômico', price: 46, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Gin Botânico com Capim-Santo', desc: 'Aromático e fresco para o fim de tarde', price: 36, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
  'Bistrô & Mar': {
    signatures: [
      { name: 'Magret de Canard ao Molho de Frutas Vermelhas', desc: 'Peito de pato ao ponto rosado com mousseline de batata baroa', price: 165, tags: ['sem glúten'] },
      { name: 'Robalo Grelhado com Risoto de Limão', desc: 'Posta alta de robalo fresco, risoto cítrico e aspargos salteados', price: 128, tags: ['pescetariano', 'sem glúten'] },
      { name: 'Paella Valenciana Individual', desc: 'Arroz bomba, açafrão espanhol, camarões, lula e mexilhões frescos', price: 96, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Steak Tartare Clássico com Fritas Fininhas', desc: 'Filé mignon picado na ponta da faca, alcaparras, mostarda Dijon e torradas', price: 88, tags: ['sem lactose'] },
      { name: 'Camarões Flambados no Conhaque', desc: 'Servidos sobre purê de couve-flor trufado e ervas finas', price: 142, tags: ['pescetariano', 'sem glúten'] },
    ],
    starters: [
      { name: 'Ostras Frescas de Santa Catarina (6 un)', desc: 'Servidas no gelo com mignonette de chalotas e limão siciliano', price: 62, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Ceviche Clássico de Peixe Branco', desc: 'Leche de tigre cítrico, cebola roxa, milho crocante e coentro', price: 54, tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Brie Folhado com Mel Trufado', desc: 'Assado na hora acompanhado de nozes caramelizadas', price: 58, tags: ['vegetariano'] },
      { name: 'Tartare de Beterraba Assada e Maçã Verde', desc: 'Leve, fresco e servido com creme cítrico vegetal', price: 42, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainBases: [
      { label: 'Posta de Robalo', tags: ['pescetariano', 'sem glúten'] },
      { label: 'Filé de Linguado', tags: ['pescetariano', 'sem glúten'] },
      { label: 'Tournedos de Filé Mignon', tags: ['sem glúten'] },
      { label: 'Peito de Pato', tags: ['sem glúten'] },
      { label: 'Camarões Grelhados', tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Atum Selado em Crosta', tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Polvo Mediterrâneo', tags: ['pescetariano', 'sem glúten', 'sem lactose'] },
      { label: 'Mil-Folhas de Legumes Assados', tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    mainProteinsOrToppings: [
      { label: 'com Mousseline de Baroa', desc: 'cremosa e delicada com toque de noz-moscada', priceDelta: 14, tags: ['sem glúten'] },
      { label: 'com Risoto de Açafrão', desc: 'aromatizado com pistilos espanhóis', priceDelta: 18, tags: ['sem glúten'] },
      { label: 'com Aspargos na Manteiga Noisette', desc: 'verdes e crocantes na medida', priceDelta: 16, tags: ['sem glúten'] },
      { label: 'com Batatas Confitadas no Alecrim', desc: 'douradas lentamente no azeite extravirgem', priceDelta: 10, tags: ['sem glúten', 'sem lactose'] },
      { label: 'com Purê de Ervilha Fresca', desc: 'toque sutil de hortelã e limão', priceDelta: 10, tags: ['sem glúten', 'sem lactose'] },
      { label: 'com Ratatouille Provençal', desc: 'legumes assados em camadas com ervas de Provence', priceDelta: 8, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
      { label: 'com Alho-Poró Braseado', desc: 'macio e adocicado no vinho branco seco', priceDelta: 12, tags: ['sem glúten', 'sem lactose'] },
      { label: 'com Arroz Negro Cremoso', desc: 'textura al dente e sabor marcante', priceDelta: 18, tags: ['sem glúten', 'sem lactose'] },
    ],
    mainFinishes: [
      { label: 'ao Molho Béarnaise', desc: 'clássico francês aromático de estragão', tags: [] },
      { label: 'com Redução de Vinho do Porto', desc: 'brilho e profundidade no prato', tags: [] },
      { label: 'ao Azeite de Limão Siciliano', desc: 'leveza mediterrânea', tags: [] },
      { label: 'com Alcaparras Crocantes', desc: 'contraste salgado e delicado', tags: [] },
      { label: 'e Emulsão de Ervas Finas', desc: 'salsinha, cebolinha e cerefólio', tags: [] },
    ],
    desserts: [
      { name: 'Crème Brûlée de Fava de Baunilha', desc: 'Clássico francês com casquinha de açúcar maçaricada na hora', price: 46, tags: ['vegetariano', 'sem glúten'] },
      { name: 'Pavlova de Frutas Amarelas', desc: 'Suspiro crocante por fora, macio por dentro, manga e maracujá', price: 38, tags: ['vegetariano', 'sem glúten', 'sem lactose'] },
      { name: 'Churros Espanhóis com Chocolate Quente', desc: 'Massa leve e crocante servida com ganache quente de cacau', price: 34, tags: ['vegetariano'] },
      { name: 'Tarte Tatin de Maçã Caramelizada', desc: 'Servida morna com creme fresco batido', price: 42, tags: ['vegetariano'] },
      { name: 'Sorbet de Framboesa com Hortelã', desc: 'Finalização elegante, leve e sem lactose', price: 32, tags: ['vegano', 'vegetariano', 'sem glúten', 'sem lactose'] },
    ],
    specialtyDrinks: [
      { name: 'Taça Pinot Noir Borgonha', desc: 'Elegante, taninos macios e notas terrosas; ideal para pato e carnes leves', price: 78, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Sauvignon Blanc Chileno', desc: 'Branco fresco e mineral com notas cítricas; realça frutos do mar', price: 48, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Jarra Individual de Sangria Tinta', desc: 'Vinho tinto, frutas frescas maceradas, especiarias e toque cítrico', price: 38, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Taça Espumante Brut Rosé', desc: 'Perlage fina, frutada e festiva', price: 52, tags: ['alcoólico', 'vegano', 'sem glúten', 'sem lactose'] },
      { name: 'Soda Artesanal de Toranja e Alecrim', desc: 'Refrescante, levemente amarga e zero álcool', price: 22, tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'] },
    ],
  },
};

// Mandatory essential non-alcoholic beverages present in EVERY restaurant (7 essentials + 4–5 concept specialty drinks = 11–12 beverages total)
const ESSENTIAL_DRINKS: Array<{
  name: string;
  desc: string;
  basePrice: number;
  tags: string[];
}> = [
  {
    name: 'Água Mineral sem Gás (350ml)',
    desc: 'Servida bem gelada com gelo e limão opcional',
    basePrice: 8,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Água Mineral com Gás (350ml)',
    desc: 'Gaseificação leve com fatia de limão siciliano',
    basePrice: 9,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Refrigerante Cola (350ml)',
    desc: 'Lata gelada servida com copo de gelo e limão',
    basePrice: 10,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Refrigerante Cola Zero (350ml)',
    desc: 'Zero açúcar, servido bem gelado',
    basePrice: 10,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Refrigerante Guaraná (350ml)',
    desc: 'Clássico brasileiro bem gelado',
    basePrice: 10,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Água Tônica com Limão (350ml)',
    desc: 'Refrescante e levemente amarga com rodela de limão',
    basePrice: 11,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Suco Natural de Laranja (350ml)',
    desc: 'Espremido na hora, 100% fruta fresca sem açúcar',
    basePrice: 15,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Suco Natural de Abacaxi com Hortelã (350ml)',
    desc: 'Batido na hora com folhas frescas de hortelã',
    basePrice: 16,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
  {
    name: 'Suco Natural de Maracujá (350ml)',
    desc: 'Polpa fresca da fruta com acidez equilibrada',
    basePrice: 16,
    tags: ['sem álcool', 'vegano', 'sem glúten', 'sem lactose'],
  },
];

function roundPrice(raw: number): number {
  return Math.max(8, Math.round(raw));
}

// 3 celebratory concepts per region (rotating among Italiana, Japonesa, Parrilla, Pizzaria, Nordestina & Raiz, Bistrô & Mar)
const BIRTHDAY_CONCEPT_SETS: number[][] = [
  [0, 2, 5],
  [1, 2, 9],
  [0, 5, 6],
  [2, 5, 9],
];

function generateRestaurants(): Restaurant[] {
  const list: Restaurant[] = [];
  let seq = 1;

  for (let rIdx = 0; rIdx < REGIONS.length; rIdx++) {
    const region = REGIONS[rIdx];
    const regionProfile = REGION_PROFILE[region];
    const birthdayConceptIndices = BIRTHDAY_CONCEPT_SETS[rIdx % BIRTHDAY_CONCEPT_SETS.length];

    for (let cIdx = 0; cIdx < CONCEPTS.length; cIdx++) {
      const concept = CONCEPTS[cIdx];
      const meta = CONCEPT_META[concept];
      const name = CONCEPT_NAMES[concept][rIdx];
      const id = `R${String(seq).padStart(3, '0')}`;
      const rng = createSeededRng(hashSeed(`${id}-${region}-${concept}`));

      const jitter = 0.92 + rng() * 0.16;
      const avgTicket = roundPrice(meta.baseTicket * regionProfile.ticketFactor * jitter);
      const vibe = meta.vibePool[(rIdx + cIdx) % meta.vibePool.length];
      const birthdayFreeFor8 = birthdayConceptIndices.includes(cIdx);

      const tagSet = new Set<string>([
        ...meta.baseTags,
        ...regionProfile.extraTags,
      ]);
      if (avgTicket <= 52) {
        tagSet.add('econômico');
      }
      if (avgTicket >= 145) {
        tagSet.add('alta gastronomia');
        tagSet.add('vinhos');
      }
      if (birthdayFreeFor8) {
        tagSet.add('aniversário');
      }

      // Deterministic micro-offset of up to ~350m around the neighborhood center to simulate real street addresses
      const anchor = getGeoAnchorForCatalogRegion(region);
      const angle = rng() * Math.PI * 2;
      const radiusKm = 0.08 + rng() * 0.28; // 80m..360m (strictly <= 400m)
      const dLat = (radiusKm * Math.cos(angle)) / 111.32;
      const dLng =
        (radiusKm * Math.sin(angle)) /
        (111.32 * Math.cos((anchor.lat * Math.PI) / 180));
      const lat = Number((anchor.lat + dLat).toFixed(6));
      const lng = Number((anchor.lng + dLng).toFixed(6));

      list.push({
        id,
        name,
        neighborhood: region,
        zona: anchor.zona,
        lat,
        lng,
        concept,
        cuisine: meta.cuisineLabel,
        vibe,
        avgTicket,
        tags: Array.from(tagSet),
        imageUrl: meta.imageUrl,
        accentTone: meta.accentTone,
        ...(birthdayFreeFor8 ? { birthdayFreeFor8: true, birthdayMaxCap: 120 } : {}),
      });

      seq += 1;
    }
  }

  return list;
}

export const GENERATED_RESTAURANTS: Restaurant[] = generateRestaurants();

// Subtle regional/house culinary epithets to make signature & main dishes genuinely distinct across the 150 restaurants
const HOUSE_STYLE_MODIFIERS = [
  'à Moda da Casa',
  'na Brasa',
  'Artesanal',
  'do Chef',
  'Especial',
  'Clássico',
  'da Estação',
  'Rústico',
  'Cremoso',
  'Seleção do Dia',
  'Grelhado',
  'Tostado',
  'Aromático',
  'Tradicional',
  'Fresco',
];

const menuCache = new Map<string, MenuItem[]>();

export function buildMenuForRestaurant(restaurant: Restaurant): MenuItem[] {
  const cached = menuCache.get(restaurant.id);
  if (cached) return cached;

  const restNum = Number(restaurant.id.slice(1)); // 1..150
  const baseItemId = restNum * 100; // Unique deterministic ID block per restaurant
  const bank = DISH_BANKS[restaurant.concept];
  const meta = CONCEPT_META[restaurant.concept];
  const priceScale = restaurant.avgTicket / meta.baseTicket;
  const rng = createSeededRng(hashSeed(`menu-${restaurant.id}-${restaurant.name}`));

  const items: MenuItem[] = [];
  let offset = 1;

  // 1. Pratos da Casa / Destaques da Casa (4 options)
  const sigStart = restNum % bank.signatures.length;
  const houseShort = restaurant.name.split(' ')[0];
  for (let i = 0; i < 4; i++) {
    const template = bank.signatures[(sigStart + i) % bank.signatures.length];
    const uniqueName =
      i === 0 ? template.name : `${template.name} (${houseShort})`;
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Destaque',
      name: uniqueName,
      description: template.desc,
      price: roundPrice(template.price * priceScale),
      tags: [...template.tags],
    });
  }

  // 2. Entradas (4 options)
  for (let i = 0; i < bank.starters.length; i++) {
    const starter = bank.starters[i];
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Entrada',
      name: starter.name,
      description: starter.desc,
      price: roundPrice(starter.price * priceScale),
      tags: [...starter.tags],
    });
  }

  // 3. Pratos Principais (16 distinct options per restaurant; combinatorial across 150 restaurants -> >1,400 unique names!)
  const usedMainNames = new Set<string>();
  const baseCount = bank.mainBases.length;
  const protCount = bank.mainProteinsOrToppings.length;
  const finCount = bank.mainFinishes.length;
  const modCount = HOUSE_STYLE_MODIFIERS.length;

  let attempts = 0;
  let mainCount = 0;
  while (mainCount < 16 && attempts < 80) {
    const bIdx = (restNum * 3 + mainCount + attempts) % baseCount;
    const pIdx = (restNum * 5 + mainCount * 2 + Math.floor(rng() * protCount)) % protCount;
    const fIdx = (restNum * 7 + mainCount + attempts) % finCount;
    const mIdx = (restNum + mainCount) % modCount;
    attempts += 1;

    const base = bank.mainBases[bIdx];
    const prot = bank.mainProteinsOrToppings[pIdx];
    const fin = bank.mainFinishes[fIdx];
    const mod = HOUSE_STYLE_MODIFIERS[mIdx];

    // Alternate natural naming formats so >1,000 unique dish names emerge cleanly across all 150 restaurants
    const candidateName =
      (restNum + mainCount) % 2 === 0
        ? `${base.label} ${prot.label} ${fin.label}`
        : `${base.label} ${mod} ${prot.label} ${fin.label}`;

    if (usedMainNames.has(candidateName)) continue;
    usedMainNames.add(candidateName);

    const combinedTags = Array.from(
      new Set([...base.tags, ...prot.tags, ...fin.tags])
    );
    if (combinedTags.length === 0) combinedTags.push('tradicional');

    const baseMainPrice = meta.baseTicket * 0.68 + prot.priceDelta + (mainCount % 4) * 3;
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Prato',
      name: candidateName,
      description: `${prot.desc.charAt(0).toUpperCase()}${prot.desc.slice(1)}, ${fin.desc}.`,
      price: roundPrice(baseMainPrice * priceScale),
      tags: combinedTags,
    });
    mainCount += 1;
  }

  // 4. Sobremesas (4 to 5 varied options, always including at least 1 vegan/lactose-free light option)
  for (const dessert of bank.desserts) {
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Sobremesa',
      name: dessert.name,
      description: dessert.desc,
      price: roundPrice(dessert.price * Math.max(0.85, Math.min(1.25, priceScale))),
      tags: [...dessert.tags],
    });
  }

  // 5. Bebidas Essenciais + Carta do Conceito (11 to 12 options in EVERY restaurant)
  // Always include 7 core essentials (Água sem gás, Água com gás, Cola, Cola Zero, Guaraná, Tônica, + 2 natural juices)
  const juiceStart = restNum % 3; // picks 2 of 3 natural juices deterministically
  const selectedEssentials = [
    ...ESSENTIAL_DRINKS.slice(0, 6),
    ESSENTIAL_DRINKS[6 + juiceStart],
    ESSENTIAL_DRINKS[6 + ((juiceStart + 1) % 3)],
  ];

  for (const drink of selectedEssentials) {
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Bebida',
      name: drink.name,
      description: drink.desc,
      price: roundPrice(drink.basePrice * Math.max(0.85, Math.min(1.2, priceScale))),
      tags: [...drink.tags],
    });
  }

  // Plus 4 specialty drinks from the restaurant's concept (craft beer, cocktails, wine by the glass, Italian sodas, juices)
  for (let i = 0; i < Math.min(4, bank.specialtyDrinks.length); i++) {
    const spec = bank.specialtyDrinks[i];
    items.push({
      id: baseItemId + offset++,
      restaurantId: restaurant.id,
      category: 'Bebida',
      name: spec.name,
      description: spec.desc,
      price: roundPrice(spec.price * Math.max(0.85, Math.min(1.25, priceScale))),
      tags: [...spec.tags],
    });
  }

  menuCache.set(restaurant.id, items);
  return items;
}

export function getGeneratedMenuByRestaurantId(restaurantId: string): MenuItem[] {
  const restaurant = GENERATED_RESTAURANTS.find((r) => r.id === restaurantId);
  if (!restaurant) return [];
  return buildMenuForRestaurant(restaurant);
}

export function getAllGeneratedMenuItems(): MenuItem[] {
  const all: MenuItem[] = [];
  for (const r of GENERATED_RESTAURANTS) {
    all.push(...buildMenuForRestaurant(r));
  }
  return all;
}
