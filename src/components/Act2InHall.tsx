import { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Plus,
  Minus,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Utensils,
  Sparkles,
  Search,
  Users,
  User,
  Receipt,
  Gift,
  UserPlus,
  X,
  Lock,
} from 'lucide-react';
import { getMenuByRestaurantId } from '../data/mockData.ts';
import type {
  CloudSyncStatus,
  DietaryRestriction,
  MenuCategory,
  MenuItem,
  OrderItem,
  Reservation,
  SommelierRecommendation,
  TableGuest,
  TablePaymentRecord,
} from '../types/journey.ts';
import { getItemRestrictionViolations } from '../utils/dietary.ts';
import {
  calculateOrderMetrics,
  calculateTableSplit,
  canEditOrderItem,
  formatBRL,
  getDisplayGuestInitials,
  getDisplayGuestName,
  getDisplayGuestNameById,
  getGuestDisplayLabel,
  getPaymentMethodLabel,
} from '../utils/metrics.ts';
import { SommelierSheet } from './SommelierSheet.tsx';
import { TableInvitePanel } from './TableInvitePanel.tsx';

interface Act2InHallProps {
  reservation: Reservation;
  activeGuestId: string;
  isHostSession: boolean;
  orderItems: OrderItem[];
  onAddItem: (
    item: MenuItem,
    viaUpsellIA: boolean,
    sharedWithTable?: boolean
  ) => void;
  onDecrementItem: (menuItemId: number) => void;
  onIncrementOrderItemByIndex: (itemIndex: number) => void;
  onDecrementOrderItemByIndex: (itemIndex: number) => void;
  onToggleShareItem: (itemIndex: number) => void;
  onAddGuest: () => void;
  onRemoveGuest: () => boolean;
  onUpdateGuestName: (guestId: string, name: string, immediate?: boolean) => void;
  onToggleGuestRestriction: (
    guestId: string,
    restriction: DietaryRestriction
  ) => void;
  onOpenAsGuest: () => void;
  sommelierRecommendation: SommelierRecommendation | null;
  isLoadingSommelier: boolean;
  sommelierSheetOpen: boolean;
  sommelierTriggerDishName: string | null;
  onOpenSommelierSheet: () => void;
  onCloseSommelierSheet: () => void;
  joinedGuestNotice: string | null;
  onDismissJoinedGuestNotice: () => void;
  cloudSyncStatus: CloudSyncStatus;
  tablePayments: TablePaymentRecord[];
  onProceedToCheckout: () => void;
}

const CATEGORY_TABS: { key: MenuCategory; label: string }[] = [
  { key: 'Destaque', label: 'Destaques da Casa' },
  { key: 'Prato', label: 'Pratos Principais' },
  { key: 'Entrada', label: 'Entradas' },
  { key: 'Sobremesa', label: 'Sobremesas' },
  { key: 'Bebida', label: 'Bebidas' },
];

