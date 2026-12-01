import { useState, useEffect, useRef } from 'react';
import {
  Users,
  User,
  Minus,
  Plus,
  Link2,
  Check,
  SlidersHorizontal,
  UserPlus,
} from 'lucide-react';
import { DIETARY_RESTRICTIONS } from '../data/mockData.ts';
import type {
  DietaryRestriction,
  OrderItem,
  Reservation,
} from '../types/journey.ts';
import {
  canModifyGuestInInviteModal,
  getDisplayGuestInitials,
  getDisplayGuestName,
  MAX_GUESTS_PER_TABLE,
} from '../utils/metrics.ts';
import { buildTableInviteLink } from '../utils/tableInvite.ts';

interface TableInvitePanelProps {
  reservation: Reservation;
  orderItems: OrderItem[];
  lockedGuestId?: string;
  isHostSession?: boolean;
  onAddGuest: () => void;
  onRemoveGuest: () => boolean;
  onUpdateGuestName: (guestId: string, name: string, immediate?: boolean) => void;
  onToggleGuestRestriction: (guestId: string, restriction: DietaryRestriction) => void;
  onOpenAsGuest: () => void;
  title?: string;
}

export function TableInvitePanel({
  reservation,
  orderItems,
  lockedGuestId = 'host',
  isHostSession = true,
  onAddGuest,
  onRemoveGuest,
  onUpdateGuestName,
  onToggleGuestRestriction,
  onOpenAsGuest,
  title = 'Chame quem vai com você',
}: TableInvitePanelProps) {
  const [expandedGuestId, setExpandedGuestId] = useState<string | null>(null);
  const [inviteToastVisible, setInviteToastVisible] = useState(false);
  const [removeBlockedNotice, setRemoveBlockedNotice] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const tableGuests = reservation.tableGuests ?? [];
  const guestCount = tableGuests.length;
  const isSoloTable = guestCount <= 1;
  const visibleGuests = isSoloTable
    ? tableGuests.filter((g) => g.isHost).slice(0, 1)
    : tableGuests;
  const inviteLink = buildTableInviteLink(reservation, orderItems);

  const handleCopyInviteLink = () => {
    const freshLink = buildTableInviteLink(reservation, orderItems);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(freshLink).catch(() => {});
    }
    setInviteToastVisible(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setInviteToastVisible(false), 4500);
  };

  const handleDecrementGuest = () => {
    const removed = onRemoveGuest();
    if (!removed && guestCount > 1) {
      setRemoveBlockedNotice(true);
      setTimeout(() => setRemoveBlockedNotice(false), 3200);
    } else {
      setRemoveBlockedNotice(false);
    }
  };

  return (
    <div
      data-testid="invite-friends-block"
      className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] p-4 space-y-3"
    >
      <div className="space-y-0.5">
        <h2 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
          <span>{title}</span>
        </h2>
        <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
          {isHostSession
            ? 'Adicione ou edite quem vai à mesa — o link já leva a reserva e os pratos da comanda.'
            : 'Copie o link para chamar mais amigos ou atualize suas próprias restrições alimentares.'}
        </p>
      </div>

      {/* Host-only Compact - | X pessoas (máx. 10) | + Stepper */}
      {isHostSession ? (
        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A]">
          <button
            type="button"
            disabled={guestCount <= 1}
            onClick={handleDecrementGuest}
            data-testid="invite-stepper-minus"
            aria-label="Remover último convidado"
            className="w-9 h-9 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] disabled:opacity-35 disabled:cursor-not-allowed text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] hover:text-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Minus className="w-4 h-4" />
          </button>

          <span
            data-testid="invite-stepper-count"
            aria-live="polite"
            className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums text-center"
          >
            {isSoloTable ? '1 pessoa (solo)' : `${guestCount} pessoas`}{' '}
            <span className="font-normal text-[#6B7280] dark:text-[#A1A1AA]">
              (máx. {MAX_GUESTS_PER_TABLE})
            </span>
          </span>

          <button
            type="button"
            disabled={guestCount >= MAX_GUESTS_PER_TABLE}
            onClick={() => {
              setRemoveBlockedNotice(false);
              onAddGuest();
            }}
            data-testid="invite-stepper-plus"
            aria-label="Adicionar mais um convidado"
            className="w-9 h-9 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] disabled:opacity-35 disabled:cursor-not-allowed text-[#EA1D2C] hover:bg-[#EA1D2C] hover:text-white hover:border-[#EA1D2C] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div
          data-testid="invite-guest-readonly-count"
          className="px-3 py-2 rounded-xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums flex items-center justify-between"
        >
          <span>
            Mesa para {guestCount} {guestCount === 1 ? 'pessoa' : 'pessoas'}
          </span>
          <span className="text-[11px] font-normal text-[#6B7280] dark:text-[#A1A1AA]">
            Apenas o anfitrião altera vagas
          </span>
        </div>
      )}

      {removeBlockedNotice && isHostSession && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 px-1">
          Todos os convidados já têm itens na comanda — remova o pedido antes de tirar alguém da mesa.
        </p>
      )}

      {/* Guests List (Host edits names/restrictions; Guests see read-only list & edit ONLY own restrictions) */}
      <ul
        className={`space-y-2 ${
          guestCount >= 6 ? 'max-h-52 overflow-y-auto pr-1' : ''
        }`}
      >
        {visibleGuests.map((guest, index) => {
          const permissions = canModifyGuestInInviteModal(
            guest,
            lockedGuestId,
            isHostSession
          );
          const isExpanded =
            permissions.canEditRestrictions && expandedGuestId === guest.id;
          const hasName = guest.name.trim().length > 0;
          const initials = getDisplayGuestInitials(guest, lockedGuestId);
          const displayLabel = getDisplayGuestName(guest, lockedGuestId, index);
          const isSelf = guest.id === lockedGuestId;
          return (
            <li
              key={guest.id}
              data-testid={`invite-guest-row-${guest.id}`}
              className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-2.5 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={`w-8 h-8 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                    isSelf
                      ? 'bg-[#EA1D2C] text-white'
                      : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5]'
                  }`}
                >
                  {initials ? (
                    initials
                  ) : (
                    <User
                      data-testid={`guest-avatar-empty-${guest.id}`}
                      className="w-4 h-4 text-[#6B7280] dark:text-[#A1A1AA]"
                    />
                  )}
                </span>

                {permissions.canEditName ? (
                  <div className="flex-1 min-w-0">
                    <label htmlFor={`guest-name-${guest.id}`} className="sr-only">
                      Nome do participante {index + 1}
                    </label>
                    <input
                      id={`guest-name-${guest.id}`}
                      data-testid={`guest-name-input-${guest.id}`}
                      type="text"
                      value={guest.name}
                      maxLength={24}
                      onChange={(e) => onUpdateGuestName(guest.id, e.target.value)}
                      onBlur={(e) => onUpdateGuestName(guest.id, e.target.value, true)}
                      placeholder="Nome do convidado..."
                      className={`w-full h-8 px-2 rounded-lg border bg-transparent text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:font-normal placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C] transition-colors ${
                        hasName
                          ? 'border-transparent hover:border-[#E8E6E1] dark:hover:border-[#27272A]'
                          : 'border-[#E8E6E1] dark:border-[#27272A]'
                      }`}
                    />
                    {guest.restrictions.length > 0 && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 px-2 truncate">
                        {guest.restrictions.join(' · ')}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{displayLabel}</span>
                      {reservation.isBirthdayReservation &&
                        (guest.isBirthdayPerson || guest.isHost) && (
                          <span
                            data-testid="invite-panel-birthday-badge"
                            className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800/80 text-[10px] font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap"
                          >
                            🎂 Aniversariante
                          </span>
                        )}
                    </p>
                    {guest.restrictions.length > 0 && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                        {guest.restrictions.join(' · ')}
                      </p>
                    )}
                  </div>
                )}

                {permissions.canEditRestrictions && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGuestId((prev) =>
                        prev === guest.id ? null : guest.id
                      )
                    }
                    aria-expanded={isExpanded}
                    aria-label={`Restrições alimentares de ${displayLabel}`}
                    data-testid={`guest-restriction-toggle-${guest.id}`}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                      isExpanded || guest.restrictions.length > 0
                        ? 'border-[#1A1A1A] dark:border-[#F4F4F5] text-[#1A1A1A] dark:text-[#F4F4F5] bg-[#FAF9F6] dark:bg-[#0D0D0F]'
                        : 'border-[#E8E6E1] dark:border-[#27272A] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                    <span>
                      {guest.restrictions.length > 0
                        ? `${guest.restrictions.length} restriç.`
                        : 'Restrição'}
                    </span>
                  </button>
                )}
              </div>

              {isExpanded && (
                <div
                  className="flex flex-wrap gap-1.5 pt-1.5 border-t border-[#E8E6E1] dark:border-[#27272A]"
                  role="group"
                  aria-label={`Escolher restrições de ${displayLabel}`}
                >
                  {DIETARY_RESTRICTIONS.map((restriction) => {
                    const active = guest.restrictions.includes(restriction);
                    return (
                      <button
                        key={restriction}
                        type="button"
                        onClick={() => onToggleGuestRestriction(guest.id, restriction)}
                        aria-pressed={active}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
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
              )}
            </li>
          );
        })}
      </ul>

      {/* Action Buttons: Hidden for Solo (1 pessoa), shown for 2+ pessoas */}
      {isSoloTable ? (
        <p
          data-testid="solo-invite-hint"
          className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] text-center leading-snug px-1"
        >
          Vai com mais alguém? Toque no + acima para adicionar acompanhantes e gerar o link da mesa.
        </p>
      ) : (
        <>
          <div
            className={`grid gap-2 ${
              isHostSession ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            <button
              type="button"
              onClick={handleCopyInviteLink}
              data-testid="copy-table-link-btn"
              className="h-11 px-3 rounded-xl border border-[#EA1D2C]/45 bg-white dark:bg-[#18181B] hover:border-[#EA1D2C] text-[#EA1D2C] font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {inviteToastVisible ? (
                <>
                  <Check
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-400">Link copiado!</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Copiar link da mesa</span>
                </>
              )}
            </button>

            {isHostSession && (
              <button
                type="button"
                onClick={onOpenAsGuest}
                data-testid="open-as-guest-btn"
                className="h-11 px-3 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#1A1A1A]/40 dark:hover:border-[#F4F4F5]/40 text-[#1A1A1A] dark:text-[#F4F4F5] font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4 text-[#EA1D2C] shrink-0" aria-hidden="true" />
                <span>Abrir como convidado</span>
              </button>
            )}
          </div>

          <p
            data-testid="invite-link-preview"
            className="text-[10px] text-[#6B7280] dark:text-[#A1A1AA] truncate text-center"
            title={inviteLink}
          >
            {inviteLink}
          </p>

          {inviteToastVisible && (
            <div
              role="status"
              aria-live="polite"
              data-testid="invite-link-toast"
              className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed"
            >
              Link copiado! Mande no grupo do WhatsApp pra cada um pedir pelo seu celular.
            </div>
          )}
        </>
      )}
    </div>
  );
}
