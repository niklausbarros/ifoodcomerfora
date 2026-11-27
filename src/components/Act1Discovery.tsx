import { useState, useRef, useEffect, type FormEvent } from 'react';
import {
  Search,
  MapPin,
  ArrowRight,
  CalendarCheck2,
  Clock,
  Users,
  ShieldCheck,
  Utensils,
  Gift,
  Armchair,
  MessageSquareText,
} from 'lucide-react';
import {
  DIETARY_RESTRICTIONS,
  getRestaurantById,
  PERSONA_SHORTCUTS,
  REGIONS,
  RESTAURANTS,
} from '../data/mockData.ts';
import {
  formatDistanceBadge,
  type DetectedSearchLocation,
} from '../data/spGeo.ts';
import type {
  CircadianMode,
  DietaryRestriction,
  ExtractedCompanion,
  MealIntent,
  OrderItem,
  Reservation,
  Restaurant,
  VibeMatchResult,
} from '../types/journey.ts';
import { detectMealIntent } from '../utils/mealIntent.ts';
import {
  ReservationModal,
  type ReservationDraftResult,
} from './ReservationModal.tsx';
import { TableInvitePanel } from './TableInvitePanel.tsx';

interface Act1DiscoveryProps {
  mode: CircadianMode;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  restrictions: DietaryRestriction[];
  onToggleRestriction: (r: DietaryRestriction) => void;
  vibeResults: VibeMatchResult[];
  detectedLocation: DetectedSearchLocation | null;
  extractedGuests: number | null;
  extractedCompanions: ExtractedCompanion[];
  detectedMealIntent: MealIntent | null;
  isSearching: boolean;
  searchError: string | null;
  onRunVibeSearch: (queryOverride?: string) => void;
  reservation: Reservation | null;
  orderItems: OrderItem[];
  onConfirmReservation: (
    restaurant: Restaurant,
    draft: ReservationDraftResult
  ) => void;
  onAddGuest: () => void;
  onRemoveGuest: () => boolean;
  onUpdateGuestName: (guestId: string, name: string) => void;
  onToggleGuestRestriction: (
    guestId: string,
    restriction: DietaryRestriction
  ) => void;
  onOpenAsGuest: () => void;
  onEditReservation: () => void;
  onSimulateArrival: () => void;
}

