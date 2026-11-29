import type { DetectedSearchLocation, SpMacroZone } from '../data/spGeo.ts';

export type DietaryRestriction =
  | 'Sem glúten'
  | 'Sem lactose'
  | 'Vegano'
  | 'Vegetariano';

export type MenuCategory =
  | 'Destaque'
  | 'Prato'
  | 'Entrada'
  | 'Sobremesa'
  | 'Bebida';

export type CulinaryConcept =
  | 'Italiana'
  | 'Japonesa'
  | 'Parrilla'
  | 'Hamburgueria'
  | 'Saudável & Fit'
  | 'Pizzaria'
  | 'Nordestina & Raiz'
  | 'Árabe'
  | 'Plant-Based'
  | 'Bistrô & Mar';

export type CircadianMode = 'day' | 'night';

export type MealPeriod = 'almoco' | 'happy_hour' | 'jantar';

export type DetectedMealPeriod = MealPeriod | 'indefinido';

export interface MealIntent {
  period: DetectedMealPeriod;
  preferredTime: string | null;
}

export type JourneyAct = 1 | 2 | 3;

export type AiSource = 'gemini' | 'fallback';

export type CloudSyncStatus = 'cloud' | 'local';

export interface Restaurant {
  id: string;
  name: string;
  neighborhood: string;
  zona: SpMacroZone;
  lat: number;
  lng: number;
  concept: CulinaryConcept;
  cuisine: string;
  vibe: string;
  avgTicket: number;
  tags: string[];
  imageUrl: string;
  accentTone: string;
  birthdayFreeFor8?: boolean;
  birthdayMaxCap?: number;
}

export interface MenuItem {
  id: number;
  restaurantId: string;
  category: MenuCategory;
  name: string;
  description: string;
  price: number;
  tags: string[];
}

export interface VibeMatchResult {
  restaurantId: string;
  matchScore: number;
  motivoMatch: string;
  destaqueVibe: string;
  distanceKm?: number;
}

export type SearchDetectedLocation = DetectedSearchLocation;

export interface ActiveUserLocation {
  mode: 'gps' | 'manual';
  lat: number;
  lng: number;
  label: string;
  locationKey: string;
  fromLabel: string;
  inLabel: string;
  zona: SpMacroZone;
}

export type SeatingArea = 'Principal' | 'Varanda' | 'Área silenciosa' | 'Balcão';

export interface BookingBenefit {
  badge: string;
  rule: string;
}

export interface TableGuest {
  id: string;
  name: string;
  isHost: boolean;
  isBirthdayPerson?: boolean;
  restrictions: DietaryRestriction[];
  claimedBySessionId?: string;
  claimedAt?: string;
}

export interface ExtractedCompanion {
  name: string;
  restrictions: DietaryRestriction[];
}

export interface Reservation {
  code: string;
  restaurantId: string;
  restaurantName: string;
  neighborhood: string;
  cuisine: string;
  dateIso: string;
  dateLabel: string;
  timeSlot: string;
  mealPeriod?: MealPeriod;
  guests: number;
  seatingArea: SeatingArea;
  specialNote: string;
  bookingBenefit: BookingBenefit;
  restrictions: DietaryRestriction[];
  tableGuests: TableGuest[];
  isBirthdayReservation?: boolean;
  birthdayMaxCap?: number;
  birthdayHostName?: string;
  createdAt: string;
}

export interface OrderItem {
  menuItemId: number;
  name: string;
  category: MenuCategory;
  price: number;
  quantity: number;
  viaUpsellIA: boolean;
  orderedByGuestId: string;
  orderedByName: string;
  sharedWithTable?: boolean;
}

export interface GuestSplitRow {
  guestId: string;
  name: string;
  isHost: boolean;
  individualTotal: number;
  sharedPortion: number;
  totalShare: number;
  itemsCount: number;
}

export interface TableSplitSummary {
  tableTotal: number;
  sharedTotal: number;
  sharedPerGuest: number;
  byGuest: GuestSplitRow[];
}

