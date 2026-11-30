import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Star,
  Copy,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Ticket,
  Calendar,
  Users,
  Lock,
  User,
} from 'lucide-react';
import { FEEDBACK_TAGS, getRestaurantById } from '../data/mockData.ts';
import type {
  BirthdayCrmOptIn,
  CloudSyncStatus,
  CrmCampaign,
  OrderItem,
  Reservation,
  TableGuest,
  TablePaymentMethod,
  TablePaymentRecord,
  TablePaymentScope,
} from '../types/journey.ts';
import {
  calculateBirthdayBenefitSummary,
  calculateCouponRule,
  calculateOrderMetrics,
  calculateTableSplit,
  computeAct3PaymentCoherence,
  computeTablePaymentStatus,
  computeTableTransparencyAndBirthdayCheckout,
  formatBirthdayDayMonthInput,
  formatBRL,
  getDisplayGuestInitials,
  getDisplayGuestName,
  getDisplayGuestNameById,
  getGuestDisplayLabel,
  getPaymentMethodLabel,
  isValidBirthdayDayMonth,
  resolveGuestCouponBasis,
} from '../utils/metrics.ts';
import { PaymentSimulationCard } from './PaymentSimulationCard.tsx';

interface Act3PostVisitProps {
  reservation: Reservation;
  activeGuestId: string;
  payFullTable: boolean;
  onTogglePayFullTable: (checked: boolean) => void;
  cloudSyncStatus: CloudSyncStatus;
  orderItems: OrderItem[];
  tablePayments: TablePaymentRecord[];
  isProcessingPayment: boolean;
  onConfirmSimulatedPayment: (payload: {
    scope: TablePaymentScope;
    method: TablePaymentMethod;
    amount: number;
    cardLabel?: string;
    coveredGuestIds?: string[];
  }) => Promise<void>;
  rating: number;
  onChangeRating: (stars: number) => void;
  feedbackTags: string[];
  onToggleFeedbackTag: (tag: string) => void;
  phoneSimulated: string;
  optInAccepted: boolean;
  onToggleOptIn: (checked: boolean) => void;
  isGeneratingCampaign: boolean;
  campaign: CrmCampaign | null;
  birthdayOptIns: BirthdayCrmOptIn[];
  onSaveBirthdayOptIn: (birthDayMonth: string) => Promise<void>;
  onGenerateBenefit: () => void;
  onStartNewExperience: () => void;
}

