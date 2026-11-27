import { useState, useRef, useEffect } from 'react';
import { Sun, Moon, RotateCcw, Check, Trash2 } from 'lucide-react';
import type { CircadianMode, JourneyAct } from '../types/journey.ts';

interface AppHeaderProps {
  mode: CircadianMode;
  onToggleMode: () => void;
  activeAct: JourneyAct;
  canAccessAct2: boolean;
  canAccessAct3: boolean;
  onSelectAct: (act: JourneyAct) => void;
  onResetJourney: () => void;
  onClearAll: () => void;
}

export function AppHeader({
  mode,
  onToggleMode,
  activeAct,
  canAccessAct2,
  canAccessAct3,
  onSelectAct,
  onResetJourney,
  onClearAll,
}: AppHeaderProps) {
  const [resetOpen, setResetOpen] = useState(false);
  const resetMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (resetMenuRef.current && !resetMenuRef.current.contains(event.target as Node)) {
        setResetOpen(false);
      }
    }
    if (resetOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [resetOpen]);

  const steps: { act: JourneyAct; label: string; enabled: boolean }[] = [
    { act: 1, label: '1. Descobrir', enabled: true },
    { act: 2, label: '2. No Salão', enabled: canAccessAct2 },
    { act: 3, label: '3. Pós-Visita', enabled: canAccessAct3 },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[#E8E6E1] dark:border-[#27272A] bg-white/95 dark:bg-[#18181B]/95 backdrop-blur-md transition-colors duration-500">
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        {/* Brand Mark: Red Location Pin with subtle smile curve + ifood | Comer Fora */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <svg
            width="20"
            height="24"
            viewBox="0 0 24 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M12 1.5C6.75 1.5 2.5 5.72 2.5 10.95C2.5 16.52 9.48 22.72 11.4 24.33C11.75 24.62 12.25 24.62 12.6 24.33C14.52 22.72 21.5 16.52 21.5 10.95C21.5 5.72 17.25 1.5 12 1.5Z"
              fill="#EA1D2C"
            />
            <circle cx="12" cy="10.75" r="3.4" fill="white" />
            <path
              d="M5.5 25.3C8.6 27.1 15.4 27.1 18.5 25.3"
              stroke="#EA1D2C"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className="font-display text-[15px] leading-none tracking-tight whitespace-nowrap flex items-center gap-1">
            <strong className="font-extrabold text-[#EA1D2C] lowercase">ifood</strong>
            <span className="text-[#D4D1C9] dark:text-[#3F3F46] font-normal" aria-hidden="true">
              |
            </span>
            <span className="font-medium text-[#1A1A1A] dark:text-[#F4F4F5]">Comer Fora</span>
          </span>
        </div>

        {/* Header Controls: Circadian Toggle + Reset */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMode}
            aria-label={
              mode === 'day'
                ? 'Alternar para Modo Noite (20h)'
                : 'Alternar para Modo Dia (14h)'
            }
            className="inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[11px] font-medium text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EA1D2C]"
          >
            {mode === 'day' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                <span>14h (Dia)</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>20h (Noite)</span>
              </>
            )}
          </button>

          <div className="relative" ref={resetMenuRef}>
            <button
              type="button"
              onClick={() => setResetOpen((prev) => !prev)}
              aria-expanded={resetOpen}
              aria-label="Começar do zero"
              title="Começar do zero"
              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] text-[11px] font-medium text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] hover:border-[#D4D1C9] dark:hover:border-[#3F3F46] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EA1D2C]"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Começar do zero</span>
            </button>

            {resetOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] shadow-lg p-2 z-50"
              >
                <p className="px-2.5 py-1.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Escolha o que deseja reiniciar:
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onResetJourney();
                    setResetOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs font-medium text-[#1A1A1A] dark:text-[#F4F4F5] hover:bg-[#FAF9F6] dark:hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#EA1D2C] shrink-0" />
                  <div>
                    <div>Nova jornada</div>
                    <div className="text-[11px] font-normal text-[#6B7280] dark:text-[#A1A1AA]">
                      Mantém carteira e histórico
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onClearAll();
                    setResetOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs font-medium text-[#EA1D2C] hover:bg-[#EA1D2C]/10 transition-colors cursor-pointer mt-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <div>
                    <div>Limpar tudo</div>
                    <div className="text-[11px] font-normal text-[#6B7280] dark:text-[#A1A1AA]">
                      Apaga também histórico e cupons
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Clickable 3-Act Progress Bar */}
      <nav aria-label="Progresso da jornada" className="px-3.5 pb-2.5">
        <ol className="grid grid-cols-3 gap-1.5">
          {steps.map((step) => {
            const isActive = activeAct === step.act;
            const isCompleted = activeAct > step.act && step.enabled;
            return (
              <li key={step.act}>
                <button
                  type="button"
                  disabled={!step.enabled}
                  onClick={() => onSelectAct(step.act)}
                  aria-current={isActive ? 'step' : undefined}
                  className={`w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EA1D2C] text-white font-semibold'
                      : step.enabled
                        ? 'bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] hover:bg-[#F2EFE9] dark:hover:bg-[#27272A] cursor-pointer'
                        : 'bg-[#FAF9F6]/60 dark:bg-[#0D0D0F]/50 text-[#9CA3AF] dark:text-[#52525B] cursor-not-allowed'
                  }`}
                >
                  {isCompleted && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                  <span className="truncate">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </header>
  );
}
