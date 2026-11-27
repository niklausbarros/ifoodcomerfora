import { useState } from 'react';
import {
  CreditCard,
  QrCode,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import type { TablePaymentMethod } from '../types/journey.ts';
import { formatBRL } from '../utils/metrics.ts';

interface PaymentSimulationCardProps {
  reservationCode: string;
  holderName: string;
  amount: number;
  isProcessing: boolean;
  onPay: (method: TablePaymentMethod, cardLabel?: string) => void;
}

const FICTIONAL_CARD_LABEL = 'Mastercard •••• 4829';

export function PaymentSimulationCard({
  reservationCode,
  holderName,
  amount,
  isProcessing,
  onPay,
}: PaymentSimulationCardProps) {
  const [selectedMethod, setSelectedMethod] =
    useState<TablePaymentMethod>('credit_card');
  const [copiedPix, setCopiedPix] = useState(false);

  const cleanCode = reservationCode.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'IFD0000';
  const pixCopyPaste = `00020126580014BR.GOV.BCB.PIX0126IFOODCOMERFORA-${cleanCode}5204000053039865802BR5915IFOODCOMERFORA6304A1B2`;

  const handleCopyPix = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(pixCopyPaste).catch(() => {});
    }
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 1800);
  };

  return (
    <div
      data-testid="payment-simulation-card"
      className="rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] p-4 space-y-4 transition-colors duration-500"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
          Forma de pagamento (Simulação MVP)
        </h2>
        <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] whitespace-nowrap">
          1 clique
        </span>
      </div>

      {/* 2-Tab Segmented Selector: Credit Card vs Pix */}
      <div
        role="tablist"
        aria-label="Escolher meio de pagamento"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF9F6] dark:bg-[#0D0D0F] border border-[#E8E6E1] dark:border-[#27272A]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedMethod === 'credit_card'}
          data-testid="payment-tab-card"
          disabled={isProcessing}
          onClick={() => setSelectedMethod('credit_card')}
          className={`h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
            selectedMethod === 'credit_card'
              ? 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] shadow-xs border border-[#E8E6E1] dark:border-[#27272A]'
              : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <CreditCard className="w-4 h-4 text-[#EA1D2C] shrink-0" aria-hidden="true" />
          <span>Cartão de Crédito</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selectedMethod === 'pix'}
          data-testid="payment-tab-pix"
          disabled={isProcessing}
          onClick={() => setSelectedMethod('pix')}
          className={`h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
            selectedMethod === 'pix'
              ? 'bg-white dark:bg-[#18181B] text-[#1A1A1A] dark:text-[#F4F4F5] shadow-xs border border-[#E8E6E1] dark:border-[#27272A]'
              : 'text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5]'
          }`}
        >
          <QrCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>Pix</span>
        </button>
      </div>

      {selectedMethod === 'credit_card' ? (
        <div data-testid="payment-panel-card" className="space-y-3.5">
          {/* Pre-filled Fictional Credit Card Visual */}
          <div className="rounded-xl bg-[#1A1A1A] dark:bg-[#0D0D0F] border border-[#27272A] text-white p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <span className="inline-flex items-center" aria-hidden="true">
                  <span className="w-4 h-4 rounded-full bg-[#EB001B] inline-block" />
                  <span className="w-4 h-4 rounded-full bg-[#F79E1B] -ml-1.5 inline-block opacity-90" />
                </span>
                <span className="font-display text-sm font-bold tracking-wide tabular-nums">
                  {FICTIONAL_CARD_LABEL}
                </span>
              </div>
              <span className="text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                Crédito
              </span>
            </div>

            <div className="flex items-end justify-between gap-3 text-xs">
              <div className="min-w-0">
                <span className="text-[10px] text-zinc-400 block">Titular</span>
                <span className="font-semibold text-zinc-100 truncate block">
                  {holderName}
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] text-zinc-400 block">Validade</span>
                <span className="font-semibold text-zinc-100 tabular-nums">
                  08/30
                </span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-white/10 flex items-center gap-1.5 text-[11px] text-zinc-300">
              <ShieldCheck
                className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>iFood Pago · Dados fictícios de demonstração</span>
            </div>
          </div>

          <button
            type="button"
            data-testid="pay-submit-btn"
            disabled={isProcessing}
            onClick={() => onPay('credit_card', FICTIONAL_CARD_LABEL)}
            className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-65 disabled:cursor-wait text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Confirmando pagamento simulado...</span>
              </>
            ) : (
              <>
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                <span className="tabular-nums">
                  Pagar {formatBRL(amount)} no Cartão
                </span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div data-testid="payment-panel-pix" className="space-y-3.5">
          {/* Instant Pix Card */}
          <div className="rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-[#1A1A1A] dark:text-[#F4F4F5]">
                  Pix instantâneo
                </p>
                <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">
                  Confirmação imediata na mesa · Simulação MVP
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] text-[#6B7280] dark:text-[#A1A1AA] block">
                  Pix copia e cola (fictício)
                </span>
                <p
                  data-testid="pix-copy-code-text"
                  className="font-mono text-[11px] text-[#1A1A1A] dark:text-[#E4E4E7] truncate"
                >
                  {pixCopyPaste}
                </p>
              </div>
              <button
                type="button"
                data-testid="copy-pix-code-btn"
                onClick={handleCopyPix}
                aria-label="Copiar código Pix fictício"
                className="h-9 px-2.5 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] hover:border-[#EA1D2C] text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
              >
                {copiedPix ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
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
          </div>

          <button
            type="button"
            data-testid="pay-submit-btn"
            disabled={isProcessing}
            onClick={() => onPay('pix')}
            className="w-full h-12 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-65 disabled:cursor-wait text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Confirmando pagamento simulado...</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4" aria-hidden="true" />
                <span className="tabular-nums">
                  Pagar {formatBRL(amount)} com Pix agora
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