export function Act1Discovery({
  mode,
  searchQuery,
  onSearchQueryChange,
  restrictions,
  onToggleRestriction,
  vibeResults,
  detectedLocation,
  extractedGuests,
  extractedCompanions,
  detectedMealIntent,
  isSearching,
  searchError,
  onRunVibeSearch,
  reservation,
  orderItems,
  onConfirmReservation,
  onAddGuest,
  onRemoveGuest,
  onUpdateGuestName,
  onToggleGuestRestriction,
  onOpenAsGuest,
  onEditReservation,
  onSimulateArrival,
}: Act1DiscoveryProps) {
  const [selectedRestaurant, setSelectedRestaurant] =
    useState<Restaurant | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const resultsRef = useRef<HTMLDivElement>(null);
  const wasSearchingRef = useRef(false);

  useEffect(() => {
    if (wasSearchingRef.current && !isSearching && vibeResults.length > 0) {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    wasSearchingRef.current = isSearching;
  }, [isSearching, vibeResults.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onRunVibeSearch();
  };

  // Confirmation Screen once reservation is active
  if (reservation) {
    const reservedRestaurant = getRestaurantById(reservation.restaurantId);

    return (
      <section aria-label="Confirmação de reserva" className="p-4 pb-8 space-y-5">
        <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden transition-colors duration-500">
          {reservedRestaurant && (
            <div className="relative h-44 w-full bg-[#27272A]">
              {!failedImages[reservedRestaurant.id] ? (
                <img
                  src={reservedRestaurant.imageUrl}
                  alt={`Mesa reservada em ${reservedRestaurant.name}`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({
                      ...prev,
                      [reservedRestaurant.id]: true,
                    }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${reservedRestaurant.accentTone}`}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
              <div className="absolute bottom-3.5 left-4 right-4 text-white">
                <p className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
                  <CalendarCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mesa reservada!</span>
                </p>
                <h1 className="font-display text-2xl font-bold leading-tight mt-0.5">
                  {reservation.restaurantName}
                </h1>
                <p className="text-xs text-white/80 mt-0.5">
                  {reservation.neighborhood} · {reservation.cuisine}
                </p>
              </div>
            </div>
          )}

          <div className="p-5 space-y-4">
            {/* Code, Date, Time, Guests Summary */}
            <div className="flex items-center justify-between py-3 px-4 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A]">
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Código na chegada
                </p>
                <p
                  data-testid="reservation-code"
                  className="font-display text-2xl font-extrabold tracking-tight text-[#EA1D2C] tabular-nums"
                >
                  {reservation.code}
                </p>
              </div>
              <div className="text-right text-xs text-[#6B7280] dark:text-[#A1A1AA] space-y-1">
                <p className="flex items-center justify-end gap-1.5 font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
                  <span>
                    {reservation.dateLabel} às {reservation.timeSlot}
                  </span>
                </p>
                <p className="flex items-center justify-end gap-1.5 tabular-nums">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {reservation.guests}{' '}
                    {reservation.guests === 1 ? 'pessoa' : 'pessoas'}
                  </span>
                </p>
              </div>
            </div>

            {/* Guaranteed Booking Benefit + Seating Area / Special Note */}
            <div className="space-y-2">
              {reservation.bookingBenefit && (
                <div
                  data-testid="confirmed-booking-benefit"
                  className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-1"
                >
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Benefício garantido: {reservation.bookingBenefit.badge}</span>
                  </p>
                  <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/80 leading-relaxed">
                    {reservation.bookingBenefit.rule}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B7280] dark:text-[#A1A1AA] px-0.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] font-medium">
                  <Armchair className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
                  <span>Ambiente: {reservation.seatingArea}</span>
                </span>
                {reservation.specialNote && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#E4E4E7]">
                    <MessageSquareText
                      className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{reservation.specialNote}</span>
                  </span>
                )}
              </div>
            </div>

            {reservation.restrictions.length > 0 && (
              <div className="flex items-start gap-2.5 text-xs text-[#6B7280] dark:text-[#A1A1AA] px-1">
                <ShieldCheck
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p>
                  <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                    Suas restrições anotadas:{' '}
                  </strong>
                  {reservation.restrictions.join(' · ')}. Quando você chegar na mesa,
                  o cardápio já mostra o que é seguro pra você.
                </p>
              </div>
            )}

            {/* Collaborative Table Invite Block with Direct Stepper (1..10) & Real ?mesa= Link */}
            <TableInvitePanel
              reservation={reservation}
              orderItems={orderItems}
              onAddGuest={onAddGuest}
              onRemoveGuest={onRemoveGuest}
              onUpdateGuestName={onUpdateGuestName}
              onToggleGuestRestriction={onToggleGuestRestriction}
              onOpenAsGuest={onOpenAsGuest}
            />

            <button
              type="button"
              onClick={onSimulateArrival}
              className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Simular chegada ao restaurante</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onEditReservation}
              className="w-full py-2 text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] transition-colors cursor-pointer"
            >
              Escolher outro lugar
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Descobrir lugares" className="p-4 pb-8 space-y-5">
      {/* Warm Circadian Heading */}
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#F4F4F5] text-balance leading-tight">
          {mode === 'day'
            ? 'Bateu a vontade de sair pra comer?'
            : 'Onde vamos jantar hoje?'}
        </h1>
        <p className="text-sm text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
          Conta o que você procura — o bairro, o clima ou quanto quer gastar. A gente
          acha os melhores lugares pra você.
        </p>
      </div>

      {/* Natural Language Search Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative">
          <label htmlFor="vibe-search-input" className="sr-only">
            O que você procura hoje?
          </label>
          <textarea
            id="vibe-search-input"
            rows={2}
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onRunVibeSearch();
              }
            }}
            placeholder="Ex: almoço tranquilo na Faria Lima, pizza na Vila Mariana ou algo até R$ 50 em Osasco..."
            className="w-full rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] px-4 py-3 text-sm text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C] resize-none transition-colors"
          />
        </div>

        {/* Dietary Restriction Filter Controls */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
            Alguma restrição alimentar?
          </p>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Restrições alimentares"
          >
            {DIETARY_RESTRICTIONS.map((restriction) => {
              const active = restrictions.includes(restriction);
              return (
                <button
                  key={restriction}
                  type="button"
                  onClick={() => onToggleRestriction(restriction)}
                  aria-pressed={active}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer border whitespace-nowrap ${
                    active
                      ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                      : 'bg-white dark:bg-[#18181B] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#1A1A1A]/30 dark:hover:border-[#F4F4F5]/30'
                  }`}
                >
                  {restriction}
                </button>
              );
            })}
          </div>
        </div>

        {searchError && (
          <p role="alert" className="text-xs font-medium text-[#EA1D2C]">
            {searchError}
          </p>
        )}

        <button
          type="submit"
          disabled={isSearching}
          className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-60 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
          <span>{isSearching ? 'Buscando lugares...' : 'Encontrar lugares'}</span>
        </button>

        <p className="text-[11px] text-center text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
          {RESTAURANTS.length} restaurantes parceiros em {REGIONS.length} regiões de
          SP e Osasco
        </p>
      </form>

      {/* 4 Natural Human Shortcuts */}
      <div className="space-y-2.5 pt-0.5">
        <p className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
          Ou teste uma ideia pronta
        </p>
        <div className="grid grid-cols-1 gap-2">
          {PERSONA_SHORTCUTS.map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              disabled={isSearching}
              onClick={() => {
                onSearchQueryChange(shortcut.query);
                onRunVibeSearch(shortcut.query);
              }}
              className="group w-full text-left p-3 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#EA1D2C]/60 transition-all cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] group-hover:text-[#EA1D2C] transition-colors">
                  {shortcut.query}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                  {shortcut.label} · {shortcut.hint}
                </p>
              </div>
              <ArrowRight
                className="w-4 h-4 text-[#9CA3AF] group-hover:text-[#EA1D2C] group-hover:translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Skeleton Loader during 2-Stage Search */}
      {isSearching && (
        <div
          aria-live="polite"
          className="space-y-3 pt-2"
          data-testid="vibe-search-loading"
        >
          <p className="text-xs font-semibold text-[#EA1D2C]">
            Buscando entre {RESTAURANTS.length} restaurantes parceiros...
          </p>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden"
            >
              <div className="h-32 skeleton-shimmer" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 rounded skeleton-shimmer" />
                <div className="h-3 w-full rounded skeleton-shimmer" />
                <div className="h-3 w-4/5 rounded skeleton-shimmer" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Ranked Top 3 Results */}
      {!isSearching && vibeResults.length > 0 && (
        <div
          ref={resultsRef}
          className="space-y-3.5 pt-2 scroll-mt-28"
          data-testid="vibe-results-list"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              data-testid="vibe-results-heading"
              className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]"
            >
              {detectedLocation
                ? detectedLocation.headerLabel
                : '3 lugares com a sua cara'}
            </h2>
            <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA] whitespace-nowrap shrink-0">
              Entre {RESTAURANTS.length} parceiros
            </span>
          </div>

          <div className="space-y-3.5">
            {vibeResults.map((match, idx) => {
              const restaurant = getRestaurantById(match.restaurantId);
              if (!restaurant) return null;

              const distanceLabel =
                detectedLocation && typeof match.distanceKm === 'number'
                  ? formatDistanceBadge(match.distanceKm, detectedLocation)
                  : null;

              return (
                <article
                  key={restaurant.id}
                  data-testid={`restaurant-card-${restaurant.id}`}
                  className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden hover:border-[#EA1D2C]/50 transition-all duration-200"
                >
                  {/* Visual Cover */}
                  <div className="relative h-36 w-full bg-[#27272A] overflow-hidden">
                    {!failedImages[restaurant.id] ? (
                      <img
                        src={restaurant.imageUrl}
                        alt={`${restaurant.name} — ${restaurant.cuisine}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [restaurant.id]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className={`w-full h-full bg-gradient-to-br ${restaurant.accentTone} flex items-center justify-center`}
                      >
                        <Utensils className="w-7 h-7 text-white/60" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />

                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between text-xs font-semibold text-white gap-2">
                      <span className="bg-black/60 backdrop-blur-xs px-2.5 py-1 rounded-md tabular-nums whitespace-nowrap">
                        #{idx + 1} · {match.matchScore}% combina
                      </span>
                      <span
                        data-testid={`avg-ticket-badge-${restaurant.id}`}
                        className="bg-black/60 backdrop-blur-xs px-2.5 py-1 rounded-md tabular-nums whitespace-nowrap"
                      >
                        ~R$ {Math.round(restaurant.avgTicket)}/pessoa
                      </span>
                    </div>

                    <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                      <h3 className="font-display text-lg font-bold leading-snug">
                        {restaurant.name}
                      </h3>
                      <p className="text-xs text-white/85 flex items-center gap-1.5 mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>{restaurant.neighborhood}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{restaurant.cuisine}</span>
                      </p>
                    </div>
                  </div>

                  {/* Match Justification & Reserve Button */}
                  <div className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#EA1D2C]">
                        {match.destaqueVibe}
                      </span>
                      {distanceLabel && (
                        <span
                          data-testid={`distance-badge-${restaurant.id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap"
                        >
                          <MapPin
                            className="w-3 h-3 text-[#EA1D2C] shrink-0"
                            aria-hidden="true"
                          />
                          <span>{distanceLabel}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[#1A1A1A] dark:text-[#E4E4E7] leading-relaxed">
                      {match.motivoMatch}
                    </p>
                    {(() => {
                      const groupSize =
                        extractedGuests && extractedGuests > 1
                          ? extractedGuests
                          : extractedCompanions.length > 0
                            ? 1 + extractedCompanions.length
                            : null;
                      if (!groupSize || groupSize <= 1) return null;
                      const groupEstimate = Math.round(
                        restaurant.avgTicket * groupSize
                      );
                      return (
                        <p
                          data-testid={`group-estimate-${restaurant.id}`}
                          className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
                        >
                          Estimativa p/ {groupSize} pessoas:{' '}
                          <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                            ~R$ {groupEstimate}
                          </strong>
                        </p>
                      );
                    })()}
                    <div className="flex items-center justify-between pt-2 border-t border-[#E8E6E1] dark:border-[#27272A]">
                      <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA] truncate max-w-[55%]">
                        {restaurant.tags.slice(0, 3).join(' · ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedRestaurant(restaurant)}
                        aria-label={`Reservar mesa no ${restaurant.name}`}
                        className="h-10 px-4 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Reservar mesa
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Native 3-Step Reservation Bottom Sheet */}
      {selectedRestaurant && (
        <ReservationModal
          mode={mode}
          restaurant={selectedRestaurant}
          restrictions={restrictions}
          initialGuests={extractedGuests}
          extractedCompanions={extractedCompanions}
          detectedMealIntent={
            detectedMealIntent && detectedMealIntent.period !== 'indefinido'
              ? detectedMealIntent
              : detectMealIntent(searchQuery)
          }
          onClose={() => setSelectedRestaurant(null)}
          onConfirm={(draft) => {
            onConfirmReservation(selectedRestaurant, draft);
            setSelectedRestaurant(null);
          }}
        />
      )}
    </section>
  );
}
