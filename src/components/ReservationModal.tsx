import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronDown,
  ChevronLeft,
  Minus,
  Plus,
  Gift,
  ShieldCheck,
  Calendar,
  Users,
} from 'lucide-react';
import type {
  BookingBenefit,
  CircadianMode,
  DietaryRestriction,
  ExtractedCompanion,
  MealIntent,
  MealPeriod,
  Restaurant,
  SeatingArea,
} from '../types/journey.ts';
import { resolveInitialReservationGuests } from '../utils/companionExtractor.ts';
import {
  getDefaultTimeForPeriod,
  MEAL_PERIOD_LABELS,
  MEAL_PERIOD_ORDER,
  MEAL_PERIOD_SLOTS,
  resolveEffectiveMealPeriod,
} from '../utils/mealIntent.ts';
import {
  deduplicateCompanionsAgainstHost,
  MAX_GUESTS_PER_TABLE,
} from '../utils/metrics.ts';
import {
  benefitRequiresTwoOrMore,
  getBookingBenefitForRestaurant,
  getUpcomingReservationDays,
  SEATING_AREAS,
} from '../utils/tableInvite.ts';

export interface ReservationDraftResult {
  timeSlot: string;
  mealPeriod: MealPeriod;
  guests: number;
  dateIso: string;
  dateLabel: string;
  seatingArea: SeatingArea;
  specialNote: string;
  bookingBenefit: BookingBenefit;
  isBirthdayReservation: boolean;
  birthdayMaxCap?: number;
  birthdayHostName?: string;
}

interface ReservationModalProps {
  mode: CircadianMode;
  restaurant: Restaurant;
  restrictions: DietaryRestriction[];
  initialGuests?: number | null;
  extractedCompanions?: ExtractedCompanion[];
  detectedMealIntent?: MealIntent | null;
  isBirthdaySearch?: boolean;
  onClose: () => void;
  onConfirm: (draft: ReservationDraftResult) => void;
}

type SheetStep = 'summary' | 'peopleDate' | 'specialRequest';

