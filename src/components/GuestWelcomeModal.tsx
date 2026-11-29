import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Users,
  MapPin,
  Clock,
  Receipt,
  UserPlus,
  ArrowRight,
  Gift,
  Lock,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { DIETARY_RESTRICTIONS } from '../data/mockData.ts';
import type {
  DietaryRestriction,
  OrderItem,
  Reservation,
} from '../types/journey.ts';
import {
  buildGuestOccupiedWarningMessage,
  getGuestInitials,
  getSelectableWelcomeGuests,
  isGuestClaimedByOtherSession,
  MAX_GUESTS_PER_TABLE,
} from '../utils/metrics.ts';

export interface SelectGuestAttemptResult {
  ok: boolean;
  blockedName?: string;
}

interface GuestWelcomeModalProps {
  reservation: Reservation;
  orderItems: OrderItem[];
  mySessionId: string;
  onSelectExistingGuest: (
    guestId: string
  ) => Promise<SelectGuestAttemptResult> | SelectGuestAttemptResult;
  onClaimBlankGuest: (
    guestId: string,
    name: string,
    restrictions: DietaryRestriction[]
  ) => Promise<void> | void;
  onJoinAsNewGuest: (
    name: string,
    restrictions: DietaryRestriction[]
  ) => Promise<void> | void;
}