export interface SommelierItemSuggestion {
  itemId: number;
  pitchHarmonizacao: string;
  respostaPorQueCombina: string;
  notaAlergenicos: string;
}

export interface SommelierRecommendation {
  drink: SommelierItemSuggestion | null;
  dessert: SommelierItemSuggestion | null;
  basedOnDishIds: number[];
}

export interface CouponRule {
  discountPercent: number;
  maxCap: number;
  tierLabel: string;
  tipo: 'fidelizacao' | 'recuperacao';
}

export interface ReturnEconomics {
  spentToday: number;
  discountPercent: number;
  maxCouponCost: number;
  expectedDiscountOnReturn: number;
  estimatedIncrementalReturn: number;
}

export interface CrmCampaign {
  tipo: 'fidelizacao' | 'recuperacao';
  titulo: string;
  mensagem: string;
  beneficioResumo: string;
  discountPercent: number;
  maxCap: number;
  validadeDias: number;
  codigoCupom: string;
  janelaEnvio: string;
  canal: 'WhatsApp do Restaurante' | 'Push iFood Comer Fora';
  economics: ReturnEconomics;
}

export interface SavedBenefit {
  id: string;
  restaurantId: string;
  restaurantName: string;
  codigoCupom: string;
  beneficioResumo: string;
  discountPercent: number;
  maxCap: number;
  validadeDias: number;
  tipo: 'fidelizacao' | 'recuperacao';
  janelaEnvio: string;
  mensagem: string;
  economics: ReturnEconomics;
  createdAt: string;
}

export interface TableReview {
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
}

export type TablePaymentScope =
  | 'solo'
  | 'individual'
  | 'full'
  | 'remaining'
  | 'birthday_courtesy'
  | 'birthday_excess';

export type TablePaymentMethod = 'credit_card' | 'pix' | 'birthday_courtesy';

export interface TablePaymentRecord {
  id: string;
  payerGuestId: string;
  payerName: string;
  scope: TablePaymentScope;
  method: TablePaymentMethod;
  amount: number;
  coveredGuestIds?: string[];
  cardLabel?: string;
  paidAt: string;
}

export interface BirthdayCrmOptIn {
  guestId: string;
  guestName: string;
  birthDayMonth: string;
  createdAt: string;
}

export interface TableEconomicsSummary {
  totalPaidAmount: number;
  totalMaxDiscountCap: number;
  totalEstimatedIncrementalRevenue: number;
  promoterCount: number;
  detractorCount: number;
}

export interface VisitHistoryRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  neighborhood: string;
  reservationCode: string;
  guestName?: string;
  date: string;
  createdAt?: string;
  rating: number;
  feedbackTags: string[];
  baseTicket: number;
  aiUpsellAmount: number;
  finalTicket: number;
  aiUpsellPercent: number;
  itemsCount: number;
  couponCode: string;
  discountPercent: number;
  maxCap: number;
}

export interface OrderMetrics {
  baseTicket: number;
  aiUpsellAmount: number;
  finalTicket: number;
  aiUpsellPercent: number;
  totalItems: number;
  aiItemCount: number;
  mainDishCount: number;
}

export interface PersistedJourneyState {
  activeAct: JourneyAct;
  searchQuery: string;
  restrictions: DietaryRestriction[];
  vibeResults: VibeMatchResult[];
  detectedLocation: DetectedSearchLocation | null;
  extractedGuests: number | null;
  extractedCompanions: ExtractedCompanion[];
  detectedMealIntent: MealIntent | null;
  reservation: Reservation | null;
  activeGuestId: string;
  payFullTable: boolean;
  orderItems: OrderItem[];
  tableReviews: TableReview[];
  tablePayments: TablePaymentRecord[];
  birthdayOptIns: BirthdayCrmOptIn[];
  sommelierRecommendation: SommelierRecommendation | null;
  rating: number;
  feedbackTags: string[];
  phoneSimulated: string;
  optInAccepted: boolean;
  lastCampaign: CrmCampaign | null;
  aiSource: AiSource;
  savedBenefits: SavedBenefit[];
  visitHistory: VisitHistoryRecord[];
}
