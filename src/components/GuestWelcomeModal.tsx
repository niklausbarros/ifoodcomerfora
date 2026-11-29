import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  Users,
  MapPin,
  Clock,
  Receipt,
  UserPlus,
  ArrowRight,
  Gift,
} from 'lucide-react';
import { DIETARY_RESTRICTIONS } from '../data/mockData.ts';
import type {
  DietaryRestriction,
  OrderItem,
  Reservation,
} from '../types/journey.ts';
import {
  getGuestInitials,
  getSelectableWelcomeGuests,
  MAX_GUESTS_PER_TABLE,
} from '../utils/metrics.ts';

interface GuestWelcomeModalProps {
  reservation: Reservation;
  orderItems: OrderItem[];
  onSelectExistingGuest: (guestId: string) => void;
  onClaimBlankGuest: (
    guestId: string,
    name: string,
    restrictions: DietaryRestriction[]
  ) => void;
  onJoinAsNewGuest: (name: string, restrictions: DietaryRestriction[]) => void;
}

export function GuestWelcomeModal({
  reservation,
  orderItems,
  onSelectExistingGuest,
  onClaimBlankGuest,
  onJoinAsNewGuest,
}: GuestWelcomeModalProps) {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customRestrictions, setCustomRestrictions] = useState<DietaryRestriction[]>([]);

  const totalItemsCount = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  // NEVER list the reservation Host/Titular as a selectable option for invited guests
  const namedGuests = getSelectableWelcomeGuests(reservation.tableGuests);
  const openBlankSlots = reservation.tableGuests.filter(
    (g) => !g.isHost && g.name.trim().length === 0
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

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    if (firstBlankSlot) {
      onClaimBlankGuest(firstBlankSlot.id, trimmed, customRestrictions);
    } else {
      onJoinAsNewGuest(trimmed, customRestrictions);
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

            {/* Only render quick-pick buttons for already-named participants (never empty buttons!) */}
            {namedGuests.length > 0 && (
              <div
                className={`grid gap-2 ${
                  namedGuests.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                }`}
              >
                {namedGuests.map((guest) => (
                  <button
                    key={guest.id}
                    type="button"
                    data-testid={`welcome-pick-guest-${guest.id}`}
                    onClick={() => onSelectExistingGuest(guest.id)}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C] text-left flex items-center gap-2.5 transition-all cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        guest.isHost
                          ? 'bg-[#EA1D2C] text-white'
                          : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5]'
                      }`}
                    >
                      {getGuestInitials(guest.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                        {guest.isHost ? `${guest.name} (anfitrião)` : guest.name}
                      </span>
                      {guest.restrictions.length > 0 && (
                        <span className="block text-[10px] text-emerald-700 dark:text-emerald-400 truncate">
                          {guest.restrictions.join(' · ')}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {!firstBlankSlot && canAddCustom && !showCustomForm && (
              <button
                type="button"
                onClick={() => setShowCustomForm(true)}
                data-testid="welcome-other-name-btn"
                className="w-full h-11 rounded-xl border border-dashed border-[#D4D1C9] dark:border-[#3F3F46] bg-white/70 dark:bg-[#18181B]/60 hover:border-[#EA1D2C] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
                <span>Outro nome</span>
              </button>
            )}

            {shouldRenderNameForm && (
              <form
                onSubmit={handleCustomSubmit}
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
                    onChange={(e) => setCustomName(e.target.value)}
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
                  disabled={!customName.trim()}
                  data-testid="welcome-claim-submit-btn"
                  className="w-full h-11 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-50 text-white font-display font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Entrar na mesa</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
