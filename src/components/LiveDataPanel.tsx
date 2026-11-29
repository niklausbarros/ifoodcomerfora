import { useState, useMemo } from 'react';
import {
  CalendarCheck2,
  TrendingUp,
  Gift,
  History,
  Copy,
  Check,
  Star,
  Cpu,
  ShieldAlert,
  X,
  Calculator,
  Users,
  Share2,
  Trash2,
  PanelRightClose,
} from 'lucide-react';
import { getRestaurantById } from '../data/mockData.ts';
import type {
  AiSource,
  BirthdayCrmOptIn,
  CloudSyncStatus,
  CrmCampaign,
  JourneyAct,
  OrderItem,
  Reservation,
  SavedBenefit,
  TablePaymentRecord,
  TableReview,
  VisitHistoryRecord,
} from '../types/journey.ts';
import {
  calculateBirthdayBenefitSummary,
  calculateOrderMetrics,
  calculateTableEconomicsSummary,
  calculateTableSplit,
  computeTablePaymentStatus,
  computeTableTransparencyAndBirthdayCheckout,
  formatBRL,
  getPaymentMethodLabel,
} from '../utils/metrics.ts';

interface LiveDataPanelProps {
  aiSource: AiSource;
  cloudSyncStatus: CloudSyncStatus;
  activeAct?: JourneyAct;
  payFullTable?: boolean;
  reservation: Reservation | null;
  orderItems: OrderItem[];
  tableReviews: TableReview[];
  tablePayments: TablePaymentRecord[];
  birthdayOptIns?: BirthdayCrmOptIn[];
  lastCampaign: CrmCampaign | null;
  savedBenefits: SavedBenefit[];
  visitHistory: VisitHistoryRecord[];
  onClearVisitHistory?: () => void;
  onMinimizeDesktop?: () => void;
  onCloseMobileDrawer?: () => void;
  onOpenBiDashboard?: () => void;
}

