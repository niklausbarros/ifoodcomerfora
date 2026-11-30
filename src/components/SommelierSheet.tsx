import { useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Sparkles,
  CupSoda,
  CakeSlice,
  Plus,
  Users,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Info,
} from 'lucide-react';
import type {
  DietaryRestriction,
  MenuItem,
  OrderItem,
  SommelierItemSuggestion,
  SommelierRecommendation,
  TableGuest,
} from '../types/journey.ts';
import { formatBRL } from '../utils/metrics.ts';

interface SommelierSheetProps {
  isOpen: boolean;
  isLoading: boolean;
  triggerDishName: string | null;
  activeGuest: TableGuest;
  activeGuestLabel?: string;
  isCollaborative: boolean;
  disableSharedOrdering?: boolean;
  activeRestrictions: DietaryRestriction[];
  menuItems: MenuItem[];
  orderItems: OrderItem[];
  recommendation: SommelierRecommendation | null;
  onAddItem: (item: MenuItem, viaUpsellIA: boolean, sharedWithTable?: boolean) => void;
  onClose: () => void;
}

export function SommelierSheet({
  isOpen,
  isLoading,
  triggerDishName,
  activeGuest,
  activeGuestLabel,
  isCollaborative,
  disableSharedOrdering = false,
  activeRestrictions,
  menuItems,
  orderItems,
  recommendation,
  onAddItem,
  onClose,
}: SommelierSheetProps) {
  const [addedInSession, setAddedInSession] = useState(false);
  const [expandedDetail, setExpandedDetail] = useState<
    Record<string, 'why' | 'allergen' | null>
  >({});

  if (!isOpen) return null;

  const displayGuestLabel =
    activeGuestLabel?.trim() ||
    activeGuest.name.trim() ||
    (activeGuest.isHost ? 'Você' : 'Convidado');

  const toggleDisclosure = (slotKey: string, panel: 'why' | 'allergen') => {
    setExpandedDetail((prev) => ({
      ...prev,
      [slotKey]: prev[slotKey] === panel ? null : panel,
    }));
  };

  const handleAddFromSheet = (item: MenuItem, sharedWithTable: boolean) => {
    onAddItem(item, true, sharedWithTable);
    setAddedInSession(true);
  };

  const renderSlot = (
    slotKey: 'drink' | 'dessert',
    suggestion: SommelierItemSuggestion | null
  ) => {
    if (!suggestion) return null;
    const item = menuItems.find((m) => m.id === suggestion.itemId);
    if (!item) return null;

    const alreadyInOrder = orderItems.some(
      (o) =>
        o.menuItemId === item.id &&
        (o.sharedWithTable || o.orderedByGuestId === activeGuest.id)
    );
    const activePanel = expandedDetail[slotKey] ?? null;

    return (
      <div
        key={slotKey}
        data-testid={`sommelier-slot-${slotKey}`}
        className="p-4 rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] space-y-2.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#EA1D2C] flex items-center gap-1.5">
              {slotKey === 'drink' ? (
                <CupSoda className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CakeSlice className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {slotKey === 'drink' ? 'Pra beber junto' : 'Pra fechar doce'}
              </span>
            </p>
            <h3 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] mt-0.5">
              {item.name}
            </h3>
          </div>
          <span className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5] tabular-nums shrink-0">
            {formatBRL(item.price)}
          </span>
        </div>

        <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] leading-relaxed">
          {suggestion.pitchHarmonizacao}
        </p>

        {/* Action & Instant Disclosure Controls */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => handleAddFromSheet(item, false)}
            data-testid={`sommelier-add-${slotKey}`}
            aria-label={`Adicionar ${item.name} para ${displayGuestLabel}`}
            className={`h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              alreadyInOrder
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-[#EA1D2C] hover:bg-[#C81522] text-white'
            }`}
          >
            {alreadyInOrder ? (
              <span>✓ Na comanda</span>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Adicionar</span>
              </>
            )}
          </button>

          {isCollaborative && (
            <button
              type="button"
              disabled={disableSharedOrdering}
              onClick={() => handleAddFromSheet(item, true)}
              title={
                disableSharedOrdering
                  ? 'Divisão geral bloqueada porque um participante já pagou'
                  : undefined
              }
              aria-label={`Dividir ${item.name} com a mesa`}
              className="h-10 px-3 rounded-xl border border-[#EA1D2C]/40 text-[#EA1D2C] hover:bg-[#EA1D2C]/10 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {disableSharedOrdering ? 'Divisão bloqueada' : 'Dividir c/ mesa'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleDisclosure(slotKey, 'why')}
            aria-expanded={activePanel === 'why'}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activePanel === 'why'
                ? 'border-[#1A1A1A] dark:border-[#F4F4F5] text-[#1A1A1A] dark:text-[#F4F4F5] bg-[#FAF9F6] dark:bg-[#0D0D0F]'
                : 'border-[#E8E6E1] dark:border-[#27272A] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>Por que combina?</span>
            {activePanel === 'why' ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleDisclosure(slotKey, 'allergen')}
            aria-expanded={activePanel === 'allergen'}
            className={`h-9 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              activePanel === 'allergen'
                ? 'border-[#1A1A1A] dark:border-[#F4F4F5] text-[#1A1A1A] dark:text-[#F4F4F5] bg-[#FAF9F6] dark:bg-[#0D0D0F]'
                : 'border-[#E8E6E1] dark:border-[#27272A] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>Alergênicos?</span>
            {activePanel === 'allergen' ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {activePanel === 'why' && (
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] text-xs text-[#1A1A1A] dark:text-[#E4E4E7] leading-relaxed">
            {suggestion.respostaPorQueCombina}
          </div>
        )}
        {activePanel === 'allergen' && (
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] text-xs text-emerald-700 dark:text-emerald-400 flex items-start gap-2 leading-relaxed">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{suggestion.notaAlergenicos}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sommelier-sheet-title"
      data-testid="sommelier-sheet"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 28 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="max-w-md w-full max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A] shadow-2xl transition-colors duration-300"
      >
        {/* Top Grab Handle */}
        <div className="pt-3 pb-1 flex justify-center">
          <span
            aria-hidden="true"
            className="w-10 h-1.5 rounded-full bg-[#D4D1C9] dark:bg-[#3F3F46]"
          />
        </div>

        <div className="px-5 pt-2 pb-6 space-y-4">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#EA1D2C] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Dica da Casa</span>
              </p>
              <h2
                id="sommelier-sheet-title"
                className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug mt-0.5"
              >
                {isCollaborative && !activeGuest.isHost
                  ? `Combina com o pedido de ${displayGuestLabel}`
                  : 'Combina com seu pedido'}
              </h2>
              {activeRestrictions.length > 0 && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                  Respeitando: {activeRestrictions.join(' · ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Dica da Casa"
              data-testid="sommelier-sheet-close"
              className="w-10 h-10 rounded-full bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body: Loading Skeleton or Suggestions */}
          {isLoading ? (
            <div
              aria-live="polite"
              data-testid="sommelier-loading"
              className="space-y-3 py-1"
            >
              <p className="text-xs font-medium text-[#1A1A1A] dark:text-[#E4E4E7]">
                Escolhendo o que combina com{' '}
                {triggerDishName ? `seu ${triggerDishName}` : 'seu pedido'}...
              </p>
              {[1, 2].map((idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] space-y-2.5"
                >
                  <div className="h-3.5 w-28 rounded skeleton-shimmer" />
                  <div className="h-4 w-3/4 rounded skeleton-shimmer" />
                  <div className="h-3 w-full rounded skeleton-shimmer" />
                  <div className="h-9 w-36 rounded-xl skeleton-shimmer" />
                </div>
              ))}
            </div>
          ) : recommendation && (recommendation.drink || recommendation.dessert) ? (
            <div className="space-y-3" data-testid="sommelier-card">
              {renderSlot('drink', recommendation.drink)}
              {renderSlot('dessert', recommendation.dessert)}

              {activeRestrictions.length > 0 &&
                (!recommendation.drink || !recommendation.dessert) && (
                  <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] px-1">
                    Alguma opção ficou de fora pra respeitar direitinho a restrição (
                    {activeRestrictions.join(', ')}).
                  </p>
                )}
            </div>
          ) : (
            <div className="p-4 rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] flex items-start gap-2.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#EA1D2C]" aria-hidden="true" />
              <p>
                Não encontramos bebida ou sobremesa que atenda todas as restrições juntas (
                {activeRestrictions.join(', ')}). Vale conferir com o garçom!
              </p>
            </div>
          )}

          {/* Footer Secondary Action (preserves menu scroll position) */}
          <button
            type="button"
            onClick={onClose}
            data-testid="sommelier-sheet-dismiss"
            className={`w-full h-11 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              addedInSession
                ? 'bg-[#1A1A1A] dark:bg-[#F4F4F5] text-white dark:text-[#0D0D0F]'
                : 'border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
            }`}
          >
            {addedInSession
              ? 'Pronto, voltar pro cardápio'
              : 'Agora não, continuar no cardápio'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