export function GuestWelcomeModal({
  reservation,
  orderItems,
  mySessionId,
  onSelectExistingGuest,
  onClaimBlankGuest,
  onJoinAsNewGuest,
}: GuestWelcomeModalProps) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customRestrictions, setCustomRestrictions] = useState<DietaryRestriction[]>([]);
  const [occupiedWarningName, setOccupiedWarningName] = useState<string | null>(null);
  const [warningPulseKey, setWarningPulseKey] = useState(0);
  const [checkingGuestId, setCheckingGuestId] = useState<string | null>(null);
  const [isSubmittingCustom, setIsSubmittingCustom] = useState(false);
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissOccupiedWarning = () => {
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
      warningTimerRef.current = null;
    }
    setOccupiedWarningName(null);
  };

  const triggerOccupiedWarning = (guestName: string) => {
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current);
    }
    setOccupiedWarningName(guestName);
    setWarningPulseKey((prev) => prev + 1);
    warningTimerRef.current = setTimeout(() => {
      setOccupiedWarningName(null);
      warningTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) {
        clearTimeout(warningTimerRef.current);
      }
    };
  }, []);

  const totalItemsCount = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  // NEVER list the reservation Host/Titular as a selectable option for invited guests
  const namedGuests = getSelectableWelcomeGuests(reservation.tableGuests);
  const openBlankSlots = reservation.tableGuests.filter(
    (g) =>
      !g.isHost &&
      g.name.trim().length === 0 &&
      !isGuestClaimedByOtherSession(g, mySessionId)
  );
  const firstBlankSlot = openBlankSlots[0] ?? null;
  const canAddCustom = reservation.tableGuests.length < MAX_GUESTS_PER_TABLE;
  const shouldRenderNameForm =
    Boolean(firstBlankSlot) ||
    showCustomForm ||
    (namedGuests.length === 0 && canAddCustom);

  const toggleCustomRestriction = (restriction: DietaryRestriction) => {
    setCustomRestrictions((prev) =>
      prev.includes(restriction)
        ? prev.filter((r) => r !== restriction)
        : [...prev, restriction]
    );
  };

  const handleGuestCardClick = async (guestId: string, guestName: string, occupied: boolean) => {
    if (checkingGuestId || isSubmittingCustom) return;
    if (occupied) {
      triggerOccupiedWarning(guestName);
      return;
    }
    dismissOccupiedWarning();
    setCheckingGuestId(guestId);
    try {
      const result = await onSelectExistingGuest(guestId);
      if (!result.ok && result.blockedName) {
        triggerOccupiedWarning(result.blockedName);
      }
    } finally {
      setCheckingGuestId(null);
    }
  };

  const handleCustomSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed || isSubmittingCustom || checkingGuestId) return;
    dismissOccupiedWarning();
    setIsSubmittingCustom(true);
    try {
      if (firstBlankSlot) {
        await onClaimBlankGuest(firstBlankSlot.id, trimmed, customRestrictions);
      } else {
        await onJoinAsNewGuest(trimmed, customRestrictions);
      }
    } finally {
      setIsSubmittingCustom(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-welcome-title"
      data-testid="guest-welcome-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-md w-full max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] shadow-2xl transition-colors duration-300"
      >
        <div className="pt-3 pb-1 flex justify-center">
          <span
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-[#D4D1C9] dark:bg-[#3F3F46]"
          />
        </div>

        <div className="px-5 pt-2 pb-6 space-y-5">
          {/* Header */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Convite da mesa · {reservation.code}</span>
            </p>
            <h2
              id="guest-welcome-title"
              className="font-display text-2xl font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-tight"
            >
              Você entrou na mesa!
            </h2>
            <p className="text-sm text-[#6B7280] dark:text-[#A1A1AA]">
              Mesa reservada no{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                {reservation.restaurantName}
              </strong>{' '}
              · {reservation.dateLabel} às {reservation.timeSlot}
            </p>
          </div>

          {/* Compact Context Card */}
          <div className="rounded-2xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 text-[#6B7280] dark:text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {reservation.neighborhood} · {reservation.cuisine}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 shrink-0 tabular-nums font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                <Clock className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
                <span>{reservation.timeSlot}</span>
              </span>
            </div>

            {reservation.bookingBenefit && (
              <p className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Benefício garantido: {reservation.bookingBenefit.badge}</span>
              </p>
            )}

            {totalItemsCount > 0 && (
              <p
                data-testid="guest-welcome-items-count"
                className="pt-1.5 border-t border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#E4E4E7] font-medium flex items-center gap-1.5"
              >
                <Receipt className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0" aria-hidden="true" />
                <span>
                  Já {totalItemsCount === 1 ? 'tem 1 item' : `têm ${totalItemsCount} itens`} na
                  comanda da mesa.
                </span>
              </p>
            )}
          </div>

          {/* Question: Quem é você na mesa? */}
          <div className="space-y-3">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
              Quem é você na mesa?
            </h3>

            {/* Occupied guest warning banner with subtle shake animation */}
            <AnimatePresence mode="wait">
              {occupiedWarningName && (
                <motion.div
                  key={warningPulseKey}
                  role="alert"
                  data-testid="welcome-occupied-alert"
                  initial={{ opacity: 0, y: -4, x: 0 }}
                  animate={{ opacity: 1, y: 0, x: [0, -6, 6, -4, 4, 0] }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.36 }}
                  className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800/80 text-red-900 dark:text-red-100 flex items-start gap-2.5 text-xs leading-relaxed shadow-xs"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-[#EA1D2C] dark:text-red-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="font-medium">
                    {buildGuestOccupiedWarningMessage(occupiedWarningName)}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Only render quick-pick buttons for already-named participants (never empty buttons!) */}
            {namedGuests.length > 0 && (
              <div
                className={`grid gap-2 ${
                  namedGuests.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                }`}
              >
                {namedGuests.map((guest) => {
                  const isOccupied = isGuestClaimedByOtherSession(guest, mySessionId);
                  const isCheckingThis = checkingGuestId === guest.id;
                  return (
                    <button
                      key={guest.id}
                      type="button"
                      data-testid={`welcome-pick-guest-${guest.id}`}
                      data-occupied={isOccupied ? 'true' : 'false'}
                      aria-disabled={isOccupied || Boolean(checkingGuestId)}
                      onClick={() =>
                        void handleGuestCardClick(guest.id, guest.name, isOccupied)
                      }
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                        isOccupied
                          ? 'opacity-55 bg-[#F4F3EF] dark:bg-[#141417] border-[#D9D6CE] dark:border-[#27272A] cursor-not-allowed'
                          : 'bg-white dark:bg-[#18181B] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C] cursor-pointer'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                          isOccupied
                            ? 'bg-[#E5E3DC] dark:bg-[#27272A] text-[#6B7280] dark:text-[#A1A1AA]'
                            : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5]'
                        }`}
                      >
                        {isCheckingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA1D2C]" />
                        ) : isOccupied ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          getGuestInitials(guest.name)
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                          {guest.name}
                        </span>
                        {isOccupied ? (
                          <span
                            data-testid={`welcome-guest-occupied-badge-${guest.id}`}
                            className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 dark:text-amber-300"
                          >
                            <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>Já está na mesa</span>
                          </span>
                        ) : isCheckingThis ? (
                          <span className="block text-[10px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                            Verificando mesa...
                          </span>
                        ) : guest.restrictions.length > 0 ? (
                          <span className="block text-[10px] text-emerald-700 dark:text-emerald-400 truncate">
                            {guest.restrictions.join(' · ')}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {!firstBlankSlot && canAddCustom && !showCustomForm && (
              <button
                type="button"
                onClick={() => {
                  dismissOccupiedWarning();
                  setShowCustomForm(true);
                }}
                data-testid="welcome-other-name-btn"
                className="w-full h-11 rounded-xl border border-dashed border-[#D4D1C9] dark:border-[#3F3F46] bg-white/70 dark:bg-[#18181B]/60 hover:border-[#EA1D2C] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
                <span>Outro nome</span>
              </button>
            )}

            {shouldRenderNameForm && (
              <form
                onSubmit={(e) => void handleCustomSubmit(e)}
                data-testid="welcome-name-form"
                className="p-3.5 rounded-2xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] space-y-3"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-guest-name"
                    className="block text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]"
                  >
                    {firstBlankSlot
                      ? 'Seu nome para ocupar um lugar na mesa'
                      : 'Seu nome na mesa'}
                  </label>
                  <input
                    id="custom-guest-name"
                    data-testid="welcome-claim-name-input"
                    type="text"
                    required
                    maxLength={24}
                    value={customName}
                    onChange={(e) => {
                      if (occupiedWarningName) dismissOccupiedWarning();
                      setCustomName(e.target.value);
                    }}
                    placeholder="Digite seu nome para entrar na mesa"
                    className="w-full h-10 px-3 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-sm text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C]"
                  />
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                    Alguma restrição alimentar? (opcional)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {DIETARY_RESTRICTIONS.map((restriction) => {
                      const active = customRestrictions.includes(restriction);
                      return (
                        <button
                          key={restriction}
                          type="button"
                          onClick={() => toggleCustomRestriction(restriction)}
                          aria-pressed={active}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                              : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A]'
                          }`}
                        >
                          {restriction}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!customName.trim() || isSubmittingCustom || Boolean(checkingGuestId)}
                  data-testid="welcome-claim-submit-btn"
                  className="w-full h-11 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-50 text-white font-display font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isSubmittingCustom ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Entrando na mesa...</span>
                    </>
                  ) : (
                    <>
                      <span>Entrar na mesa</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