export function ReservationModal({
  mode,
  restaurant,
  restrictions,
  initialGuests,
  extractedCompanions = [],
  detectedMealIntent,
  isBirthdaySearch = false,
  onClose,
  onConfirm,
}: ReservationModalProps) {
  const upcomingDays = useMemo(() => getUpcomingReservationDays(new Date(), 4), []);
  const roundedAvgTicket = Math.round(restaurant.avgTicket);

  const initialMealPeriod: MealPeriod = resolveEffectiveMealPeriod(
    detectedMealIntent,
    mode
  );
  const initialTimeSlot = getDefaultTimeForPeriod(
    initialMealPeriod,
    detectedMealIntent?.period === initialMealPeriod
      ? detectedMealIntent.preferredTime
      : null
  );

  const clampedInitialGuests = resolveInitialReservationGuests(
    initialGuests,
    extractedCompanions
  );

  const [step, setStep] = useState<SheetStep>('summary');
  const [guests, setGuests] = useState<number>(clampedInitialGuests);
  const [selectedDayIso, setSelectedDayIso] = useState<string>(upcomingDays[0].iso);
  const [mealPeriod, setMealPeriod] = useState<MealPeriod>(initialMealPeriod);
  const [selectedTime, setSelectedTime] = useState<string>(initialTimeSlot);

  const timeSlots = MEAL_PERIOD_SLOTS[mealPeriod];
  const benefit = useMemo(
    () => getBookingBenefitForRestaurant(restaurant, mealPeriod),
    [restaurant, mealPeriod]
  );

  const handleSelectMealPeriod = (nextPeriod: MealPeriod) => {
    setMealPeriod(nextPeriod);
    setSelectedTime(getDefaultTimeForPeriod(nextPeriod));
  };

  // Draft values inside Tela A2 before tapping "Atualizar"
  const [draftGuests, setDraftGuests] = useState<number>(clampedInitialGuests);
  const [draftDayIso, setDraftDayIso] = useState<string>(upcomingDays[0].iso);

  // Tela B state
  const [seatingArea, setSeatingArea] = useState<SeatingArea>('Principal');
  const [specialNote, setSpecialNote] = useState<string>('');
  const [isBirthdayReservation, setIsBirthdayReservation] = useState<boolean>(
    Boolean(restaurant.birthdayFreeFor8 && isBirthdaySearch)
  );
  const [birthdayHostName, setBirthdayHostName] = useState<string>('');
  const [birthdayHostError, setBirthdayHostError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const activeDay =
    upcomingDays.find((d) => d.iso === selectedDayIso) ?? upcomingDays[0];

  const openPeopleDateStep = () => {
    setDraftGuests(guests);
    setDraftDayIso(selectedDayIso);
    setStep('peopleDate');
  };

  const applyPeopleDateDraft = () => {
    setGuests(draftGuests);
    setSelectedDayIso(draftDayIso);
    setStep('summary');
  };

  const handleConfirmFinal = () => {
    const activeBirthday = Boolean(
      restaurant.birthdayFreeFor8 && isBirthdayReservation
    );
    onConfirm({
      timeSlot: selectedTime,
      mealPeriod,
      guests,
      dateIso: activeDay.iso,
      dateLabel: activeDay.shortDate,
      seatingArea,
      specialNote: specialNote.trim(),
      bookingBenefit: benefit,
      isBirthdayReservation: activeBirthday,
      ...(activeBirthday
        ? {
            birthdayMaxCap: restaurant.birthdayMaxCap ?? 120,
            birthdayHostName: birthdayHostName.trim(),
          }
        : {}),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reservation-sheet-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] shadow-2xl transition-colors duration-300"
      >
        {/* Native Grab Handle */}
        <div className="pt-3 pb-1 flex justify-center">
          <span
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-[#D4D1C9] dark:bg-[#3F3F46]"
          />
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {/* TELA A — Resumo de Horário e Benefício */}
          {step === 'summary' && (
            <motion.div
              key="step-summary"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 pt-2 pb-6 space-y-5"
              data-testid="reservation-step-summary"
            >
              {/* Centered Native Header */}
              <div className="relative flex items-center justify-center min-h-[40px]">
                <div className="text-center px-10">
                  <h2
                    id="reservation-sheet-title"
                    className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5]"
                  >
                    Reservar mesa
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] truncate">
                    {restaurant.name} · {restaurant.neighborhood}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar janela de reserva"
                  className="absolute right-0 top-0 w-10 h-10 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 2 Centered Clickable Pills: [X pessoas v] + [DD/MM v] */}
              <div className="flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={openPeopleDateStep}
                  data-testid="pill-edit-people"
                  aria-label={`Alterar quantidade de pessoas, atualmente ${guests}`}
                  className="h-11 px-4 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C] text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                >
                  <Users className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
                  <span>
                    {guests} {guests === 1 ? 'pessoa' : 'pessoas'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={openPeopleDateStep}
                  data-testid="pill-edit-date"
                  aria-label={`Alterar data da reserva, atualmente ${activeDay.shortDate}`}
                  className="h-11 px-4 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C] text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                >
                  <Calendar className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
                  <span>
                    {activeDay.isToday ? `Hoje, ${activeDay.shortDate}` : activeDay.shortDate}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
                </button>
              </div>

              {/* Discreet Per-Person Average Price Reference */}
              <p
                data-testid="modal-avg-ticket-ref"
                className="text-xs text-center text-[#6B7280] dark:text-[#A1A1AA] tabular-nums -mt-2"
              >
                Média de{' '}
                <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                  R$ {roundedAvgTicket}/pessoa
                </strong>
                {guests > 1 && (
                  <span>
                    {' '}
                    · Estimativa p/ {guests} pessoas: ~R${' '}
                    {roundedAvgTicket * guests}
                  </span>
                )}
              </p>

              {(initialGuests || extractedCompanions.length > 0) &&
                guests === clampedInitialGuests && (() => {
                  const previewCompanions = deduplicateCompanionsAgainstHost(
                    extractedCompanions,
                    isBirthdayReservation ? birthdayHostName : ''
                  );
                  const hostLabel =
                    isBirthdayReservation && birthdayHostName.trim()
                      ? birthdayHostName.trim()
                      : 'Você';
                  return (
                    <p
                      data-testid="prefilled-guests-note"
                      className="text-[11px] text-center text-emerald-700 dark:text-emerald-400 font-medium -mt-2"
                    >
                      {previewCompanions.length > 0
                        ? `Puxamos ${guests} pessoas (${hostLabel} + ${previewCompanions.map((c) => c.name).join(', ')}) direto da sua busca — toque acima pra ajustar até 10.`
                        : `Puxamos ${guests} ${guests === 1 ? 'pessoa' : 'pessoas'} direto da sua busca — toque acima pra ajustar até 10.`}
                    </p>
                  );
                })()}

              {/* Meal Period Selector Pills (Almoço | Happy Hour | Jantar) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                    Período e horários disponíveis
                  </p>
                  <span className="text-[11px] font-medium text-[#EA1D2C]">
                    {MEAL_PERIOD_LABELS[mealPeriod]}
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Escolher período da reserva"
                  className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A]"
                >
                  {MEAL_PERIOD_ORDER.map((periodKey) => {
                    const isActive = mealPeriod === periodKey;
                    return (
                      <button
                        key={periodKey}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        data-testid={`meal-period-${periodKey}`}
                        onClick={() => handleSelectMealPeriod(periodKey)}
                        className={`h-9 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#EA1D2C] text-white shadow-xs'
                            : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {MEAL_PERIOD_LABELS[periodKey]}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="grid grid-cols-3 gap-2"
                  data-testid="reservation-time-slots"
                >
                  {timeSlots.map((slot) => {
                    const active = selectedTime === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedTime(slot)}
                        aria-pressed={active}
                        data-testid={`time-slot-${slot}`}
                        className={`h-11 rounded-full text-sm font-semibold tabular-nums transition-all cursor-pointer border-2 ${
                          active
                            ? 'bg-white dark:bg-[#18181B] text-[#EA1D2C] border-[#EA1D2C] shadow-xs'
                            : 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C]/50'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Restaurant Booking Benefit Card */}
              <div
                data-testid="booking-benefit-card"
                className="rounded-2xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] p-3.5 flex items-start gap-3.5"
              >
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#27272A] shrink-0">
                  {!imgError ? (
                    <img
                      src={restaurant.imageUrl}
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${restaurant.accentTone}`}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                      <Gift className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{benefit.badge}</span>
                    </span>
                    {guests === 1 && benefitRequiresTwoOrMore(benefit.rule) && (
                      <span
                        data-testid="benefit-two-plus-tag"
                        className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-[10px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap"
                      >
                        Válido para 2+ pessoas
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#1A1A1A] dark:text-[#E4E4E7] leading-relaxed">
                    {benefit.rule}
                  </p>
                </div>
              </div>

              {/* Optional Birthday Reservation Toggle for Participating Houses */}
              {restaurant.birthdayFreeFor8 && (
                <div
                  data-testid="birthday-reservation-card"
                  className={`rounded-2xl border p-3.5 transition-colors space-y-3 ${
                    isBirthdayReservation
                      ? 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800/80'
                      : 'bg-white dark:bg-[#18181B] border-[#E8E6E1] dark:border-[#27272A]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <label
                        htmlFor="birthday-reservation-switch"
                        className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] block cursor-pointer"
                      >
                        🎂 É reserva de aniversário?
                      </label>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                        Com 8+ pessoas na mesa, a conta do aniversariante fica por conta da casa (até R$ {restaurant.birthdayMaxCap ?? 120}).
                      </p>
                    </div>
                    <button
                      id="birthday-reservation-switch"
                      type="button"
                      role="switch"
                      aria-checked={isBirthdayReservation}
                      data-testid="birthday-reservation-toggle"
                      onClick={() => {
                        setIsBirthdayReservation((prev) => !prev);
                        setBirthdayHostError(null);
                      }}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EA1D2C] ${
                        isBirthdayReservation
                          ? 'bg-[#EA1D2C]'
                          : 'bg-[#D4D1C9] dark:bg-[#3F3F46]'
                      }`}
                    >
                      <span className="sr-only">É reserva de aniversário?</span>
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          isBirthdayReservation ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {isBirthdayReservation && (
                    <div
                      data-testid="birthday-host-identification-block"
                      className="pt-3 border-t border-amber-200/90 dark:border-amber-800/70 space-y-2"
                    >
                      <label
                        htmlFor="birthday-host-name-input"
                        className="text-xs font-bold text-amber-950 dark:text-amber-100 block"
                      >
                        🎂 Quem é o aniversariante do dia?
                      </label>
                      <input
                        id="birthday-host-name-input"
                        data-testid="birthday-host-name-input"
                        type="text"
                        required
                        maxLength={32}
                        value={birthdayHostName}
                        onChange={(e) => {
                          setBirthdayHostName(e.target.value);
                          if (birthdayHostError) setBirthdayHostError(null);
                        }}
                        placeholder="Digite seu nome (aniversariante e titular da reserva)"
                        className={`w-full h-10 px-3 rounded-xl border bg-white dark:bg-[#18181B] text-xs font-medium text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C] transition-colors ${
                          birthdayHostError
                            ? 'border-[#EA1D2C] ring-1 ring-[#EA1D2C]/30'
                            : 'border-amber-300/90 dark:border-amber-800/80'
                        }`}
                      />
                      {birthdayHostError && (
                        <p
                          role="alert"
                          data-testid="birthday-host-name-error"
                          className="text-[11px] font-semibold text-[#EA1D2C]"
                        >
                          {birthdayHostError}
                        </p>
                      )}
                      <p
                        data-testid="birthday-antifraud-notice"
                        className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed"
                      >
                        Regra antifraude: a cortesia de aniversário é válida exclusivamente para o titular que realiza a reserva (mediante validação de data na conta) após a quitação dos demais convidados.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Inherited Dietary Preferences */}
              {restrictions.length > 0 && (
                <div className="flex items-start gap-2 text-xs text-[#6B7280] dark:text-[#A1A1AA] px-1">
                  <ShieldCheck
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Restrições vinculadas:{' '}
                    <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                      {restrictions.join(' · ')}
                    </strong>
                  </span>
                </div>
              )}

              {/* Primary Full-Width Footer CTA */}
              <button
                type="button"
                onClick={() => {
                  if (
                    restaurant.birthdayFreeFor8 &&
                    isBirthdayReservation &&
                    birthdayHostName.trim().length === 0
                  ) {
                    setBirthdayHostError(
                      'Informe o nome do aniversariante (titular da reserva) para continuar.'
                    );
                    return;
                  }
                  setBirthdayHostError(null);
                  setStep('specialRequest');
                }}
                data-testid="reservation-continue-btn"
                className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white font-display font-semibold text-sm transition-colors cursor-pointer"
              >
                Continuar
              </button>
            </motion.div>
          )}

          {/* TELA A2 — Selecionar Pessoas (até 10) e Data */}
          {step === 'peopleDate' && (
            <motion.div
              key="step-people-date"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 14 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 pt-2 pb-6 space-y-6"
              data-testid="reservation-step-people-date"
            >
              {/* Header with Circular Back Button */}
              <div className="relative flex items-center justify-center min-h-[40px]">
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  aria-label="Voltar para resumo de horários"
                  className="absolute left-0 top-0 w-10 h-10 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h2
                  id="reservation-sheet-title"
                  className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5]"
                >
                  Reservar mesa
                </h2>
              </div>

              {/* Section: Mesa pra (Full-Width Pill Stepper 1..10) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                    Mesa pra
                  </p>
                  <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Máximo {MAX_GUESTS_PER_TABLE} pessoas
                  </span>
                </div>

                <div className="w-full h-14 px-2 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] flex items-center justify-between">
                  <button
                    type="button"
                    disabled={draftGuests <= 1}
                    onClick={() => setDraftGuests((g) => Math.max(1, g - 1))}
                    data-testid="stepper-guests-minus"
                    aria-label="Diminuir número de pessoas"
                    className="w-11 h-11 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] disabled:opacity-35 disabled:cursor-not-allowed text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] hover:text-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Minus className="w-5 h-5" />
                  </button>

                  <span
                    data-testid="stepper-guests-value"
                    aria-live="polite"
                    className="font-display text-base font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
                  >
                    {draftGuests} {draftGuests === 1 ? 'pessoa' : 'pessoas'}
                  </span>

                  <button
                    type="button"
                    disabled={draftGuests >= MAX_GUESTS_PER_TABLE}
                    onClick={() =>
                      setDraftGuests((g) => Math.min(MAX_GUESTS_PER_TABLE, g + 1))
                    }
                    data-testid="stepper-guests-plus"
                    aria-label="Aumentar número de pessoas"
                    className="w-11 h-11 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] disabled:opacity-35 disabled:cursor-not-allowed text-[#EA1D2C] hover:bg-[#EA1D2C] hover:text-white hover:border-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>

                <p
                  data-testid="stepper-avg-ticket-ref"
                  className="text-xs text-center text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
                >
                  Média de{' '}
                  <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                    R$ {roundedAvgTicket}/pessoa
                  </strong>
                  {draftGuests > 1 && (
                    <span>
                      {' '}
                      · Est. p/ {draftGuests} pessoas: ~R${' '}
                      {roundedAvgTicket * draftGuests}
                    </span>
                  )}
                </p>

                {draftGuests >= MAX_GUESTS_PER_TABLE && (
                  <p className="text-[11px] text-center text-[#6B7280] dark:text-[#A1A1AA]">
                    Limite de {MAX_GUESTS_PER_TABLE} pessoas por reserva atingido.
                  </p>
                )}
              </div>

              {/* Section: Data (4 horizontal upcoming day cards) */}
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Data
                </p>
                <div
                  className="grid grid-cols-4 gap-2"
                  role="radiogroup"
                  aria-label="Escolher data da reserva"
                >
                  {upcomingDays.map((day) => {
                    const selected = draftDayIso === day.iso;
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`day-card-${day.iso}`}
                        onClick={() => setDraftDayIso(day.iso)}
                        className={`py-3 px-2 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                          selected
                            ? 'bg-white dark:bg-[#18181B] border-[#EA1D2C] text-[#EA1D2C] shadow-xs'
                            : 'bg-white dark:bg-[#18181B] border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C]/50'
                        }`}
                      >
                        <span className="block font-display text-xl font-extrabold tabular-nums leading-tight">
                          {day.dayNumber}
                        </span>
                        <span
                          className={`block text-[11px] mt-0.5 truncate ${
                            selected
                              ? 'text-[#EA1D2C] font-semibold'
                              : 'text-[#6B7280] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {day.weekday}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary CTA: Atualizar */}
              <button
                type="button"
                onClick={applyPeopleDateDraft}
                data-testid="reservation-update-btn"
                className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white font-display font-semibold text-sm transition-colors cursor-pointer"
              >
                Atualizar
              </button>
            </motion.div>
          )}

          {/* TELA B — Algum pedido especial? */}
          {step === 'specialRequest' && (
            <motion.div
              key="step-special"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 14 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 pt-2 pb-6 space-y-5"
              data-testid="reservation-step-special"
            >
              {/* Header with Circular Back Button */}
              <div className="relative flex items-center justify-center min-h-[40px]">
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  aria-label="Voltar para horários"
                  className="absolute left-0 top-0 w-10 h-10 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="text-center px-10">
                  <h2
                    id="reservation-sheet-title"
                    className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5]"
                  >
                    Algum pedido especial?
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                    {guests} {guests === 1 ? 'pessoa' : 'pessoas'} · {activeDay.shortDate} às{' '}
                    {selectedTime}
                  </p>
                </div>
              </div>

              {/* Ambiente de preferência */}
              <div className="space-y-2.5">
                <p className="text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Ambiente de preferência
                </p>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="Escolher ambiente de preferência"
                >
                  {SEATING_AREAS.map((area) => {
                    const active = seatingArea === area;
                    return (
                      <button
                        key={area}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setSeatingArea(area)}
                        className={`h-10 px-4 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                            : 'bg-white dark:bg-[#18181B] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#1A1A1A]/40'
                        }`}
                      >
                        {area}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Observação */}
              <div className="space-y-2">
                <label
                  htmlFor="reservation-special-note"
                  className="block text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]"
                >
                  Observação
                </label>
                <textarea
                  id="reservation-special-note"
                  rows={3}
                  maxLength={140}
                  value={specialNote}
                  onChange={(e) => setSpecialNote(e.target.value)}
                  placeholder="Adicione alguma observação ou pedido especial..."
                  className="w-full rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] px-4 py-3 text-sm text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C] resize-none transition-colors"
                />
              </div>

              {/* Dynamic Confirm CTA */}
              <button
                type="button"
                onClick={handleConfirmFinal}
                data-testid="reservation-confirm-btn"
                className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white font-display font-semibold text-sm transition-colors cursor-pointer"
              >
                {specialNote.trim().length > 0
                  ? 'Confirmar reserva'
                  : 'Nenhum, confirmar reserva'}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
