import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Star,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Ticket,
  Calendar,
  Users,
  User,
} from 'lucide-react';
import { FEEDBACK_TAGS } from '../data/mockData.ts';
import type {
  CloudSyncStatus,
  CrmCampaign,
  OrderItem,
  Reservation,
  TableGuest,
} from '../types/journey.ts';
import {
  calculateCouponRule,
  calculateOrderMetrics,
  calculateTableSplit,
  formatBRL,
  getGuestDisplayLabel,
  getGuestDisplayLabelById,
  getGuestInitials,
} from '../utils/metrics.ts';

interface Act3PostVisitProps {
  reservation: Reservation;
  activeGuestId: string;
  onSelectActiveGuest: (guestId: string) => void;
  payFullTable: boolean;
  onTogglePayFullTable: (checked: boolean) => void;
  cloudSyncStatus: CloudSyncStatus;
  orderItems: OrderItem[];
  rating: number;
  onChangeRating: (stars: number) => void;
  feedbackTags: string[];
  onToggleFeedbackTag: (tag: string) => void;
  phoneSimulated: string;
  optInAccepted: boolean;
  onToggleOptIn: (checked: boolean) => void;
  isGeneratingCampaign: boolean;
  campaign: CrmCampaign | null;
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
  onSelectActiveGuest,
  payFullTable,
  onTogglePayFullTable,
  cloudSyncStatus,
  orderItems,
  rating,
  onChangeRating,
  feedbackTags,
  onToggleFeedbackTag,
  phoneSimulated,
  optInAccepted,
  onToggleOptIn,
  isGeneratingCampaign,
  campaign,
  onGenerateBenefit,
  onStartNewExperience,
}: Act3PostVisitProps) {
  const [showItems, setShowItems] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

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

  const metrics = useMemo(
    () => calculateOrderMetrics(orderItems),
    [orderItems]
  );
  const split = useMemo(
    () => calculateTableSplit(orderItems, tableGuests),
    [orderItems, tableGuests]
  );

  const evaluatorRow =
    split.byGuest.find((r) => r.guestId === evaluator.id) ?? split.byGuest[0];
  const individualShare = evaluatorRow?.totalShare ?? 0;
  const payableAmount =
    !isCollaborative || payFullTable ? split.tableTotal : individualShare;
  const effectiveSpentForCoupon = payableAmount;

  const previewRule = calculateCouponRule(effectiveSpentForCoupon, rating);

  const handleCopyCoupon = (code: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <section aria-label="Pós-visita e cupom" className="p-4 pb-8 space-y-5">
      {/* Compact Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#F4F4F5] leading-tight">
            {campaign ? 'Seu cupomzinho chegou!' : 'Obrigado pela visita!'}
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

      {/* Discreet Evaluator Switcher for Collaborative Tables */}
      {isCollaborative && !campaign && (
        <div
          data-testid="act3-evaluator-switcher"
          className="flex items-center justify-between gap-2 flex-wrap"
        >
          <span className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
            Quem está avaliando?
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {tableGuests.map((guest, idx) => {
              const selected = guest.id === evaluator.id;
              const hasName = guest.name.trim().length > 0;
              const guestLabel = getGuestDisplayLabel(guest, idx);
              return (
                <button
                  key={guest.id}
                  type="button"
                  onClick={() => onSelectActiveGuest(guest.id)}
                  aria-pressed={selected}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                      : 'bg-white dark:bg-[#18181B] text-[#6B7280] dark:text-[#A1A1AA] border-[#E8E6E1] dark:border-[#27272A]'
                  }`}
                >
                  <span className="text-[10px] font-bold opacity-80 inline-flex items-center">
                    {hasName ? (
                      getGuestInitials(guest.name)
                    ) : (
                      <User className="w-3 h-3" aria-hidden="true" />
                    )}
                  </span>
                  <span>{guestLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Compact Bill Total (dynamically updates when "Vou pagar a conta toda" is selected) */}
      <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] overflow-hidden transition-colors duration-500">
        <button
          type="button"
          onClick={() => setShowItems((prev) => !prev)}
          aria-expanded={showItems}
          data-testid="act3-toggle-items-btn"
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAF9F6]/60 dark:hover:bg-[#0D0D0F]/40 transition-colors"
        >
          {isCollaborative ? (
            payFullTable ? (
              <div className="min-w-0">
                <p
                  data-testid="act3-payable-label"
                  className="text-xs font-semibold text-[#1A1A1A] dark:text-[#E4E4E7]"
                >
                  Total que você vai pagar
                </p>
                <p
                  data-testid="act3-payable-amount"
                  className="font-display text-2xl font-extrabold text-[#EA1D2C] tabular-nums leading-tight mt-0.5"
                >
                  {formatBRL(split.tableTotal)}
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                  Conta completa da mesa ({metrics.totalItems}{' '}
                  {metrics.totalItems === 1 ? 'item' : 'itens'} · {tableGuests.length}{' '}
                  pessoas)
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-4 flex-wrap">
                <div>
                  <p
                    data-testid="act3-payable-label"
                    className="text-xs text-[#6B7280] dark:text-[#A1A1AA]"
                  >
                    {evaluator.isHost ? 'Sua parte' : `Parte de ${evaluatorLabel}`}
                  </p>
                  <p
                    data-testid="act3-payable-amount"
                    className="font-display text-xl font-extrabold text-[#EA1D2C] tabular-nums"
                  >
                    {formatBRL(individualShare)}
                  </p>
                </div>
                <div className="h-8 w-px bg-[#E8E6E1] dark:bg-[#27272A]" aria-hidden="true" />
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Total da mesa ({metrics.totalItems}{' '}
                    {metrics.totalItems === 1 ? 'item' : 'itens'})
                  </p>
                  <p
                    data-testid="act3-table-total"
                    className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums"
                  >
                    {formatBRL(split.tableTotal)}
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
                {formatBRL(metrics.finalTicket)}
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
            {isCollaborative && payFullTable && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                Todos os itens de todos os participantes estão incluídos no total.
              </p>
            )}
            <ul className="space-y-1.5">
              {orderItems.map((item, idx) => {
                const ownerTag = item.sharedWithTable
                  ? `Mesa ÷${tableGuests.length}`
                  : getGuestDisplayLabelById(
                      tableGuests,
                      item.orderedByGuestId,
                      item.orderedByName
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
              {split.byGuest.map((row, idx) => (
                <span key={row.guestId}>
                  {idx > 0 && ' • '}
                  <strong className="text-[#1A1A1A] dark:text-[#E4E4E7]">
                    {row.name}:
                  </strong>{' '}
                  {formatBRL(row.individualTotal)}
                </span>
              ))}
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
                {formatBRL(split.tableTotal)}
              </span>
            </p>
          </div>
        )}
      </div>

      {/* Explicit 2-Option Payment Selector (Collaborative Tables >= 2 guests) */}
      {isCollaborative && !campaign && (
        <div
          data-testid="act3-payment-selector"
          className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-3 transition-colors duration-500"
        >
          <p className="text-xs font-bold text-[#1A1A1A] dark:text-[#F4F4F5] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#EA1D2C]" aria-hidden="true" />
            <span>Como você vai pagar hoje?</span>
          </p>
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
                <span className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Pagar só minha parte ({formatBRL(individualShare)})
                </span>
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={payFullTable}
              data-testid="pay-mode-full-table"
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
                <span className="text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Vou pagar a conta toda ({formatBRL(split.tableTotal)})
                </span>
              </div>
            </button>
          </div>
          <p
            data-testid="act3-coupon-preview-rule"
            className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] tabular-nums"
          >
            Cupomzinho calculado sobre{' '}
            <strong className="text-[#1A1A1A] dark:text-[#F4F4F5]">
              {formatBRL(effectiveSpentForCoupon)}
            </strong>{' '}
            →{' '}
            <strong className="text-[#EA1D2C]">
              {previewRule.discountPercent}% OFF (teto {formatBRL(previewRule.maxCap)})
            </strong>
          </p>
        </div>
      )}

      {/* Step 1: Lean Rating + Friendly Switches */}
      {!campaign ? (
        <div className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-5 space-y-5 transition-colors duration-500">
          {/* 5 Large Clickable Stars */}
          <div className="space-y-2.5">
            <h2 className="font-display text-base font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
              {isCollaborative && !evaluator.isHost
                ? `Como foi a experiência pra ${evaluatorLabel}?`
                : 'Como foi sua experiência?'}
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

          {/* Single Primary CTA */}
          <button
            type="button"
            disabled={isGeneratingCampaign || !optInAccepted}
            onClick={onGenerateBenefit}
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
      ) : (
        /* Step 2: Animated Visual "Cupomzinho" Perforated Ticket */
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