function formatExpiryDate(daysFromNow: number): string {
  const target = new Date();
  target.setDate(target.getDate() + daysFromNow);
  return target.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function Act3PostVisit({
  reservation,
  activeGuestId,
  payFullTable,
  onTogglePayFullTable,
  cloudSyncStatus,
  orderItems,
  tablePayments,
  isProcessingPayment,
  onConfirmSimulatedPayment,
  rating,
  onChangeRating,
  feedbackTags,
  onToggleFeedbackTag,
  phoneSimulated,
  optInAccepted,
  onToggleOptIn,
  isGeneratingCampaign,
  campaign,
  birthdayOptIns,
  onSaveBirthdayOptIn,
  onGenerateBenefit,
  onStartNewExperience,
}: Act3PostVisitProps) {
  const [showItems, setShowItems] = useState(false);
  const [showTransparency, setShowTransparency] = useState(true);
  const [zeroGuestPayingFriends, setZeroGuestPayingFriends] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [guestBirthdayInput, setGuestBirthdayInput] = useState('');
  const [isSavingBirthdayOptIn, setIsSavingBirthdayOptIn] = useState(false);
  const [birthdayOptInError, setBirthdayOptInError] = useState<string | null>(
    null
  );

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
  const evaluatorIdxRaw = tableGuests.findIndex((g) => g.id === activeGuestId);
  const evaluatorIdx = evaluatorIdxRaw >= 0 ? evaluatorIdxRaw : 0;
  const evaluator = tableGuests[evaluatorIdx] ?? tableGuests[0];
  const evaluatorLabel = getGuestDisplayLabel(evaluator, evaluatorIdx);
  const evaluatorDisplayName = getDisplayGuestName(
    evaluator,
    evaluator.id,
    evaluatorIdx
  );
  const evaluatorInitials = getDisplayGuestInitials(evaluator, evaluator.id);

  const metrics = useMemo(
    () => calculateOrderMetrics(orderItems),
    [orderItems]
  );
  const split = useMemo(
    () => calculateTableSplit(orderItems, tableGuests),
    [orderItems, tableGuests]
  );

  const restaurant = useMemo(
    () => getRestaurantById(reservation.restaurantId),
    [reservation.restaurantId]
  );

  const birthdaySummary = useMemo(
    () =>
      calculateBirthdayBenefitSummary({
        isBirthdayReservation: reservation.isBirthdayReservation,
        restaurantBirthdayEligible: Boolean(restaurant?.birthdayFreeFor8),
        birthdayMaxCap:
          reservation.birthdayMaxCap ?? restaurant?.birthdayMaxCap,
        tableGuests,
        split,
      }),
    [
      reservation.isBirthdayReservation,
      reservation.birthdayMaxCap,
      restaurant?.birthdayFreeFor8,
      restaurant?.birthdayMaxCap,
      tableGuests,
      split,
    ]
  );

  const effectiveTableTotal = birthdaySummary.isGoalReached
    ? birthdaySummary.netTableTotal
    : split.tableTotal;

  const paymentStatus = useMemo(
    () =>
      computeTablePaymentStatus(
        tablePayments,
        tableGuests,
        split,
        birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : undefined
      ),
    [tablePayments, tableGuests, split, birthdaySummary.isGoalReached, birthdaySummary.netTableTotal]
  );

  const transparency = useMemo(
    () =>
      computeTableTransparencyAndBirthdayCheckout({
        tableGuests,
        split,
        paymentStatus,
        birthdaySummary,
        activeGuestId: evaluator.id,
        isBirthdayReservation: reservation.isBirthdayReservation,
        birthdayHostName: reservation.birthdayHostName,
      }),
    [
      tableGuests,
      split,
      paymentStatus,
      birthdaySummary,
      evaluator.id,
      reservation.isBirthdayReservation,
      reservation.birthdayHostName,
    ]
  );
  const { birthdayCheckout } = transparency;

  const coherence = useMemo(
    () =>
      computeAct3PaymentCoherence({
        tableGuests,
        split,
        paymentStatus,
        transparency,
        birthdaySummary,
        lockedGuestId: evaluator.id,
      }),
    [
      tableGuests,
      split,
      paymentStatus,
      transparency,
      birthdaySummary,
      evaluator.id,
    ]
  );

  const evaluatorRow =
    split.byGuest.find((r) => r.guestId === evaluator.id) ?? split.byGuest[0];
  const rawIndividualShare = evaluatorRow?.totalShare ?? 0;
  const individualShare =
    evaluator.isHost && birthdaySummary.isGoalReached
      ? birthdaySummary.hostNetShare
      : rawIndividualShare;

  const existingBirthdayOptIn = useMemo(
    () => birthdayOptIns.find((o) => o.guestId === evaluator.id) ?? null,
    [birthdayOptIns, evaluator.id]
  );

  const isCollectiveChoiceMode =
    coherence.uiMode === 'group_choice_full' ||
    coherence.uiMode === 'group_choice_remaining';
  const effectivePayFullSelected = isCollectiveChoiceMode && payFullTable;

  const couponBasis = useMemo(
    () =>
      resolveGuestCouponBasis({
        guestId: evaluator.id,
        rating,
        individualShare:
          individualShare > 0 ? individualShare : rawIndividualShare,
        tableTotal: effectiveTableTotal,
        payFullTableSelected: effectivePayFullSelected,
        isCollaborative,
        paymentStatus,
      }),
    [
      evaluator.id,
      rating,
      individualShare,
      rawIndividualShare,
      effectiveTableTotal,
      effectivePayFullSelected,
      isCollaborative,
      paymentStatus,
    ]
  );

  const coveredByOther = coherence.coveredByOtherPayment;
  const ownPayment = coherence.ownPayment;
  const coveredByOtherDisplayName = coveredByOther
    ? getDisplayGuestNameById(
        tableGuests,
        coveredByOther.payerGuestId,
        evaluator.id,
        coveredByOther.payerName,
        { short: true }
      )
    : '';
  const isActiveGuestPaid = coherence.isAlreadyPaid;

  const currentPayAmount =
    coherence.uiMode === 'solo_direct'
      ? coherence.myRemainingAmount
      : coherence.uiMode === 'last_remaining_payer'
        ? coherence.myRemainingAmount
        : effectivePayFullSelected
          ? coherence.remainingTablePayableAmount
          : coherence.myRemainingAmount;

  const previewRule = calculateCouponRule(couponBasis.couponSpentBasis, rating);

  const alreadyPaidOthers = useMemo(
    () =>
      paymentStatus.guestStatuses.filter(
        (g) => g.paid && g.guestId !== evaluator.id
      ),
    [paymentStatus.guestStatuses, evaluator.id]
  );

  const buildRemainingCoveredIds = (includeSelf: boolean): string[] => {
    const ids = new Set<string>();
    if (includeSelf) ids.add(evaluator.id);
    for (const p of coherence.otherPendingPayers) {
      ids.add(p.guestId);
    }
    if (
      birthdayCheckout.isBirthdayGoalReached &&
      !birthdayCheckout.hostSettled &&
      birthdayCheckout.hostRemainingAfterCourtesy > 0
    ) {
      ids.add(birthdayCheckout.hostGuestId);
    }
    return Array.from(ids);
  };

  const paymentBadgeLabel = useMemo(() => {
    if (coveredByOther) {
      return `Conta quitada por ${coveredByOtherDisplayName}`;
    }
    if (ownPayment) {
      if (
        ownPayment.method === 'birthday_courtesy' ||
        ownPayment.scope === 'birthday_courtesy'
      ) {
        return '🎂 Cortesia Aniversário';
      }
      if (ownPayment.method === 'pix') {
        return 'Pago via Pix';
      }
      return `Pago no ${ownPayment.cardLabel || 'Cartão •••• 4829'}`;
    }
    if (coherence.uiMode === 'zero_consumption') {
      return 'Sem consumo individual na mesa';
    }
    return null;
  }, [coveredByOther, coveredByOtherDisplayName, ownPayment, coherence.uiMode]);

  const handleCopyCoupon = (code: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handlePaySubmit = (method: TablePaymentMethod, cardLabel?: string) => {
    if (coherence.uiMode === 'solo_direct') {
      void onConfirmSimulatedPayment({
        scope: 'solo',
        method,
        amount: coherence.myRemainingAmount,
        cardLabel,
        coveredGuestIds: [evaluator.id],
      });
      return;
    }

    if (coherence.uiMode === 'last_remaining_payer') {
      void onConfirmSimulatedPayment({
        scope: 'individual',
        method,
        amount: coherence.myRemainingAmount,
        cardLabel,
        coveredGuestIds: [evaluator.id],
      });
      return;
    }

    if (coherence.uiMode === 'group_choice_full' && payFullTable) {
      void onConfirmSimulatedPayment({
        scope: 'full',
        method,
        amount: coherence.remainingTablePayableAmount,
        cardLabel,
        coveredGuestIds: tableGuests.map((g) => g.id),
      });
      return;
    }

    if (coherence.uiMode === 'group_choice_remaining' && payFullTable) {
      void onConfirmSimulatedPayment({
        scope: 'remaining',
        method,
        amount: coherence.remainingTablePayableAmount,
        cardLabel,
        coveredGuestIds: buildRemainingCoveredIds(true),
      });
      return;
    }

    void onConfirmSimulatedPayment({
      scope: 'individual',
      method,
      amount: coherence.myRemainingAmount,
      cardLabel,
      coveredGuestIds: [evaluator.id],
    });
  };

  const handleSaveGuestBirthday = async () => {
    const formatted = formatBirthdayDayMonthInput(guestBirthdayInput);
    if (!isValidBirthdayDayMonth(formatted)) {
      setBirthdayOptInError('Informe uma data válida no formato DD/MM (ex: 14/05).');
      return;
    }
    setBirthdayOptInError(null);
    setIsSavingBirthdayOptIn(true);
    try {
      await onSaveBirthdayOptIn(formatted);
      setGuestBirthdayInput('');
    } finally {
      setIsSavingBirthdayOptIn(false);
    }
  };

  const handleSubmitReviewAndOptionalBirthday = async () => {
    const formatted = formatBirthdayDayMonthInput(guestBirthdayInput);
    if (
      !evaluator.isHost &&
      !existingBirthdayOptIn &&
      isValidBirthdayDayMonth(formatted)
    ) {
      await onSaveBirthdayOptIn(formatted);
      setGuestBirthdayInput('');
    }
    onGenerateBenefit();
  };

  const renderGuestBirthdayCrmBox = (variant: 'rating' | 'coupon') => {
    if (evaluator.isHost || !isCollaborative) return null;
    if (!reservation.isBirthdayReservation && !restaurant?.birthdayFreeFor8) {
      return null;
    }

    return (
      <div
        data-testid={`guest-birthday-crm-box-${variant}`}
        className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/30 p-3.5 space-y-2"
      >
        <p className="text-xs font-bold text-amber-950 dark:text-amber-100 leading-snug">
          🎂 Quer ganhar o mesmo no seu aniversário? Informe dia/mês
        </p>

        {existingBirthdayOptIn ? (
          <p
            data-testid="guest-birthday-saved-status"
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Aniversário salvo ({existingBirthdayOptIn.birthDayMonth})! Vamos te avisar para comemorar com sua mesa de 8.
            </span>
          </p>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <label htmlFor={`guest-bday-${variant}`} className="sr-only">
                Dia e mês do seu aniversário (DD/MM)
              </label>
              <input
                id={`guest-bday-${variant}`}
                type="text"
                inputMode="numeric"
                maxLength={5}
                value={guestBirthdayInput}
                onChange={(e) => {
                  setGuestBirthdayInput(
                    formatBirthdayDayMonthInput(e.target.value)
                  );
                  if (birthdayOptInError) setBirthdayOptInError(null);
                }}
                placeholder="DD/MM (ex: 14/05)"
                data-testid="guest-birthday-input"
                className="flex-1 h-10 px-3 rounded-lg border border-amber-300/90 dark:border-amber-800/80 bg-white dark:bg-[#0D0D0F] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#EA1D2C] tabular-nums"
              />
              <button
                type="button"
                disabled={isSavingBirthdayOptIn || guestBirthdayInput.length < 5}
                onClick={() => void handleSaveGuestBirthday()}
                data-testid="guest-birthday-save-btn"
                className="h-10 px-3.5 rounded-lg bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isSavingBirthdayOptIn ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
            {birthdayOptInError && (
              <p className="text-[11px] font-medium text-[#EA1D2C]">
                {birthdayOptInError}
              </p>
            )}
            <p className="text-[10px] text-amber-900/80 dark:text-amber-300/80">
              Opcional · Salvo como opt-in de CRM da mesa para campanhas de aniversário.
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="Pós-visita e cupom" className="p-4 pb-8 space-y-5">
      {/* Compact Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#F4F4F5] leading-tight">
            {campaign
              ? 'Seu cupomzinho chegou!'
              : isActiveGuestPaid
                ? 'Obrigado pela visita!'
                : coherence.uiMode === 'zero_consumption'
                  ? 'Avalie sua experiência'
                  : 'Fechar conta da mesa'}
          </h1>
          <p className="text-sm text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 truncate">
            {reservation.restaurantName} · {reservation.neighborhood}
          </p>
        </div>
        {!campaign && (
          <span
            data-testid="act3-cloud-sync-badge"
            className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0 mt-1 ${
              cloudSyncStatus === 'cloud'
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#6B7280] dark:text-[#A1A1AA]'
            }`}
          >
            <span aria-hidden="true">
              {cloudSyncStatus === 'cloud' ? '🟢' : '⚪'}
            </span>
            <span>
              {cloudSyncStatus === 'cloud' ? 'Mesa ao vivo' : 'Modo local'}
            </span>
          </span>
        )}
      </div>

      {/* Fixed Locked Identity Header (No profile switching allowed) */}
      {isCollaborative && !campaign && (
        <div
          data-testid="act3-locked-identity-header"
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-lg bg-[#EA1D2C] text-white text-[10px] font-bold flex items-center justify-center shrink-0"
            >
              {evaluatorInitials || (
                <User className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </span>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] flex items-center gap-1.5 flex-wrap">
              <span>Sua conta e avaliação:</span>
              <strong
                data-testid="act3-locked-identity-name"
                className="text-[#1A1A1A] dark:text-[#F4F4F5]"
              >
                {evaluatorDisplayName}
              </strong>
              {reservation.isBirthdayReservation &&
                (evaluator.isBirthdayPerson || evaluator.isHost) && (
                  <span
                    data-testid="act3-birthday-host-badge"
                    className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800/80 text-[10px] font-bold text-amber-900 dark:text-amber-200 whitespace-nowrap"
                  >
                    🎂 Aniversariante
                  </span>
                )}
            </p>
          </div>
          <span
            title="Sessão protegida neste aparelho"
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap"
          >
            <Lock className="w-3 h-3" aria-hidden="true" />
            <span>Travado</span>
          </span>
        </div>
      )}

      {/* Collapsible Compact Bill Total */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden transition-colors duration-500">
        <button
          type="button"
          onClick={() => setShowItems((prev) => !prev)}
          aria-expanded={showItems}
          data-testid="act3-toggle-items-btn"
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAF9F6]/60 dark:hover:bg-[#0D0D0F]/40 transition-colors"
        >
          {coveredByOther ? (
            <div className="min-w-0">
              <p
                data-testid="act3-payable-label"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              >
                Sua parte quitada por {coveredByOtherDisplayName}
              </p>
              <p
                data-testid="act3-payable-amount"
                className="font-display text-xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums leading-tight mt-0.5"
              >
                {formatBRL(effectiveTableTotal)}
              </p>
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                Total da mesa ({metrics.totalItems}{' '}
                {metrics.totalItems === 1 ? 'item' : 'itens'} · {tableGuests.length}{' '}
                pessoas)
              </p>
            </div>
          ) : ownPayment ? (
            <div className="min-w-0">
              <p
                data-testid="act3-payable-label"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
              >
                {ownPayment.scope === 'full'
                  ? 'Conta total quitada'
                  : ownPayment.scope === 'remaining'
                    ? 'Restante da mesa quitado'
                    : ownPayment.scope === 'birthday_courtesy'
                      ? 'Cortesia de aniversário confirmada'
                      : ownPayment.scope === 'birthday_excess'
                        ? 'Diferença de aniversário quitada'
                        : ownPayment.scope === 'solo'
                          ? 'Conta quitada'
                          : 'Sua parte quitada'}
              </p>
              <p
                data-testid="act3-payable-amount"
                className="font-display text-xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums leading-tight mt-0.5"
              >
                {formatBRL(ownPayment.amount)}
              </p>
              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
                {ownPayment.method === 'birthday_courtesy'
                  ? '🎂 Cortesia Aniversário (por conta da casa)'
                  : `Via ${
                      ownPayment.method === 'pix'
                        ? 'Pix'
                        : ownPayment.cardLabel || 'Cartão •••• 4829'
                    }`}
              </p>
            </div>
          ) : isCollaborative ? (
            effectivePayFullSelected ? (
              <div className="min-w-0">
                <p
                  data-testid="act3-payable-label"
                  className="text-xs font-semibold text-[#1A1A1A] dark:text-[#E4E4E7]"
                >
                  {coherence.uiMode === 'group_choice_remaining'
                    ? 'Restante da conta da mesa'
                    : 'Total que você vai pagar'}
                </p>
                <p
                  data-testid="act3-payable-amount"
                  className="font-display text-2xl font-extrabold text-[#EA1D2C] tabular-nums leading-tight mt-0.5"
                >
                  {formatBRL(coherence.remainingTablePayableAmount)}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                  {coherence.uiMode === 'group_choice_remaining'
                    ? `Quitação restante (${coherence.otherPendingNamesLabel} + você)`
                    : `Conta completa da mesa (${metrics.totalItems} ${metrics.totalItems === 1 ? 'item' : 'itens'} · ${tableGuests.length} pessoas)`}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-3 flex-wrap">
                <div>
                  <p
                    data-testid="act3-payable-label"
                    className="text-xs text-[#6B7280] dark:text-[#A1A1AA]"
                  >
                    {coherence.uiMode === 'zero_consumption'
                      ? 'Seu consumo'
                      : 'Sua parte'}
                  </p>
                  <p
                    data-testid="act3-payable-amount"
                    className={`font-display text-xl font-extrabold tabular-nums ${
                      coherence.uiMode === 'zero_consumption'
                        ? 'text-[#6B7280] dark:text-[#A1A1AA]'
                        : 'text-[#EA1D2C]'
                    }`}
                  >
                    {formatBRL(coherence.myRemainingAmount)}
                  </p>
                </div>
                <div className="hidden sm:block h-8 w-px bg-[#E8E6E1] dark:bg-[#27272A]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Total da mesa ({metrics.totalItems}{' '}
                    {metrics.totalItems === 1 ? 'item' : 'itens'})
                  </p>
                  <p
                    data-testid="act3-table-total"
                    className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
                  >
                    {formatBRL(effectiveTableTotal)}
                  </p>
                </div>
              </div>
            )
          ) : (
            <div>
              <p
                data-testid="act3-payable-label"
                className="text-xs text-[#6B7280] dark:text-[#A1A1AA]"
              >
                Total da conta ({metrics.totalItems}{' '}
                {metrics.totalItems === 1 ? 'item' : 'itens'})
              </p>
              <p
                data-testid="act3-payable-amount"
                className="font-display text-xl font-extrabold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
              >
                {formatBRL(coherence.myRemainingAmount || metrics.finalTicket)}
              </p>
            </div>
          )}

          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA] whitespace-nowrap shrink-0">
            <span>{showItems ? 'Ocultar' : 'Ver itens'}</span>
            {showItems ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </button>

        {showItems && (
          <div
            data-testid="act3-items-list"
            className="px-4 pb-4 pt-2 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-2"
          >
            {isCollaborative && effectivePayFullSelected && !isActiveGuestPaid && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                {coherence.uiMode === 'group_choice_remaining'
                  ? 'Itens pendentes dos participantes restantes incluídos no pagamento.'
                  : 'Todos os itens de todos os participantes estão incluídos no total.'}
              </p>
            )}
            <ul className="space-y-1.5">
              {orderItems.map((item, idx) => {
                const ownerTag = item.sharedWithTable
                  ? `Mesa ÷${tableGuests.length}`
                  : getDisplayGuestNameById(
                      tableGuests,
                      item.orderedByGuestId,
                      evaluator.id,
                      item.orderedByName,
                      { short: true }
                    );
                return (
                  <li
                    key={`${item.menuItemId}-${item.orderedByGuestId}-${item.viaUpsellIA ? 'dica' : 'direto'}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs text-[#1A1A1A] dark:text-[#E4E4E7]"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {isCollaborative && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                            item.sharedWithTable
                              ? 'bg-[#EA1D2C]/10 text-[#EA1D2C]'
                              : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A]'
                          }`}
                        >
                          {ownerTag}
                        </span>
                      )}
                      <span className="truncate">
                        {item.quantity}x {item.name}
                        {item.viaUpsellIA && (
                          <span className="text-[#EA1D2C] font-medium"> · Dica da Casa</span>
                        )}
                      </span>
                    </span>
                    <span className="tabular-nums font-medium shrink-0">
                      {formatBRL(item.price * item.quantity)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {isCollaborative && orderItems.length > 0 && (
          <div
            data-testid="act3-grouped-summary"
            className="px-4 py-2.5 border-t border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6]/70 dark:bg-[#0D0D0F]/50 space-y-1"
          >
            <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed tabular-nums">
              {split.byGuest.map((row, idx) => {
                const rowPaid = paymentStatus.paidGuestIds.includes(row.guestId);
                const rowGuest = tableGuests.find((g) => g.id === row.guestId);
                const isRowBirthdayHost = Boolean(
                  reservation.isBirthdayReservation &&
                    (rowGuest?.isBirthdayPerson || rowGuest?.isHost)
                );
                const rowDisplayName = getDisplayGuestNameById(
                  tableGuests,
                  row.guestId,
                  evaluator.id,
                  row.name,
                  { short: true }
                );
                return (
                  <span key={row.guestId}>
                    {idx > 0 && ' • '}
                    <strong className="text-[#1A1A1A] dark:text-[#E4E4E7]">
                      {rowDisplayName}
                      {isRowBirthdayHost ? ' 🎂' : ''}:
                    </strong>{' '}
                    {formatBRL(row.individualTotal)}
                    {rowPaid && (
                      <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        Pago ✓
                      </span>
                    )}
                  </span>
                );
              })}
              <span>
                {' • '}
                <strong
                  className={
                    split.sharedTotal > 0
                      ? 'text-[#EA1D2C]'
                      : 'text-[#1A1A1A] dark:text-[#E4E4E7]'
                  }
                >
                  Dividido na mesa:
                </strong>{' '}
                {formatBRL(split.sharedTotal)}
              </span>
            </p>
            <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
              Total geral da mesa:{' '}
              <span data-testid="act3-grand-total" className="text-[#EA1D2C]">
                {formatBRL(effectiveTableTotal)}
              </span>
              {birthdaySummary.isGoalReached && birthdaySummary.discountAmount > 0 && (
                <span className="ml-1.5 text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] line-through">
                  {formatBRL(split.tableTotal)}
                </span>
              )}
            </p>
          </div>
        )}

        {birthdaySummary.isGoalReached && birthdaySummary.discountAmount > 0 && (
          <div
            role="status"
            data-testid="act3-birthday-discount-banner"
            className="px-4 py-3 border-t border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/85 dark:bg-emerald-950/35 space-y-1 tabular-nums"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900 dark:text-emerald-100">
                🎂 Cortesia Aniversariante ({birthdaySummary.confirmedGuests}/8 · teto R$ {birthdaySummary.maxCap})
              </span>
              <span
                data-testid="act3-birthday-discount-amount"
                className="font-display font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0"
              >
                -{formatBRL(birthdaySummary.discountAmount)}
              </span>
            </div>
            <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90">
              Consumo do aniversariante ({formatBRL(birthdaySummary.hostGrossShare)}) abatido automaticamente até o teto de {formatBRL(birthdaySummary.maxCap)}.
            </p>
          </div>
        )}
      </div>

      {/* TRANSPARÊNCIA DA MESA EM TEMPO REAL (Visível para Anfitrião e todos os convidados) */}
      {!campaign && isCollaborative && (
        <div
          data-testid="act3-transparency-card"
          className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden transition-colors duration-500"
        >
          <button
            type="button"
            onClick={() => setShowTransparency((prev) => !prev)}
            aria-expanded={showTransparency}
            data-testid="act3-transparency-toggle"
            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#FAF9F6]/60 dark:hover:bg-[#0D0D0F]/40 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="font-display text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0" aria-hidden="true" />
                <span>Transparência da mesa • Status dos pagamentos</span>
              </p>
              <p
                data-testid="act3-transparency-counter"
                className={`text-[11px] font-semibold mt-0.5 tabular-nums ${
                  transparency.allPayingGuestsSettled &&
                  transparency.notOrderedRows.length === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {transparency.allPayingGuestsSettled &&
                transparency.notOrderedRows.length === 0
                  ? 'Todos quitaram ✓'
                  : birthdayCheckout.isBirthdayGoalReached
                    ? `${transparency.paidPayingGuestsCount} de ${transparency.payingGuestsCount} pagantes já quitaram${
                        birthdayCheckout.otherGuestsNotOrdered.length > 0
                          ? ` · ${birthdayCheckout.otherGuestsNotOrdered.length} ainda não pediram`
                          : ''
                      }`
                    : transparency.notOrderedRows.length > 0 &&
                        transparency.pendingRows.length === 0
                      ? `${paymentStatus.paidGuestIds.length} de ${tableGuests.length} quitaram · ${transparency.notOrderedRows.length} aguardando pedido`
                      : `${transparency.paidPayingGuestsCount} de ${transparency.payingGuestsCount} pagantes já quitaram`}
              </p>
            </div>
            <span className="text-[#6B7280] dark:text-[#A1A1AA] shrink-0">
              {showTransparency ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>

          {showTransparency && (
            <div className="px-4 pb-3.5 pt-2.5 border-t border-[#E8E6E1] dark:border-[#27272A] space-y-3 text-xs tabular-nums">
              {/* ✅ Já pagaram */}
              <div data-testid="act3-transparency-paid-section" className="space-y-1.5">
                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  ✅ Já pagaram
                </p>
                {transparency.paidRows.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                    Nenhum pagamento confirmado ainda.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {transparency.paidRows.map((row) => {
                      const displayName = getDisplayGuestNameById(
                        tableGuests,
                        row.guestId,
                        evaluator.id,
                        row.name,
                        { short: true }
                      );
                      return (
                        <li
                          key={row.id}
                          data-testid={`transparency-paid-${row.guestId}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 text-emerald-950 dark:text-emerald-100"
                        >
                          <span className="font-semibold truncate">
                            {displayName}
                            {row.scope === 'full'
                              ? ' (Conta toda)'
                              : row.scope === 'remaining'
                                ? ' (Restante da mesa)'
                                : row.scope === 'birthday_courtesy'
                                  ? ' (Cortesia 🎂)'
                                  : row.scope === 'birthday_excess'
                                    ? ' (Diferença 🎂)'
                                    : ''}
                          </span>
                          <span className="shrink-0 font-medium text-[11px]">
                            {formatBRL(row.amount)} · {row.methodLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Dedicated birthday host courtesy row on other guests' screens (or while awaiting host confirmation) */}
              {birthdayCheckout.isBirthdayGoalReached &&
                !birthdayCheckout.hostSettled && (
                  <div
                    data-testid="transparency-birthday-host-line"
                    className="px-2.5 py-2 rounded-lg bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 text-[11px] font-semibold text-amber-950 dark:text-amber-200"
                  >
                    {birthdayCheckout.allOtherGuestsPaid
                      ? `🎂 ${birthdayCheckout.hostName} — Cortesia da casa liberada (aguardando confirmação)`
                      : `🎂 ${birthdayCheckout.hostName} — Cortesia da casa (liberada após quitação da mesa)`}
                  </div>
                )}

              {/* ⏳ Ainda não pediram / 💳 Faltam pagar OR ✅ Todos os convidados já quitaram */}
              {transparency.allPayingGuestsSettled &&
              transparency.pendingRows.length === 0 &&
              transparency.notOrderedRows.length === 0 ? (
                <div
                  role="status"
                  data-testid="act3-all-guests-settled-badge"
                  className="px-3 py-2 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/80 text-xs font-bold text-emerald-800 dark:text-emerald-200"
                >
                  ✅ Todos os convidados já quitaram suas partes!
                </div>
              ) : (
                <div className="space-y-3">
                  {transparency.notOrderedRows.length > 0 && (
                    <div
                      data-testid="act3-transparency-not-ordered-section"
                      className="space-y-1.5"
                    >
                      <p className="text-[11px] font-bold text-[#6B7280] dark:text-[#A1A1AA]">
                        ⏳ Ainda não pediram ({transparency.notOrderedRows.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {transparency.notOrderedRows.map((row) => {
                          const displayName = getDisplayGuestNameById(
                            tableGuests,
                            row.guestId,
                            evaluator.id,
                            row.name,
                            { short: true }
                          );
                          return (
                            <span
                              key={row.guestId}
                              data-testid={`transparency-not-ordered-${row.guestId}`}
                              className="px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA]"
                            >
                              {displayName}
                              {row.isBirthdayHost ? ' 🎂' : ''} · R$ 0,00
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {transparency.pendingRows.length > 0 && (
                    <div
                      data-testid="act3-transparency-pending-section"
                      className="space-y-1.5"
                    >
                      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        💳 Faltam pagar
                      </p>
                      <ul className="space-y-1">
                        {transparency.pendingRows.map((row) => {
                          const displayName = getDisplayGuestNameById(
                            tableGuests,
                            row.guestId,
                            evaluator.id,
                            row.name,
                            { short: true }
                          );
                          return (
                            <li
                              key={row.guestId}
                              data-testid={`transparency-pending-${row.guestId}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50/85 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-800/70 text-amber-950 dark:text-amber-100"
                            >
                              <span className="font-semibold truncate">
                                {displayName}
                                {row.isBirthdayHost ? ' 🎂' : ''}
                              </span>
                              <span className="shrink-0 font-semibold text-[11px]">
                                {formatBRL(row.amount)}{' '}
                                <span className="font-normal text-amber-800 dark:text-amber-300">
                                  ({row.isCourtesyDifference ? 'Diferença' : 'Pendente'})
                                </span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* REGRA 5: Convidado já coberto por pagamento 'full' ou 'remaining' de outro participante */}
      {!campaign && coherence.uiMode === 'covered_by_other' && coveredByOther && (
        <div
          role="status"
          data-testid="act3-already-paid-by-other-card"
          className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/35 p-4 space-y-2 transition-colors duration-500"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-base font-bold text-emerald-900 dark:text-emerald-100 leading-snug">
                Sua parte já foi paga!
              </h2>
              <p className="text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed tabular-nums">
                <strong>{coveredByOtherDisplayName}</strong> já quitou sua parte! Obrigado por nos escolher — avalie e pegue seu cupomzinho.
              </p>
              <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90 tabular-nums">
                Pagamento confirmado ({formatBRL(coveredByOther.amount)} via{' '}
                {getPaymentMethodLabel(coveredByOther.method)}).
              </p>
            </div>
          </div>
        </div>
      )}

      {/* REGRA 1: Convidado com consumo R$ 0 (não aniversariante 8/8) */}
      {!campaign && coherence.uiMode === 'zero_consumption' && (
        <div className="space-y-3">
          <div
            role="status"
            data-testid="act3-zero-consumption-card"
            className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
          >
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug">
                Você não lançou consumo individual nesta mesa.
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
                Não há cobrança pendente no seu nome — sua avaliação e seu cupomzinho já estão liberados abaixo.
              </p>
            </div>

            {coherence.otherPendingPayers.length > 0 && !zeroGuestPayingFriends && (
              <button
                type="button"
                data-testid="act3-pay-friends-btn"
                onClick={() => setZeroGuestPayingFriends(true)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] hover:text-[#EA1D2C] transition-colors cursor-pointer tabular-nums"
              >
                Quero pagar a conta dos amigos ({formatBRL(coherence.otherPendingTotal)})
              </button>
            )}
          </div>

          {coherence.otherPendingPayers.length > 0 && zeroGuestPayingFriends && (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                    Pagando a conta dos amigos ({coherence.otherPendingNamesLabel})
                  </p>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                    Total pendente na mesa: {formatBRL(coherence.otherPendingTotal)}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="act3-cancel-pay-friends-btn"
                  onClick={() => setZeroGuestPayingFriends(false)}
                  className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] underline shrink-0 cursor-pointer"
                >
                  Voltar
                </button>
              </div>

              <PaymentSimulationCard
                reservationCode={reservation.code}
                holderName={evaluatorLabel}
                amount={coherence.otherPendingTotal}
                isProcessing={isProcessingPayment}
                onPay={(method, cardLabel) => {
                  const isFirstPayment = coherence.paidGuestIds.length === 0;
                  void onConfirmSimulatedPayment({
                    scope: isFirstPayment ? 'full' : 'remaining',
                    method,
                    amount: coherence.otherPendingTotal,
                    cardLabel,
                    coveredGuestIds: isFirstPayment
                      ? tableGuests.map((g) => g.id)
                      : buildRemainingCoveredIds(true),
                  }).then(() => setZeroGuestPayingFriends(false));
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* REGRA 6: Aniversariante na Mesa 8/8 (waiting / courtesy / excess) */}
      {!campaign &&
        (coherence.uiMode === 'birthday_host_waiting' ||
          coherence.uiMode === 'birthday_host_courtesy' ||
          coherence.uiMode === 'birthday_host_excess') && (
          <div className="space-y-4">
            {coherence.uiMode === 'birthday_host_waiting' ? (
              !payFullTable ? (
                <div
                  role="status"
                  data-testid="birthday-host-waiting-card"
                  className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-amber-50/85 dark:bg-amber-950/35 p-5 space-y-4 transition-colors duration-500"
                >
                  <div className="space-y-1.5">
                    <h2 className="font-display text-base font-bold text-amber-950 dark:text-amber-100 leading-snug">
                      🎂 Sua cortesia de aniversário (até R$ {birthdayCheckout.maxCap}) está reservada!
                    </h2>
                    <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                      Para liberar sua conta por conta da casa, todos os {Math.max(7, tableGuests.length - 1)} convidados da mesa precisam consumir e quitar suas partes.
                    </p>
                  </div>

                  {birthdayCheckout.otherGuestsNotOrdered.length > 0 && (
                    <div
                      data-testid="birthday-waiting-not-ordered"
                      className="space-y-1.5 pt-2.5 border-t border-amber-200/90 dark:border-amber-800/70"
                    >
                      <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                        ⏳ Ainda não pediram ({birthdayCheckout.otherGuestsNotOrdered.length}{' '}
                        {birthdayCheckout.otherGuestsNotOrdered.length === 1
                          ? 'convidado'
                          : 'convidados'}
                        ):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {birthdayCheckout.otherGuestsNotOrdered.map((p) => {
                          const displayName = getDisplayGuestNameById(
                            tableGuests,
                            p.guestId,
                            evaluator.id,
                            p.name,
                            { short: true }
                          );
                          return (
                            <span
                              key={p.guestId}
                              className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#18181B] border border-amber-300/80 dark:border-amber-800/70 text-[11px] font-semibold text-amber-950 dark:text-amber-100"
                            >
                              {displayName}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {birthdayCheckout.otherGuestsPending.length > 0 && (
                    <div
                      data-testid="birthday-waiting-pending-payers"
                      className="space-y-1.5 pt-2.5 border-t border-amber-200/90 dark:border-amber-800/70"
                    >
                      <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                        💳 Faltam pagar ({birthdayCheckout.otherGuestsPending.length}{' '}
                        {birthdayCheckout.otherGuestsPending.length === 1
                          ? 'convidado'
                          : 'convidados'}
                        ):
                      </p>
                      <div className="flex flex-wrap gap-1.5 tabular-nums">
                        {birthdayCheckout.otherGuestsPending.map((p) => {
                          const displayName = getDisplayGuestNameById(
                            tableGuests,
                            p.guestId,
                            evaluator.id,
                            p.name,
                            { short: true }
                          );
                          return (
                            <span
                              key={p.guestId}
                              className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-[#18181B] border border-amber-300/80 dark:border-amber-800/70 text-[11px] font-semibold text-amber-950 dark:text-amber-100"
                            >
                              {displayName} — {formatBRL(p.amount)}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {coherence.otherPendingPayers.length > 0 && (
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        data-testid="birthday-host-pay-rest-btn"
                        onClick={() => onTogglePayFullTable(true)}
                        className="text-xs font-semibold text-[#EA1D2C] hover:underline cursor-pointer"
                      >
                        Quero pagar o restante da mesa toda agora →
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                        Pagando o restante da mesa toda
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 tabular-nums">
                        Cortesia de -{formatBRL(birthdayCheckout.courtesyAmount)} já descontada do total.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="birthday-host-back-waiting-btn"
                      onClick={() => onTogglePayFullTable(false)}
                      className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] underline shrink-0 cursor-pointer"
                    >
                      Voltar
                    </button>
                  </div>

                  <PaymentSimulationCard
                    reservationCode={reservation.code}
                    holderName={evaluatorLabel}
                    amount={coherence.remainingTablePayableAmount}
                    isProcessing={isProcessingPayment}
                    onPay={(method, cardLabel) => {
                      const isFirstPayment = coherence.paidGuestIds.length === 0;
                      void onConfirmSimulatedPayment({
                        scope: isFirstPayment ? 'full' : 'remaining',
                        method,
                        amount: coherence.remainingTablePayableAmount,
                        cardLabel,
                        coveredGuestIds: isFirstPayment
                          ? tableGuests.map((g) => g.id)
                          : buildRemainingCoveredIds(true),
                      });
                    }}
                  />
                </div>
              )
            ) : (
              <div
                role="status"
                data-testid="birthday-host-unlocked-card"
                className="rounded-2xl border-2 border-emerald-400/90 dark:border-emerald-700 bg-gradient-to-br from-emerald-50 via-white to-amber-50/75 dark:from-emerald-950/45 dark:via-[#18181B] dark:to-amber-950/30 p-5 space-y-4 transition-colors duration-500"
              >
                <div className="space-y-1.5">
                  <h2 className="font-display text-lg font-extrabold text-emerald-950 dark:text-emerald-100 leading-snug">
                    🎉 Seu aniversário é hoje e o parabéns é por nossa conta!
                  </h2>
                  {coherence.uiMode === 'birthday_host_courtesy' ? (
                    <p
                      data-testid="birthday-host-zero-copy"
                      className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed tabular-nums"
                    >
                      Todos os convidados já quitaram a mesa ({birthdayCheckout.confirmedGuests}/8). Sua conta de{' '}
                      <strong>{formatBRL(birthdayCheckout.hostIndividualTotal)}</strong> foi 100% zerada pela casa — aproveite!
                    </p>
                  ) : (
                    <p
                      data-testid="birthday-host-difference-copy"
                      className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed tabular-nums"
                    >
                      Todos os convidados já quitaram a mesa ({birthdayCheckout.confirmedGuests}/8)! Aplicamos{' '}
                      <strong>{formatBRL(birthdayCheckout.courtesyAmount)}</strong> de cortesia na sua conta de{' '}
                      <strong>{formatBRL(birthdayCheckout.hostIndividualTotal)}</strong>. Falta pagar apenas a diferença de{' '}
                      <strong className="text-[#EA1D2C]">
                        {formatBRL(birthdayCheckout.hostRemainingAfterCourtesy)}
                      </strong>
                      .
                    </p>
                  )}
                </div>

                {coherence.uiMode === 'birthday_host_courtesy' ? (
                  <button
                    type="button"
                    disabled={isProcessingPayment}
                    data-testid="confirm-birthday-courtesy-btn"
                    onClick={() =>
                      void onConfirmSimulatedPayment({
                        scope: 'birthday_courtesy',
                        method: 'birthday_courtesy',
                        amount: 0,
                        cardLabel: 'Cortesia Aniversário',
                        coveredGuestIds: [evaluator.id],
                      })
                    }
                    className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isProcessingPayment
                        ? 'Confirmando cortesia...'
                        : 'Confirmar cortesia e avaliar restaurante'}
                    </span>
                  </button>
                ) : (
                  <PaymentSimulationCard
                    reservationCode={reservation.code}
                    holderName={evaluatorLabel}
                    amount={birthdayCheckout.hostRemainingAfterCourtesy}
                    isProcessing={isProcessingPayment}
                    onPay={(method, cardLabel) => {
                      void onConfirmSimulatedPayment({
                        scope: 'birthday_excess',
                        method,
                        amount: birthdayCheckout.hostRemainingAfterCourtesy,
                        cardLabel,
                        coveredGuestIds: [evaluator.id],
                      });
                    }}
                  />
                )}
              </div>
            )}
          </div>
        )}

      {/* REGRA 2: Mesa solo (1 pessoa) — sem seletor "Como você vai pagar hoje?", direto para Cartão/Pix */}
      {!campaign && coherence.uiMode === 'solo_direct' && (
        <div className="space-y-4">
          <PaymentSimulationCard
            reservationCode={reservation.code}
            holderName={evaluatorLabel}
            amount={coherence.myRemainingAmount}
            isProcessing={isProcessingPayment}
            onPay={handlePaySubmit}
          />
        </div>
      )}

      {/* REGRA 3: Último pagante restante em grupo — oculta seletor e "Vou pagar a conta toda" */}
      {!campaign && coherence.uiMode === 'last_remaining_payer' && (
        <div className="space-y-4">
          <div
            data-testid="act3-last-payer-card"
            className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
          >
            {alreadyPaidOthers.length > 0 && (
              <div
                data-testid="act3-partial-paid-notice"
                className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center flex-wrap gap-x-2 gap-y-1 tabular-nums"
              >
                <span className="font-semibold">Já pagaram:</span>
                {alreadyPaidOthers.map((g) => {
                  const payerDisplay = getDisplayGuestNameById(
                    tableGuests,
                    g.guestId,
                    evaluator.id,
                    g.name,
                    { short: true }
                  );
                  return (
                    <span key={g.guestId} className="inline-flex items-center gap-1 font-medium">
                      {payerDisplay} ({formatBRL(g.payment?.amount ?? g.shareAmount)}){' '}
                      <strong>Pago ✓</strong>
                    </span>
                  );
                })}
              </div>
            )}

            <p
              data-testid="act3-last-payer-heading"
              className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
            >
              {transparency.notOrderedRows.length > 0
                ? 'Sua parte na mesa:'
                : 'Falta apenas a sua parte:'}{' '}
              <span className="text-[#EA1D2C]">
                {formatBRL(coherence.myRemainingAmount)}
              </span>
            </p>

            <p
              data-testid="act3-coupon-preview-rule"
              className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
            >
              Após pagar, seu cupomzinho será calculado sobre{' '}
              <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                {formatBRL(couponBasis.couponSpentBasis)}
              </strong>{' '}
              →{' '}
              <strong className="text-[#EA1D2C]">
                {previewRule.discountPercent}% OFF (teto {formatBRL(previewRule.maxCap)})
              </strong>
            </p>
          </div>

          <PaymentSimulationCard
            reservationCode={reservation.code}
            holderName={evaluatorLabel}
            amount={coherence.myRemainingAmount}
            isProcessing={isProcessingPayment}
            onPay={handlePaySubmit}
          />
        </div>
      )}

      {/* REGRAS 4A e 4B: 2+ pagantes pendentes (group_choice_full ou group_choice_remaining) */}
      {!campaign &&
        (coherence.uiMode === 'group_choice_full' ||
          coherence.uiMode === 'group_choice_remaining') && (
          <div className="space-y-4">
            <div
              data-testid="act3-payment-selector"
              className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
            >
              <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
                <span>Como você vai pagar hoje?</span>
              </p>

              {alreadyPaidOthers.length > 0 && (
                <div
                  data-testid="act3-partial-paid-notice"
                  className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center flex-wrap gap-x-2 gap-y-1 tabular-nums"
                >
                  <span className="font-semibold">Já pagaram:</span>
                  {alreadyPaidOthers.map((g) => {
                    const payerDisplay = getDisplayGuestNameById(
                      tableGuests,
                      g.guestId,
                      evaluator.id,
                      g.name,
                      { short: true }
                    );
                    return (
                      <span key={g.guestId} className="inline-flex items-center gap-1 font-medium">
                        {payerDisplay} ({formatBRL(g.payment?.amount ?? g.shareAmount)}){' '}
                        <strong>Pago ✓</strong>
                      </span>
                    );
                  })}
                </div>
              )}

              <div
                className="grid grid-cols-1 gap-2"
                role="radiogroup"
                aria-label="Escolher forma de pagamento da mesa"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!payFullTable}
                  data-testid="pay-mode-individual"
                  disabled={isProcessingPayment}
                  onClick={() => onTogglePayFullTable(false)}
                  className={`w-full px-3.5 py-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    !payFullTable
                      ? 'border-[#EA1D2C] bg-[#EA1D2C]/5 dark:bg-[#EA1D2C]/10'
                      : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C]/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        !payFullTable
                          ? 'border-[#EA1D2C]'
                          : 'border-[#D4D1C9] dark:border-[#52525B]'
                      }`}
                    >
                      {!payFullTable && (
                        <span className="w-2 h-2 rounded-full bg-[#EA1D2C]" />
                      )}
                    </span>
                    <span className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                      Pagar só minha parte ({formatBRL(coherence.myRemainingAmount)})
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={payFullTable}
                  data-testid="pay-mode-full-table"
                  disabled={isProcessingPayment}
                  onClick={() => onTogglePayFullTable(true)}
                  className={`w-full px-3.5 py-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    payFullTable
                      ? 'border-[#EA1D2C] bg-[#EA1D2C]/5 dark:bg-[#EA1D2C]/10'
                      : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C]/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        payFullTable
                          ? 'border-[#EA1D2C]'
                          : 'border-[#D4D1C9] dark:border-[#52525B]'
                      }`}
                    >
                      {payFullTable && (
                        <span className="w-2 h-2 rounded-full bg-[#EA1D2C]" />
                      )}
                    </span>
                    <span className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums">
                      {coherence.uiMode === 'group_choice_full'
                        ? `Vou pagar a conta toda (${formatBRL(coherence.remainingTablePayableAmount)})`
                        : `Quitar o restante da mesa (${coherence.otherPendingNamesLabel} + você • ${formatBRL(coherence.remainingTablePayableAmount)})`}
                    </span>
                  </div>
                </button>
              </div>

              <p
                data-testid="act3-coupon-preview-rule"
                className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
              >
                Após pagar, seu cupomzinho será calculado sobre{' '}
                <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
                  {formatBRL(couponBasis.couponSpentBasis)}
                </strong>{' '}
                →{' '}
                <strong className="text-[#EA1D2C]">
                  {previewRule.discountPercent}% OFF (teto {formatBRL(previewRule.maxCap)})
                </strong>
              </p>
            </div>

            <PaymentSimulationCard
              reservationCode={reservation.code}
              holderName={evaluatorLabel}
              amount={currentPayAmount}
              isProcessing={isProcessingPayment}
              onPay={handlePaySubmit}
            />
          </div>
        )}

      {/* ETAPA B: Avaliar Restaurante (liberada após quitação própria, cobertura por amigo, cortesia ou consumo R$ 0) */}
      {!campaign && coherence.canUnlockRating && !zeroGuestPayingFriends && (
        <div
          data-testid="act3-rating-stage"
          className="space-y-4"
        >
          {ownPayment && (
            <div
              role="status"
              data-testid="act3-payment-approved-banner"
              className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/90 dark:bg-emerald-950/35 px-4 py-3.5 flex items-start gap-2.5"
            >
              <CheckCircle2
                className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-100 leading-snug">
                  {ownPayment.method === 'birthday_courtesy'
                    ? '🎂 Cortesia de aniversário confirmada! Agora avalie o restaurante para liberar seu cupomzinho.'
                    : 'Pagamento aprovado! Agora avalie o restaurante para liberar seu cupomzinho.'}
                </p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {ownPayment.method === 'birthday_courtesy'
                    ? `${formatBRL(0)} · Cortesia Aniversário`
                    : `${formatBRL(ownPayment.amount)} via ${
                        ownPayment.method === 'pix'
                          ? 'Pix'
                          : ownPayment.cardLabel || 'Cartão •••• 4829'
                      }`}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5 transition-colors duration-500">
            {/* 5 Large Clickable Stars */}
            <div className="space-y-2.5">
              <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                Como foi sua experiência?
              </h2>
              <div
                className="grid grid-cols-5 gap-2"
                role="radiogroup"
                aria-label="Avaliar de 1 a 5 estrelas"
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= rating;
                  return (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={rating === star}
                      aria-label={`${star} ${star === 1 ? 'estrela' : 'estrelas'}`}
                      onClick={() => onChangeRating(star)}
                      className={`h-13 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                        active
                          ? 'border-amber-400/70 bg-amber-50/70 dark:bg-amber-950/25'
                          : 'border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-amber-400/40'
                      }`}
                    >
                      <Star
                        className={`w-6 h-6 transition-colors ${
                          active
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#D4D1C9] dark:text-[#52525B]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Simple Human Feedback Chips */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                O que chamou atenção? (opcional)
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Destaques da visita">
                {FEEDBACK_TAGS.map((tag) => {
                  const active = feedbackTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onToggleFeedbackTag(tag)}
                      aria-pressed={active}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                          : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#1A1A1A]/30'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Friendly Toggle Switch */}
            <div className="pt-1 border-t border-[#E8E6E1] dark:border-[#27272A]">
              <div className="flex items-start justify-between gap-3 pt-3">
                <div className="min-w-0">
                  <label
                    htmlFor="benefits-switch"
                    className="text-sm font-medium text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug block cursor-pointer"
                  >
                    Quero receber mimos e descontos desse restaurante
                  </label>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                    {phoneSimulated} • simulação
                  </p>
                </div>
                <button
                  id="benefits-switch"
                  type="button"
                  role="switch"
                  aria-checked={optInAccepted}
                  onClick={() => onToggleOptIn(!optInAccepted)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EA1D2C] ${
                    optInAccepted ? 'bg-[#EA1D2C]' : 'bg-[#D4D1C9] dark:bg-[#3F3F46]'
                  }`}
                >
                  <span className="sr-only">Receber mimos e descontos desse restaurante</span>
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                      optInAccepted ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Guest Birthday CRM Cascade Opt-In (optional DD/MM for non-host guests) */}
            {renderGuestBirthdayCrmBox('rating')}

            {/* Single Primary CTA */}
            <button
              type="button"
              disabled={isGeneratingCampaign || !optInAccepted}
              onClick={() => void handleSubmitReviewAndOptionalBirthday()}
              data-testid="act3-submit-review-btn"
              className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-50 disabled:cursor-not-allowed text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Ticket className="w-4 h-4" aria-hidden="true" />
              <span>
                {isGeneratingCampaign
                  ? 'Preparando seu cupomzinho...'
                  : 'Avaliar e pegar meu cupom'}
              </span>
            </button>

            {!optInAccepted && (
              <p className="text-[11px] text-center text-[#6B7280] dark:text-[#A1A1AA]">
                Ative a chave acima pra liberar seu cupom da próxima visita.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ETAPA C: Animated Visual "Cupomzinho" Perforated Ticket */}
      {campaign && (
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="space-y-4"
          data-testid="cupomzinho-ticket"
        >
          <div className="relative rounded-2xl border-2 border-dashed border-[#EA1D2C]/60 bg-white dark:bg-[#18181B] shadow-md overflow-visible transition-colors duration-500">
            {/* Top Half: Big Red % OFF Highlight + Warm Message */}
            <div className="p-5 pb-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#6B7280] dark:text-[#A1A1AA]">
                    Cupomzinho · {reservation.restaurantName}
                  </p>
                  <p
                    data-testid="cupomzinho-percent"
                    className="font-display text-4xl font-extrabold tracking-tight text-[#EA1D2C] leading-none mt-1 tabular-nums"
                  >
                    {campaign.discountPercent}% OFF
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-1 tabular-nums">
                    Desconto de até {formatBRL(campaign.maxCap)} na próxima visita
                  </p>
                </div>
                <div className="w-11 h-11 rounded-xl bg-[#EA1D2C]/10 flex items-center justify-center text-[#EA1D2C] shrink-0">
                  <Ticket className="w-5 h-5" aria-hidden="true" />
                </div>
              </div>

              {paymentBadgeLabel && (
                <p
                  data-testid="cupomzinho-payment-badge"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{paymentBadgeLabel}</span>
                </p>
              )}

              <p className="text-sm text-[#1A1A1A] dark:text-[#E4E4E7] leading-relaxed pt-1">
                {campaign.mensagem}
              </p>
            </div>

            {/* Perforated Tear Line with Aligned Semicircular Ticket Cutouts */}
            <div className="relative flex items-center py-0.5">
              <div
                aria-hidden="true"
                className="w-6 h-6 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] lg:bg-white lg:dark:bg-[#18181B] border-r-2 border-dashed border-[#EA1D2C]/60 absolute -left-3.5 top-1/2 -translate-y-1/2 z-10"
              />
              <div className="w-full border-t-2 border-dashed border-[#E8E6E1] dark:border-[#27272A] mx-4" />
              <div
                aria-hidden="true"
                className="w-6 h-6 rounded-full bg-[#FAF9F6] dark:bg-[#0D0D0F] lg:bg-white lg:dark:bg-[#18181B] border-l-2 border-dashed border-[#EA1D2C]/60 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10"
              />
            </div>

            {/* Bottom Stub: Copyable Code + 15-Day Validity */}
            <div className="p-5 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A]">
                <div className="min-w-0">
                  <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] block">
                    Código do cupom
                  </span>
                  <span
                    data-testid="generated-coupon-code"
                    className="font-display text-lg font-extrabold tracking-wider text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
                  >
                    {campaign.codigoCupom}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCoupon(campaign.codigoCupom)}
                  aria-label={`Copiar código ${campaign.codigoCupom}`}
                  className="h-10 px-3.5 rounded-lg bg-[#EA1D2C] hover:bg-[#C81522] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
                  <span>
                    Válido por {campaign.validadeDias} dias (até{' '}
                    {formatExpiryDate(campaign.validadeDias)})
                  </span>
                </span>
              </div>
            </div>
          </div>

          {renderGuestBirthdayCrmBox('coupon')}

          <p className="text-xs text-center text-emerald-700 dark:text-emerald-400 font-medium">
            Guardamos esse cupomzinho na sua carteira pra quando quiser voltar.
          </p>

          <button
            type="button"
            onClick={onStartNewExperience}
            className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Procurar outro lugar (Começar do zero)</span>
          </button>
        </motion.div>
      )}
    </section>
  );
}