export function LiveDataPanel({
  aiSource,
  cloudSyncStatus,
  activeAct,
  payFullTable = false,
  reservation,
  orderItems,
  tableReviews,
  tablePayments,
  birthdayOptIns = [],
  lastCampaign,
  savedBenefits,
  visitHistory,
  onClearVisitHistory,
  onMinimizeDesktop,
  onCloseMobileDrawer,
  onOpenBiDashboard,
}: LiveDataPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const metrics = useMemo(
    () => calculateOrderMetrics(orderItems),
    [orderItems]
  );
  const tableGuests = useMemo(
    () => reservation?.tableGuests ?? [],
    [reservation?.tableGuests]
  );
  const isCollaborative = tableGuests.length >= 2;
  const fullSplit = useMemo(
    () => calculateTableSplit(orderItems, tableGuests),
    [orderItems, tableGuests]
  );
  const split = isCollaborative ? fullSplit : null;
  const restaurant = useMemo(
    () => (reservation ? getRestaurantById(reservation.restaurantId) : null),
    [reservation]
  );
  const birthdaySummary = useMemo(
    () =>
      calculateBirthdayBenefitSummary({
        isBirthdayReservation: reservation?.isBirthdayReservation,
        restaurantBirthdayEligible: Boolean(restaurant?.birthdayFreeFor8),
        birthdayMaxCap:
          reservation?.birthdayMaxCap ?? restaurant?.birthdayMaxCap,
        tableGuests,
        split: fullSplit,
      }),
    [
      reservation?.isBirthdayReservation,
      reservation?.birthdayMaxCap,
      restaurant?.birthdayFreeFor8,
      restaurant?.birthdayMaxCap,
      tableGuests,
      fullSplit,
    ]
  );
  const paymentStatus = useMemo(
    () =>
      computeTablePaymentStatus(
        tablePayments,
        tableGuests,
        fullSplit,
        birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : undefined
      ),
    [tablePayments, tableGuests, fullSplit, birthdaySummary.isGoalReached, birthdaySummary.netTableTotal]
  );
  const transparency = useMemo(
    () =>
      computeTableTransparencyAndBirthdayCheckout({
        tableGuests,
        split: fullSplit,
        paymentStatus,
        birthdaySummary,
        activeGuestId: tableGuests[0]?.id ?? 'host',
        isBirthdayReservation: reservation?.isBirthdayReservation,
        birthdayHostName: reservation?.birthdayHostName,
      }),
    [
      tableGuests,
      fullSplit,
      paymentStatus,
      birthdaySummary,
      reservation?.isBirthdayReservation,
      reservation?.birthdayHostName,
    ]
  );
  const isTableSettled =
    paymentStatus.isFullySettled ||
    (tablePayments.length > 0 && transparency.pendingRows.length === 0);
  const realTableTotal = birthdaySummary.isGoalReached
    ? birthdaySummary.netTableTotal
    : split
      ? split.tableTotal
      : metrics.finalTicket;
  const tableEconomics = useMemo(
    () =>
      tableReviews.length > 0
        ? calculateTableEconomicsSummary(
            tableReviews,
            realTableTotal,
            tablePayments
          )
        : null,
    [tableReviews, realTableTotal, tablePayments]
  );

  const baseRatio =
    metrics.finalTicket > 0 ? Math.round((metrics.baseTicket / metrics.finalTicket) * 100) : 0;
  const aiRatio = metrics.finalTicket > 0 ? 100 - baseRatio : 0;

  // Show business return calculation from current generated coupon or most recently saved coupon
  const activeEconomics =
    lastCampaign?.economics ?? savedBenefits[0]?.economics ?? null;
  const activeCouponRestaurant =
    lastCampaign && reservation
      ? reservation.restaurantName
      : savedBenefits[0]?.restaurantName ?? null;

  const handleCopy = (id: string, code: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <aside
      aria-label="Painel de Dados e Métricas ao Vivo"
      data-testid="live-data-panel"
      className="space-y-4"
    >
      {/* Panel Header + Discreet BI Entry & AI Mode Indicator */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-tight">
              Painel de Dados &amp; Métricas ao Vivo
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
              Sincronização na nuvem + localStorage e impacto de negócio
            </p>
          </div>
          {onCloseMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              aria-label="Fechar painel Dados e Benefícios"
              className="w-10 h-10 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] flex items-center justify-center text-[#1A1A1A] dark:text-[#F4F4F5] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            data-testid="ai-source-indicator"
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-lg border whitespace-nowrap ${
              aiSource === 'gemini'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
            }`}
          >
            {aiSource === 'gemini' ? (
              <>
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>IA Gemini Ativa</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Modo Contingência Local</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenBiDashboard && (
              <button
                type="button"
                data-testid="open-bi-dashboard-button"
                onClick={onOpenBiDashboard}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#EA1D2C]/40 dark:border-[#EA1D2C]/50 bg-[#EA1D2C]/5 dark:bg-[#EA1D2C]/15 hover:bg-[#EA1D2C] hover:text-white text-xs font-semibold text-[#EA1D2C] dark:text-red-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span aria-hidden="true">📊</span>
                <span>Painel BI</span>
              </button>
            )}

            {onMinimizeDesktop && (
              <button
                type="button"
                data-testid="minimize-data-panel-button"
                onClick={onMinimizeDesktop}
                title="Minimizar painel Dados & Benefícios"
                aria-label="Minimizar painel Dados e Benefícios"
                className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:border-[#EA1D2C]/50 text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] transition-colors cursor-pointer whitespace-nowrap"
              >
                <PanelRightClose className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Minimizar</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 1. Active Reservation (localStorage) */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-2.5 transition-colors duration-500">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
            <CalendarCheck2 className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
            <span>Reserva ativa</span>
          </h3>
          <div className="flex items-center gap-2">
            {reservation && (
              <span
                data-testid="panel-cloud-sync-badge"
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
            )}
            <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
              {reservation ? reservation.code : 'Aguardando Ato 1'}
            </span>
          </div>
        </div>

        {reservation ? (
          <div className="space-y-1.5 text-xs">
            <p className="font-display text-sm font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
              {reservation.restaurantName}
            </p>
            <p className="text-[#6B7280] dark:text-[#A1A1AA]">
              {reservation.neighborhood} · {reservation.timeSlot} · {reservation.guests}{' '}
              {reservation.guests === 1 ? 'pessoa' : 'pessoas'}
            </p>
            <p className="text-[#6B7280] dark:text-[#A1A1AA]">
              Restrições:{' '}
              <span className="text-[#1A1A1A] dark:text-[#E4E4E7] font-medium">
                {reservation.restrictions.length > 0
                  ? reservation.restrictions.join(' · ')
                  : 'Nenhuma informada'}
              </span>
            </p>
            {(orderItems.length > 0 || tablePayments.length > 0) && (
              <div
                data-testid="panel-live-payment-status"
                className={`mt-2 px-3 py-2 rounded-xl border text-[11px] font-semibold leading-snug tabular-nums ${
                  isTableSettled
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : paymentStatus.hasAnyPayment
                      ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300'
                      : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#6B7280] dark:text-[#A1A1AA]'
                }`}
              >
                {isTableSettled ? (
                  paymentStatus.fullPayment ? (
                    <span>
                      🟢 Quitado 100% · {paymentStatus.fullPayment.payerName} (Conta toda via{' '}
                      {getPaymentMethodLabel(paymentStatus.fullPayment.method)} ·{' '}
                      {formatBRL(paymentStatus.fullPayment.amount)})
                    </span>
                  ) : (
                    <span>
                      🟢 Quitado 100% ·{' '}
                      {formatBRL(paymentStatus.totalPaidAmount || realTableTotal)} liquidados
                    </span>
                  )
                ) : paymentStatus.hasAnyPayment ? (
                  <span>
                    🟡 Parcial ({transparency.paidPayingGuestsCount}/
                    {Math.max(
                      transparency.paidPayingGuestsCount,
                      transparency.payingGuestsCount
                    )}{' '}
                    pagos):{' '}
                    {paymentStatus.guestStatuses
                      .filter((g) => g.shareAmount > 0 || g.paid)
                      .map((g) => `${g.name} (${g.paid ? 'Pago' : 'Pendente'})`)
                      .join(' • ')}
                  </span>
                ) : (
                  <span>
                    ⚪ Em aberto ({formatBRL(realTableTotal)})
                  </span>
                )}
                {(tablePayments.some(
                  (p) =>
                    p.method === 'birthday_courtesy' ||
                    p.scope === 'birthday_courtesy' ||
                    p.scope === 'birthday_excess'
                ) ||
                  (birthdaySummary.isGoalReached &&
                    birthdaySummary.discountAmount > 0 &&
                    isTableSettled)) && (
                  <div
                    data-testid="panel-birthday-courtesy-applied-badge"
                    className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800/80 text-[10px] font-bold text-amber-950 dark:text-amber-200"
                  >
                    🎂 Cortesia Aniversariante aplicada
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
            Busque entre os 160 restaurantes parceiros e confirme sua mesa para gravar a reserva e
            herdar restrições para a aba No Salão.
          </p>
        )}
      </div>

      {/* 1.5. Viral Effect & Per-Person Split (Collaborative Tables >= 2 guests) */}
      {reservation && isCollaborative && split && (
        <div
          data-testid="viral-effect-card"
          className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Efeito Viral (Mesa Colaborativa)</span>
            </h3>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {tableGuests.length}x alcance
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25">
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Conversão da mesa
              </p>
              <p className="font-display text-xs font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                1 reserva → {tableGuests.length} pessoas usando o Comer Fora
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                Potencial de novos contatos no CRM
              </p>
              <p className="font-display text-xs font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] mt-0.5 tabular-nums">
                +{tableGuests.length - 1}{' '}
                {tableGuests.length - 1 === 1 ? 'amigo convidado' : 'amigos convidados'}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-1.5">
            <p className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
              <span>Divisão da Conta por Pessoa</span>
            </p>
            <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
              {split.byGuest.map((row) => {
                const isRowPaid = paymentStatus.paidGuestIds.includes(row.guestId);
                return (
                  <span
                    key={row.guestId}
                    data-testid={`panel-split-${row.guestId}`}
                    className={`px-2 py-1 rounded-lg border ${
                      isRowPaid
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
                        : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#E4E4E7]'
                    }`}
                  >
                    <span className="font-semibold">{row.name}:</span>{' '}
                    {formatBRL(row.totalShare)}
                    {isRowPaid && (
                      <span className="ml-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        Pago ✓
                      </span>
                    )}
                  </span>
                );
              })}
              {split.sharedTotal > 0 && (
                <span
                  data-testid="panel-split-shared"
                  className="px-2 py-1 rounded-lg bg-[#EA1D2C]/10 border border-[#EA1D2C]/25 text-[#EA1D2C] font-semibold"
                >
                  Mesa (dividido): {formatBRL(split.sharedTotal)}
                </span>
              )}
            </div>
            {activeAct === 3 && payFullTable && !paymentStatus.isFullySettled && (
              <p
                data-testid="panel-pay-full-table-note"
                className="text-[11px] font-semibold text-[#EA1D2C] pt-1 tabular-nums"
              >
                Pagamento unificado selecionado: {formatBRL(paymentStatus.remainingTableAmount || split.tableTotal)} (conta toda)
              </p>
            )}
          </div>
        </div>
      )}

      {/* 1.6. Birthday 8/8 Partner Margin & CRM Cascade */}
      {reservation && birthdaySummary.isActive && (
        <div
          data-testid="panel-birthday-economics"
          className="rounded-2xl border border-amber-300/90 dark:border-amber-800/80 bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
              <span aria-hidden="true">🎂</span>
              <span>Aniversário 8/8 &amp; Margem do Parceiro</span>
            </h3>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                birthdaySummary.isGoalReached
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
              }`}
            >
              {birthdaySummary.isGoalReached
                ? `Meta batida (${birthdaySummary.confirmedGuests}/8)`
                : `${birthdaySummary.confirmedGuests}/8 na mesa`}
            </span>
          </div>

          {(tablePayments.some((p) => p.method === 'birthday_courtesy') ||
            (birthdaySummary.isGoalReached &&
              birthdaySummary.discountAmount > 0 &&
              paymentStatus.isFullySettled)) && (
            <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800/80 text-[11px] font-bold text-amber-950 dark:text-amber-200">
              🎂 Cortesia Aniversariante aplicada
            </div>
          )}

          <p
            data-testid="panel-birthday-margin-headline"
            className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
          >
            {birthdaySummary.isGoalReached
              ? `${birthdaySummary.payingGuestsCount} pagantes vs. cortesia com teto de ${formatBRL(birthdaySummary.maxCap)}`
              : `Meta de 7 pagantes vs. cortesia do aniversariante (teto ${formatBRL(birthdaySummary.maxCap)})`}
          </p>

          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
              <p className="text-[10px] text-[#6B7280] dark:text-[#A1A1AA]">
                Conta Bruta
              </p>
              <p className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums mt-0.5">
                {formatBRL(fullSplit.tableTotal)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/30">
              <p className="text-[10px] text-amber-800 dark:text-amber-300">
                Cortesia (teto R$ {birthdaySummary.maxCap})
              </p>
              <p
                data-testid="panel-birthday-discount"
                className="font-display text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums mt-0.5"
              >
                -{formatBRL(birthdaySummary.discountAmount)}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/30">
              <p className="text-[10px] text-emerald-800 dark:text-emerald-300">
                Líquido Parceiro
              </p>
              <p
                data-testid="panel-birthday-net-total"
                className="font-display text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5"
              >
                {formatBRL(birthdaySummary.netTableTotal)}
              </p>
            </div>
          </div>

          {birthdaySummary.isGoalReached && fullSplit.tableTotal > 0 && (
            <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed tabular-nums">
              Margem protegida: cortesia equivale a{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                {birthdaySummary.courtesyShareOfTablePercent}%
              </strong>{' '}
              da conta total ({birthdaySummary.payingGuestsCount} pagantes somando{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                {formatBRL(birthdaySummary.payingGuestsGrossRevenue)}
              </strong>
              ).
            </p>
          )}

          {/* CRM Cascade Opt-Ins */}
          <div
            data-testid="panel-birthday-crm-list"
            className="pt-2.5 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Efeito Cascata (CRM Aniversariantes)
              </span>
              <span className="font-bold text-[#EA1D2C] tabular-nums">
                {birthdayOptIns.length}{' '}
                {birthdayOptIns.length === 1 ? 'opt-in' : 'opt-ins'}
              </span>
            </div>
            {birthdayOptIns.length === 0 ? (
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                Convidados podem cadastrar dia/mês no pós-visita para gerar novas mesas de 8 no futuro.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {birthdayOptIns.map((opt) => (
                  <span
                    key={opt.guestId}
                    data-testid={`panel-birthday-optin-${opt.guestId}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-[11px] font-semibold text-amber-950 dark:text-amber-200 tabular-nums"
                  >
                    <span>🎂 {opt.guestName}</span>
                    <span>· {opt.birthDayMonth}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Live Order & AI Upsell Metrics */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3.5 transition-colors duration-500">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
            <span>Métricas da comanda</span>
          </h3>
          <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
            {metrics.totalItems} {metrics.totalItems === 1 ? 'item' : 'itens'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
            <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Ticket base</p>
            <p
              data-testid="metric-base-ticket"
              className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums mt-0.5"
            >
              {formatBRL(metrics.baseTicket)}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">Upsell via IA</p>
            <p
              data-testid="metric-ai-upsell"
              className="font-display text-base font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5"
            >
              +{formatBRL(metrics.aiUpsellAmount)}
            </p>
            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              +{metrics.aiUpsellPercent}%
            </p>
          </div>

          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
            <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
              {isCollaborative ? 'Total da mesa' : 'Ticket final'}
            </p>
            <p
              data-testid="metric-final-ticket"
              className="font-display text-base font-extrabold text-[#EA1D2C] tabular-nums mt-0.5"
            >
              {formatBRL(split ? split.tableTotal : metrics.finalTicket)}
            </p>
          </div>
        </div>

        {/* Composition Bar */}
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] overflow-hidden flex">
            {baseRatio > 0 && (
              <div
                style={{ width: `${baseRatio}%` }}
                className="h-full bg-[#1A1A1A] dark:bg-[#71717A] transition-all duration-300"
              />
            )}
            {aiRatio > 0 && (
              <div
                style={{ width: `${aiRatio}%` }}
                className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
              />
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
            <span>Base ({baseRatio}%)</span>
            <span>Incremento Dica da Casa ({aiRatio}%)</span>
          </div>
        </div>
      </div>

      {/* 3. Synced Table Reviews & Consolidated Coupon Economics */}
      {tableReviews.length > 0 && tableEconomics ? (
        <div
          data-testid="coupon-business-economics"
          className="rounded-2xl border border-[#EA1D2C]/30 bg-white dark:bg-[#18181B] p-4 space-y-3.5 transition-colors duration-500"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-[#EA1D2C] shrink-0" aria-hidden="true" />
              <span>Avaliações &amp; Viabilidade dos Cupons da Mesa</span>
            </h3>
            <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums shrink-0">
              {tableReviews.length}{' '}
              {tableReviews.length === 1 ? 'avaliação' : 'avaliações'}
            </span>
          </div>

          <ul
            data-testid="table-reviews-list"
            className="space-y-2.5"
          >
            {tableReviews.map((review) => {
              const copyKey = `rev-${review.guestId}`;
              return (
                <li
                  key={review.guestId}
                  data-testid={`table-review-${review.guestId}`}
                  className={`p-3 rounded-xl border space-y-2 ${
                    review.isDetractor
                      ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/20'
                      : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                      {review.guestName} — {review.rating}★{' '}
                      <span
                        className={
                          review.isDetractor
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        ({review.isDetractor ? 'Detrator' : 'Promotor'})
                      </span>{' '}
                      · <span className="tabular-nums">{review.discountPercent}% OFF</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(copyKey, review.couponCode)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#EA1D2C] hover:underline cursor-pointer tabular-nums shrink-0"
                    >
                      <span>Cód: {review.couponCode}</span>
                      {copiedId === copyKey ? (
                        <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {review.tags.length > 0 && (
                    <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                      {review.tags.join(' · ')}
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div>
                      <span className="text-[#6B7280] dark:text-[#A1A1AA] block">
                        Gasto
                      </span>
                      <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                        {(() => {
                          const coveredBy =
                            paymentStatus.coveredByOtherPaymentByGuestId[
                              review.guestId
                            ] ??
                            (paymentStatus.fullPayment &&
                            paymentStatus.fullPayment.payerGuestId !==
                              review.guestId
                              ? paymentStatus.fullPayment
                              : null);
                          return review.paidAmount === 0 && coveredBy
                            ? `Pago por ${coveredBy.payerName}`
                            : formatBRL(review.paidAmount);
                        })()}
                      </strong>
                    </div>
                    <div>
                      <span className="text-amber-800 dark:text-amber-300 block">
                        Custo máx.
                      </span>
                      <strong className="text-amber-800 dark:text-amber-300">
                        -{formatBRL(review.maxDiscountCap)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-emerald-800 dark:text-emerald-300 block">
                        Retorno est.
                      </span>
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        +{formatBRL(review.estimatedIncrementalRevenue)}
                      </strong>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Consolidated Table Summary */}
          <div
            data-testid="table-economics-consolidated"
            className="pt-3 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Consolidado da Mesa
              </span>
              <span className="text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
                {tableEconomics.promoterCount} promotor
                {tableEconomics.promoterCount === 1 ? '' : 'es'} ·{' '}
                {tableEconomics.detractorCount} detrator
                {tableEconomics.detractorCount === 1 ? '' : 'es'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Total Real da Mesa
                </p>
                <p
                  data-testid="consolidated-total-paid"
                  className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums mt-0.5"
                >
                  {formatBRL(tableEconomics.totalPaidAmount)}
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25">
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Custo Máx. Cupons
                </p>
                <p
                  data-testid="consolidated-max-cap"
                  className="font-display text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums mt-0.5"
                >
                  -{formatBRL(tableEconomics.totalMaxDiscountCap)}
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25">
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Retorno Incremental
                </p>
                <p
                  data-testid="consolidated-incremental-return"
                  className="font-display text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5"
                >
                  +{formatBRL(tableEconomics.totalEstimatedIncrementalRevenue)}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : activeEconomics ? (
        <div
          data-testid="coupon-business-economics"
          className="rounded-2xl border border-[#EA1D2C]/30 bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
              <span>Viabilidade do Cupom ({activeEconomics.discountPercent}% OFF)</span>
            </h3>
            {activeCouponRestaurant && (
              <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate max-w-[140px]">
                {activeCouponRestaurant}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F]">
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Gasto Hoje</p>
              <p className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums mt-0.5">
                {formatBRL(activeEconomics.spentToday)}
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/25">
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Custo Máx. Cupom
              </p>
              <p className="font-display text-sm font-bold text-amber-800 dark:text-amber-300 tabular-nums mt-0.5">
                -{formatBRL(activeEconomics.maxCouponCost)}
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25">
              <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                Receita na Volta
              </p>
              <p className="font-display text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                +{formatBRL(activeEconomics.estimatedIncrementalReturn)}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
            Regra determinística: com {activeEconomics.discountPercent}% OFF (teto{' '}
            {formatBRL(activeEconomics.maxCouponCost)}), o desconto estimado no retorno é de{' '}
            <strong className="text-[#1A1A1A] dark:text-[#E4E4E7] tabular-nums">
              {formatBRL(activeEconomics.expectedDiscountOnReturn)}
            </strong>
            , gerando retorno líquido positivo para o restaurante.
          </p>
        </div>
      ) : null}

      {/* 4. Giftback Benefits Wallet */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
            <Gift className="w-4 h-4 text-[#EA1D2C]" aria-hidden="true" />
            <span>Carteira de Benefícios (Cupons)</span>
          </h3>
          <span className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
            {savedBenefits.length}
          </span>
        </div>

        {savedBenefits.length === 0 ? (
          <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
            Conclua a avaliação no Ato 3 para gerar o cupomzinho com regra de margem e salvá-lo
            nesta carteira persistente.
          </p>
        ) : (
          <ul className="space-y-2.5" data-testid="wallet-benefits-list">
            {savedBenefits.map((benefit) => (
              <li
                key={benefit.id}
                className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                    {benefit.restaurantName}
                  </span>
                  <span
                    className={`text-[11px] font-semibold shrink-0 tabular-nums ${
                      benefit.tipo === 'fidelizacao'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {benefit.discountPercent}% OFF ·{' '}
                    {benefit.tipo === 'fidelizacao' ? 'Fidelidade' : 'Recuperação'}
                  </span>
                </div>
                <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-snug">
                  {benefit.beneficioResumo}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    Validade: {benefit.validadeDias} dias · {benefit.janelaEnvio}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(benefit.id, benefit.codigoCupom)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#EA1D2C] hover:underline cursor-pointer tabular-nums"
                  >
                    <span>{benefit.codigoCupom}</span>
                    {copiedId === benefit.id ? (
                      <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 5. Visit History (Cloud Synced) */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#EA1D2C] shrink-0" aria-hidden="true" />
              <span>Histórico de visitas</span>
            </h3>
            <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#A1A1AA] tabular-nums">
              ({visitHistory.length})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {visitHistory.length > 0 && onClearVisitHistory && (
              <button
                type="button"
                data-testid="clear-visit-history-button"
                onClick={onClearVisitHistory}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#EA1D2C] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>Limpar histórico</span>
              </button>
            )}
          </div>
        </div>

        {visitHistory.length === 0 ? (
          <p
            data-testid="visit-history-empty"
            className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed"
          >
            As avaliações e cupons gerados pela mesa aparecem aqui sincronizados em tempo real.
          </p>
        ) : (
          <ul
            className="divide-y divide-[#E8E6E1] dark:divide-[#27272A]"
            data-testid="visit-history-list"
          >
            {visitHistory.map((visit) => {
              const evaluatorLabel = visit.guestName?.trim() || 'Você';
              return (
                <li
                  key={visit.id}
                  data-testid="visit-history-item"
                  className="py-2.5 first:pt-0 last:pb-0 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                      {visit.restaurantName} • {evaluatorLabel}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums shrink-0">
                      <span className="inline-flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                        <span>{visit.rating}★</span>
                      </span>
                      {visit.couponCode && (
                        <span className="text-[11px] font-bold text-[#EA1D2C]">
                          • {visit.couponCode}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums gap-2">
                    <span className="truncate">
                      {visit.date}
                      {visit.neighborhood ? ` · ${visit.neighborhood}` : ''}
                      {visit.discountPercent > 0 ? ` · ${visit.discountPercent}% OFF` : ''}
                    </span>
                    <span className="shrink-0">
                      {formatBRL(visit.finalTicket)}
                      {visit.aiUpsellPercent > 0 && (
                        <strong className="text-emerald-700 dark:text-emerald-400 ml-1">
                          (+{visit.aiUpsellPercent}% IA)
                        </strong>
                      )}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