export function Act2InHall({
  reservation,
  activeGuestId,
  isHostSession,
  orderItems,
  onAddItem,
  onDecrementItem,
  onIncrementOrderItemByIndex,
  onDecrementOrderItemByIndex,
  onToggleShareItem,
  onAddGuest,
  onRemoveGuest,
  onUpdateGuestName,
  onToggleGuestRestriction,
  onOpenAsGuest,
  sommelierRecommendation,
  isLoadingSommelier,
  sommelierSheetOpen,
  sommelierTriggerDishName,
  onOpenSommelierSheet,
  onCloseSommelierSheet,
  joinedGuestNotice,
  onDismissJoinedGuestNotice,
  cloudSyncStatus,
  tablePayments,
  onProceedToCheckout,
}: Act2InHallProps) {
  const [activeCategory, setActiveCategory] = useState<MenuCategory>('Destaque');
  const [menuSearch, setMenuSearch] = useState('');
  const [hideIncompatible, setHideIncompatible] = useState(false);
  const [showComandaDrawer, setShowComandaDrawer] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  const tableGuests: TableGuest[] = useMemo(
    () =>
      reservation.tableGuests?.length > 0
        ? reservation.tableGuests
        : [
            {
              id: 'host',
              name: 'Você',
              isHost: true,
              restrictions: reservation.restrictions,
            },
          ],
    [reservation.tableGuests, reservation.restrictions]
  );

  const isCollaborative = tableGuests.length >= 2;
  const activeGuestIdxRaw = tableGuests.findIndex((g) => g.id === activeGuestId);
  const activeGuestIdx = activeGuestIdxRaw >= 0 ? activeGuestIdxRaw : 0;
  const activeGuest = tableGuests[activeGuestIdx] ?? tableGuests[0];
  const activeGuestLabel = getGuestDisplayLabel(activeGuest, activeGuestIdx);
  const activeGuestDisplayName = getDisplayGuestName(
    activeGuest,
    activeGuest.id,
    activeGuestIdx
  );
  const activeGuestInitials = getDisplayGuestInitials(
    activeGuest,
    activeGuest.id
  );
  const otherTableGuests = useMemo(
    () =>
      tableGuests
        .map((guest, idx) => ({ guest, idx }))
        .filter(({ guest }) => guest.id !== activeGuest.id),
    [tableGuests, activeGuest.id]
  );
  const activeRestrictions = activeGuest.restrictions;

  const menuItems = useMemo(
    () => getMenuByRestaurantId(reservation.restaurantId),
    [reservation.restaurantId]
  );
  const metrics = useMemo(
    () => calculateOrderMetrics(orderItems),
    [orderItems]
  );
  const split = useMemo(
    () => calculateTableSplit(orderItems, tableGuests),
    [orderItems, tableGuests]
  );

  const activeGuestSplit =
    split.byGuest.find((row) => row.guestId === activeGuest.id) ??
    split.byGuest[0];

  // Count how many recommended items haven't been added yet for the subtle badge on the floating pill
  const unaddedSommelierCount = useMemo(() => {
    if (!sommelierRecommendation) return 0;
    let count = 0;
    for (const slot of [
      sommelierRecommendation.drink,
      sommelierRecommendation.dessert,
    ]) {
      if (!slot) continue;
      const alreadyIn = orderItems.some(
        (o) =>
          o.menuItemId === slot.itemId &&
          (o.sharedWithTable || o.orderedByGuestId === activeGuest.id)
      );
      if (!alreadyIn) count += 1;
    }
    return count;
  }, [sommelierRecommendation, orderItems, activeGuest.id]);

  const countsByCategory = useMemo(() => {
    const map: Record<MenuCategory, number> = {
      Destaque: 0,
      Prato: 0,
      Entrada: 0,
      Sobremesa: 0,
      Bebida: 0,
    };
    for (const item of menuItems) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (!q && item.category !== activeCategory) return false;
      if (q) {
        const matchesText =
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q));
        if (!matchesText) return false;
      }
      if (
        hideIncompatible &&
        getItemRestrictionViolations(item, activeRestrictions).length > 0
      ) {
        return false;
      }
      return true;
    });
  }, [
    menuItems,
    activeCategory,
    menuSearch,
    hideIncompatible,
    activeRestrictions,
  ]);

  const getOrderQtyForActiveGuest = (menuItemId: number): number => {
    if (!isCollaborative) {
      return orderItems
        .filter((o) => o.menuItemId === menuItemId)
        .reduce((sum, o) => sum + o.quantity, 0);
    }
    return orderItems
      .filter(
        (o) =>
          o.menuItemId === menuItemId &&
          !o.sharedWithTable &&
          o.orderedByGuestId === activeGuest.id
      )
      .reduce((sum, o) => sum + o.quantity, 0);
  };

  const getOrderOwnersSummary = (menuItemId: number): string[] => {
    if (!isCollaborative) return [];
    const matching = orderItems.filter((o) => o.menuItemId === menuItemId);
    const labels: string[] = [];
    for (const o of matching) {
      if (o.sharedWithTable) {
        labels.push(`Mesa ÷${tableGuests.length} (${o.quantity}x)`);
      } else {
        const owner = getDisplayGuestNameById(
          tableGuests,
          o.orderedByGuestId,
          activeGuest.id,
          o.orderedByName,
          { short: true }
        );
        labels.push(`${owner} (${o.quantity}x)`);
      }
    }
    return labels;
  };

  const fullPayment = useMemo(
    () => tablePayments.find((p) => p.scope === 'full') ?? null,
    [tablePayments]
  );
  const fullPaymentPayerDisplayName = fullPayment
    ? getDisplayGuestNameById(
        tableGuests,
        fullPayment.payerGuestId,
        activeGuest.id,
        fullPayment.payerName,
        { short: true }
      )
    : '';
  const isTablePaidLocked = Boolean(fullPayment);

  const showFloatingSommelierPill =
    !isTablePaidLocked &&
    !sommelierSheetOpen &&
    (Boolean(sommelierRecommendation) || isLoadingSommelier);

  return (
    <section
      aria-label="No Salão e Cardápio da Mesa"
      className="flex flex-col min-h-full"
    >
      {/* Fixed/Sticky Top Banner when Host or another guest already paid the full table */}
      {fullPayment && (
        <div
          role="status"
          data-testid="act2-table-paid-banner"
          className="sticky top-0 z-30 border-b border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/95 dark:bg-emerald-950/95 backdrop-blur-md px-4 py-3 space-y-2.5 shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-emerald-900 dark:text-emerald-100 leading-snug">
                A conta da mesa já foi paga por {fullPaymentPayerDisplayName}!
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                {formatBRL(fullPayment.amount)} via {getPaymentMethodLabel(fullPayment.method)} · Novos itens bloqueados na comanda.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="act2-go-rate-btn"
            onClick={onProceedToCheckout}
            className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Avaliar e pegar meu cupom</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="p-4 pb-36 space-y-4 flex-1">
        {/* Subtle Onboarding Confirmation Banner when entering via ?mesa= link */}
        {joinedGuestNotice && (
          <div
            role="status"
            data-testid="joined-guest-notice"
            className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300"
          >
            <span className="font-medium">
              Você está pedindo como <strong>{joinedGuestNotice}</strong>
            </span>
            <button
              type="button"
              onClick={onDismissJoinedGuestNotice}
              aria-label="Fechar aviso"
              className="p-1 rounded-md hover:bg-emerald-200/40 dark:hover:bg-emerald-900/50 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Check-in Banner */}
        <div
          data-testid="checkin-banner"
          className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isCollaborative
                      ? 'Mesa colaborativa aberta'
                      : 'Você já está na mesa'}
                  </span>
                </p>
                <span
                  data-testid="cloud-sync-badge"
                  className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap ${
                    cloudSyncStatus === 'cloud'
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                      : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#6B7280] dark:text-[#A1A1AA]'
                  }`}
                >
                  <span aria-hidden="true">
                    {cloudSyncStatus === 'cloud' ? '🟢' : '⚪'}
                  </span>
                  <span>
                    {cloudSyncStatus === 'cloud'
                      ? 'Mesa ao vivo (nuvem)'
                      : 'Modo local'}
                  </span>
                </span>
              </div>
              <h1 className="font-display text-xl font-bold text-[#1A1A1A] dark:text-[#F4F4F5] mt-0.5 truncate">
                {reservation.restaurantName}
              </h1>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                {reservation.neighborhood} · {reservation.dateLabel} às{' '}
                {reservation.timeSlot} · {reservation.guests}{' '}
                {reservation.guests === 1 ? 'pessoa' : 'pessoas'}
                {reservation.seatingArea && reservation.seatingArea !== 'Principal'
                  ? ` · ${reservation.seatingArea}`
                  : ''}
              </p>
            </div>
            <div className="text-right shrink-0 space-y-1.5">
              <div>
                <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] block">
                  Reserva
                </span>
                <span className="font-display text-sm font-extrabold text-[#EA1D2C] tabular-nums">
                  {reservation.code}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                data-testid="open-in-hall-invite-btn"
                className="h-8 px-2.5 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C] text-[11px] font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] hover:text-[#EA1D2C] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserPlus className="w-3 h-3 text-[#EA1D2C]" aria-hidden="true" />
                <span>Convidar amigos</span>
              </button>
            </div>
          </div>

          {/* Guaranteed Reservation Benefit Pill */}
          {reservation.bookingBenefit && (
            <div
              data-testid="in-hall-booking-benefit"
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300"
            >
              <Gift className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className="truncate">
                <strong>{reservation.bookingBenefit.badge}</strong> garantido pela sua
                reserva
              </span>
            </div>
          )}

          {/* Locked Per-Device Session Identity + Read-Only Table Presence */}
          {isCollaborative && (
            <div
              data-testid="locked-session-block"
              className="pt-3 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-2.5"
            >
              <div
                data-testid="locked-session-header"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#EA1D2C]/8 dark:bg-[#EA1D2C]/14 border border-[#EA1D2C]/25"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-lg bg-[#EA1D2C] text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                  >
                    {activeGuestInitials || (
                      <User className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 leading-tight">
                    <span className="block text-[10px] font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                      Pedindo como:
                    </span>
                    <span
                      data-testid="locked-session-name"
                      className="block text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] truncate"
                    >
                      {activeGuestDisplayName}
                      {activeGuestSplit && activeGuestSplit.individualTotal > 0 && (
                        <span className="ml-1 font-normal text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                          · {formatBRL(activeGuestSplit.individualTotal)}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                <span
                  title="Sessão protegida neste aparelho"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap"
                >
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>Seu perfil</span>
                </span>
              </div>

              {otherTableGuests.length > 0 && (
                <div
                  data-testid="other-table-guests"
                  className="space-y-1.5"
                >
                  <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                    Também na mesa:
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap pointer-events-none select-none">
                    {otherTableGuests.map(({ guest, idx }) => {
                      const guestRow = split.byGuest.find(
                        (r) => r.guestId === guest.id
                      );
                      const otherLabel = getDisplayGuestName(
                        guest,
                        activeGuest.id,
                        idx
                      );
                      const otherInitials = getDisplayGuestInitials(
                        guest,
                        activeGuest.id
                      );
                      return (
                        <span
                          key={guest.id}
                          data-testid={`other-guest-chip-${guest.id}`}
                          className="h-8 pl-1.5 pr-2.5 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#E4E4E7] inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap"
                        >
                          <span
                            aria-hidden="true"
                            className="w-5 h-5 rounded-md bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[9px] font-bold flex items-center justify-center shrink-0"
                          >
                            {otherInitials || (
                              <User className="w-3 h-3 text-[#6B7280]" aria-hidden="true" />
                            )}
                          </span>
                          <span>{otherLabel}</span>
                          {guestRow && guestRow.individualTotal > 0 && (
                            <span className="text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                              · {formatBRL(guestRow.individualTotal)}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeRestrictions.length > 0 && (
            <div className="pt-2.5 border-t border-[#E8E6E1] dark:border-[#27272A] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-[#1A1A1A] dark:text-[#F4F4F5]">
                <ShieldCheck
                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  {isCollaborative && !activeGuest.isHost
                    ? `Restrições de ${activeGuestLabel}: `
                    : 'Restrições: '}
                  <strong>{activeRestrictions.join(' · ')}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHideIncompatible((prev) => !prev)}
                aria-pressed={hideIncompatible}
                className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  hideIncompatible
                    ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                    : 'border-[#E8E6E1] dark:border-[#27272A] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {hideIncompatible
                  ? 'Mostrando só seguras'
                  : 'Esconder com alerta'}
              </button>
            </div>
          )}
        </div>

        {/* Restaurant-Exclusive Complete Menu (cleanly right below banner — Sommelier now opens as Bottom Sheet!) */}
        <div className="space-y-3.5" data-testid="restaurant-menu">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-2">
              <Utensils className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
              <span>Cardápio da mesa</span>
            </h2>
            <span className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
              {menuItems.length} opções
            </span>
          </div>

          {/* Quick In-Menu Search */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="menu-quick-search" className="sr-only">
              Buscar no cardápio
            </label>
            <input
              id="menu-quick-search"
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              placeholder="Procurar prato, suco, água, vinho..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] text-xs text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#EA1D2C] transition-colors"
            />
          </div>

          {/* Category Filter Sub-Tabs */}
          {!menuSearch.trim() && (
            <div
              role="tablist"
              aria-label="Categorias do cardápio"
              className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
            >
              {CATEGORY_TABS.map((tab) => {
                const isSelected = activeCategory === tab.key;
                const count = countsByCategory[tab.key] ?? 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveCategory(tab.key)}
                    className={`h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5] font-semibold'
                        : 'bg-white dark:bg-[#18181B] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="opacity-70 tabular-nums">({count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Items List */}
          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-6 text-center space-y-2">
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                Nenhum item encontrado com esse filtro.
              </p>
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  className="text-xs font-semibold text-[#EA1D2C] hover:underline cursor-pointer"
                >
                  Limpar busca
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E8E6E1] dark:divide-[#27272A] rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden">
              {filteredItems.map((item) => {
                const qty = getOrderQtyForActiveGuest(item.id);
                const ownerLabels = getOrderOwnersSummary(item.id);
                const violations = getItemRestrictionViolations(
                  item,
                  activeRestrictions
                );
                const hasWarning = violations.length > 0;
                const isShareFriendly =
                  isCollaborative &&
                  (item.category === 'Entrada' ||
                    item.category === 'Bebida' ||
                    item.category === 'Sobremesa');

                return (
                  <div
                    key={item.id}
                    data-testid={`menu-item-${item.id}`}
                    className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                      hasWarning ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug">
                        {item.name}
                      </h3>
                      <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                        {item.description}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                        {item.tags.join(' · ')}
                      </p>

                      {hasWarning && (
                        <p
                          data-testid={`allergen-warning-${item.id}`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300 pt-0.5"
                        >
                          <AlertTriangle
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Atenção
                            {isCollaborative && !activeGuest.isHost
                              ? ` (${activeGuestLabel})`
                              : ''}
                            : {violations.join(' · ')}
                          </span>
                        </p>
                      )}

                      {ownerLabels.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {ownerLabels.map((lbl, idx) => (
                            <span
                              key={`${item.id}-owner-${idx}`}
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#E4E4E7]"
                            >
                              {lbl}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-3 pt-1 flex-wrap">
                        <p className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                          {formatBRL(item.price)}
                        </p>
                        {isShareFriendly && !isTablePaidLocked && (
                          <button
                            type="button"
                            onClick={() => onAddItem(item, false, true)}
                            data-testid={`share-item-btn-${item.id}`}
                            aria-label={`Pedir ${item.name} para dividir com a mesa`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA1D2C] hover:underline cursor-pointer"
                          >
                            <Users className="w-3 h-3" aria-hidden="true" />
                            <span>Dividir com a mesa</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Quantity Controls (>= 40px tap targets, locked when full table is paid) */}
                    <div className="shrink-0 flex items-center gap-1.5 self-center">
                      {qty > 0 ? (
                        <div className="flex items-center rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F]">
                          <button
                            type="button"
                            disabled={isTablePaidLocked}
                            onClick={() => onDecrementItem(item.id)}
                            aria-label={`Remover uma unidade de ${item.name}`}
                            className="w-10 h-10 flex items-center justify-center text-[#1A1A1A] dark:text-[#F4F4F5] hover:text-[#EA1D2C] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span
                            aria-live="polite"
                            className="w-6 text-center text-sm font-bold tabular-nums text-[#1A1A1A] dark:text-[#F4F4F5]"
                          >
                            {qty}
                          </span>
                          <button
                            type="button"
                            disabled={isTablePaidLocked}
                            onClick={() => onAddItem(item, false, false)}
                            aria-label={`Adicionar mais uma unidade de ${item.name}`}
                            className="w-10 h-10 flex items-center justify-center text-[#EA1D2C] hover:bg-[#EA1D2C]/10 disabled:opacity-40 disabled:cursor-not-allowed rounded-r-xl transition-colors cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isTablePaidLocked}
                          onClick={() => onAddItem(item, false, false)}
                          aria-label={`Adicionar ${item.name} para ${activeGuestLabel}`}
                          className="h-11 px-3.5 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:border-[#E8E6E1] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] hover:text-[#EA1D2C] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isTablePaidLocked ? 'Encerrada' : 'Pedir'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Bottom Container: Floating Dica da Casa Shortcut + Comanda Bar */}
      <div className="sticky bottom-0 z-20">
        {showFloatingSommelierPill && (
          <div className="px-4 pb-2 flex justify-center pointer-events-none">
            <button
              type="button"
              onClick={onOpenSommelierSheet}
              data-testid="reopen-sommelier-pill"
              className="pointer-events-auto h-10 px-4 rounded-full bg-[#1A1A1A] dark:bg-[#F4F4F5] text-white dark:text-[#0D0D0F] shadow-lg shadow-black/20 hover:opacity-95 text-xs font-display font-semibold inline-flex items-center gap-2 transition-all cursor-pointer"
            >
              <Sparkles
                className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0"
                aria-hidden="true"
              />
              <span>
                {isLoadingSommelier
                  ? 'Preparando Dica da Casa...'
                  : isCollaborative && !activeGuest.isHost
                    ? `Dica da Casa para ${activeGuestLabel}`
                    : 'Ver Dica da Casa'}
              </span>
              {!isLoadingSommelier && unaddedSommelierCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#EA1D2C] text-white text-[10px] font-bold tabular-nums">
                  {unaddedSommelierCount}
                </span>
              )}
            </button>
          </div>
        )}

        <div className="border-t border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] shadow-[0_-6px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.35)] transition-colors duration-500">
          {isCollaborative && showComandaDrawer && orderItems.length > 0 && (
            <div
              data-testid="collaborative-comanda-drawer"
              className="px-4 pt-3 pb-2 border-b border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] max-h-56 overflow-y-auto space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
                  <Receipt
                    className="w-3.5 h-3.5 text-[#EA1D2C]"
                    aria-hidden="true"
                  />
                  <span>Pedidos da mesa ({metrics.totalItems})</span>
                </p>
                <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Você só altera seus próprios itens
                </span>
              </div>

              <ul className="space-y-2">
                {orderItems.map((orderItem, index) => {
                  const isOwnItem = canEditOrderItem(orderItem, activeGuest.id);
                  const ownerShortName = getDisplayGuestNameById(
                    tableGuests,
                    orderItem.orderedByGuestId,
                    activeGuest.id,
                    orderItem.orderedByName,
                    { short: true }
                  );
                  const ownerTag = orderItem.sharedWithTable
                    ? isOwnItem
                      ? `Mesa ÷${tableGuests.length}`
                      : `Mesa ÷${tableGuests.length} · Pedido por ${ownerShortName}`
                    : isOwnItem
                      ? 'Seu pedido'
                      : `Pedido por ${ownerShortName}`;
                  return (
                    <li
                      key={`${orderItem.menuItemId}-${orderItem.orderedByGuestId}-${orderItem.sharedWithTable ? 'shared' : 'solo'}-${index}`}
                      data-testid={`comanda-item-row-${index}`}
                      data-own-item={isOwnItem ? 'true' : 'false'}
                      className="flex items-center justify-between gap-2 text-xs py-1"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <span className="block truncate font-medium text-[#1A1A1A] dark:text-[#E4E4E7]">
                          {orderItem.quantity}x {orderItem.name}
                        </span>
                        <span
                          className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            orderItem.sharedWithTable
                              ? 'bg-[#EA1D2C]/10 text-[#EA1D2C]'
                              : isOwnItem
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900/60'
                                : 'bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[#6B7280] dark:text-[#A1A1AA]'
                          }`}
                        >
                          {ownerTag}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isOwnItem && !isTablePaidLocked && (
                          <>
                            <div className="inline-flex items-center rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B]">
                              <button
                                type="button"
                                data-testid={`comanda-dec-${index}`}
                                onClick={() => onDecrementOrderItemByIndex(index)}
                                aria-label={`Diminuir quantidade de ${orderItem.name}`}
                                className="w-7 h-7 flex items-center justify-center text-[#1A1A1A] dark:text-[#F4F4F5] hover:text-[#EA1D2C] cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-5 text-center text-[11px] font-bold tabular-nums text-[#1A1A1A] dark:text-[#F4F4F5]">
                                {orderItem.quantity}
                              </span>
                              <button
                                type="button"
                                data-testid={`comanda-inc-${index}`}
                                onClick={() => onIncrementOrderItemByIndex(index)}
                                aria-label={`Aumentar quantidade de ${orderItem.name}`}
                                className="w-7 h-7 flex items-center justify-center text-[#EA1D2C] hover:bg-[#EA1D2C]/10 rounded-r-lg cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              data-testid={`comanda-share-toggle-${index}`}
                              onClick={() => onToggleShareItem(index)}
                              className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#EA1D2C] underline cursor-pointer whitespace-nowrap px-0.5"
                            >
                              {orderItem.sharedWithTable ? 'Individual' : 'Dividir'}
                            </button>
                          </>
                        )}
                        <span className="font-semibold tabular-nums text-[#1A1A1A] dark:text-[#F4F4F5] min-w-[54px] text-right">
                          {formatBRL(orderItem.price * orderItem.quantity)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Grouped Per-Person Summary + Grand Table Total */}
              <div
                data-testid="comanda-grouped-summary"
                className="pt-2.5 mt-1 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-1.5"
              >
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed tabular-nums">
                  {split.byGuest.map((row, idx) => {
                    const rowDisplayName = getDisplayGuestNameById(
                      tableGuests,
                      row.guestId,
                      activeGuest.id,
                      row.name,
                      { short: true }
                    );
                    return (
                      <span key={row.guestId}>
                        {idx > 0 && ' • '}
                        <strong className="text-[#1A1A1A] dark:text-[#E4E4E7]">
                          {rowDisplayName}:
                        </strong>{' '}
                        {formatBRL(row.individualTotal)}
                      </span>
                    );
                  })}
                  {split.sharedTotal > 0 && (
                    <span>
                      {' • '}
                      <strong className="text-[#EA1D2C]">
                        Dividido na mesa:
                      </strong>{' '}
                      {formatBRL(split.sharedTotal)}
                    </span>
                  )}
                </p>
                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                    Total geral da mesa
                  </span>
                  <span
                    data-testid="comanda-drawer-grand-total"
                    className="font-display font-extrabold text-[#EA1D2C] tabular-nums"
                  >
                    {formatBRL(split.tableTotal)}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              {isCollaborative ? (
                <>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p
                      data-testid="comanda-total"
                      className="font-display text-base font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-tight"
                    >
                      Total da mesa: {formatBRL(split.tableTotal)}
                    </p>
                    <span
                      data-testid="comanda-item-count"
                      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[10px] font-bold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums whitespace-nowrap"
                    >
                      {metrics.totalItems}{' '}
                      {metrics.totalItems === 1 ? 'item' : 'itens'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                      Sua parte:{' '}
                      <strong
                        data-testid="active-guest-share"
                        className="text-[#1A1A1A] dark:text-[#F4F4F5]"
                      >
                        {formatBRL(activeGuestSplit?.totalShare ?? 0)}
                      </strong>
                    </p>
                    {orderItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowComandaDrawer((prev) => !prev)}
                        data-testid="toggle-comanda-drawer"
                        className="text-[11px] font-semibold text-[#EA1D2C] inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>
                          {showComandaDrawer ? 'Ocultar' : 'Ver comanda'}
                        </span>
                        {showComandaDrawer ? (
                          <ChevronDown className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="w-3 h-3" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p
                    data-testid="comanda-item-count"
                    className="text-xs text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
                  >
                    Sua comanda ({metrics.totalItems}{' '}
                    {metrics.totalItems === 1 ? 'item' : 'itens'})
                  </p>
                  <p
                    data-testid="comanda-total"
                    className="font-display text-lg font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-tight"
                  >
                    {formatBRL(metrics.finalTicket)}
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              disabled={!isTablePaidLocked && metrics.totalItems === 0}
              onClick={onProceedToCheckout}
              className={`h-12 px-5 rounded-xl text-white font-display font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isTablePaidLocked
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-[#EA1D2C] hover:bg-[#C81522]'
              }`}
            >
              <span>{isTablePaidLocked ? 'Avaliar e cupom' : 'Fechar conta'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Automatic / On-Demand Sommelier Bottom Sheet */}
      {sommelierSheetOpen && (
        <SommelierSheet
          isOpen={sommelierSheetOpen}
          isLoading={isLoadingSommelier}
          triggerDishName={sommelierTriggerDishName}
          activeGuest={activeGuest}
          activeGuestLabel={activeGuestLabel}
          isCollaborative={isCollaborative}
          activeRestrictions={activeRestrictions}
          menuItems={menuItems}
          orderItems={orderItems}
          recommendation={sommelierRecommendation}
          onAddItem={onAddItem}
          onClose={onCloseSommelierSheet}
        />
      )}

      {/* In-Hall Invite Friends Modal (with live ?mesa= link carrying ordered items & 1..10 stepper) */}
      {showInviteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Convidar amigos para a mesa"
          data-testid="in-hall-invite-modal"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="max-w-md w-full max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Convidar amigos pra mesa
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                aria-label="Fechar convite da mesa"
                className="w-9 h-9 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <TableInvitePanel
              reservation={reservation}
              orderItems={orderItems}
              lockedGuestId={activeGuest.id}
              isHostSession={isHostSession}
              onAddGuest={onAddGuest}
              onRemoveGuest={onRemoveGuest}
              onUpdateGuestName={onUpdateGuestName}
              onToggleGuestRestriction={onToggleGuestRestriction}
              onOpenAsGuest={() => {
                setShowInviteModal(false);
                onOpenAsGuest();
              }}
              title="Link vivo da mesa"
            />
          </div>
        </div>
      )}
    </section>
  );
}
