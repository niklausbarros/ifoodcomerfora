import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Globe,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  filterSpGeoLocations,
  findNearestSpNeighborhood,
  getSpGeoLocationByKey,
  POPULAR_NEIGHBORHOOD_CHIPS,
  type SpGeoLocation,
} from '../data/spGeo.ts';
import type { ActiveUserLocation } from '../types/journey.ts';

interface LocationSelectorModalProps {
  activeLocation: ActiveUserLocation | null;
  onSelectLocation: (
    location: ActiveUserLocation | null,
    feedbackMessage?: string
  ) => void;
  onClose: () => void;
}

export function LocationSelectorModal({
  activeLocation,
  onSelectLocation,
  onClose,
}: LocationSelectorModalProps) {
  const [filterText, setFilterText] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<{
    tone: 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const filteredLocations = useMemo(
    () => filterSpGeoLocations(filterText),
    [filterText]
  );

  const handleSelectManualNeighborhood = (loc: SpGeoLocation) => {
    onSelectLocation({
      mode: 'manual',
      lat: loc.lat,
      lng: loc.lng,
      label: loc.name,
      locationKey: loc.key,
      fromLabel: loc.fromLabel,
      inLabel: loc.inLabel,
      zona: loc.zona,
    });
    onClose();
  };

  const handleSelectPopularChip = (key: string) => {
    const loc = getSpGeoLocationByKey(key);
    if (loc) {
      handleSelectManualNeighborhood(loc);
    }
  };

  const handleClearLocation = () => {
    onSelectLocation(null);
    onClose();
  };

  const handleUseGps = () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== 'function'
    ) {
      setGpsNotice({
        tone: 'error',
        text: 'Sem acesso ao GPS — você pode escolher seu bairro abaixo.',
      });
      return;
    }

    setGpsNotice(null);
    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const { latitude, longitude } = position.coords;
        const nearest = findNearestSpNeighborhood(latitude, longitude);

        if (!nearest.isWithinGrandeSp) {
          setGpsNotice({
            tone: 'warning',
            text: 'Parece que você está fora de SP! Escolha um bairro abaixo pra explorar o Comer Fora.',
          });
          return;
        }

        const loc = nearest.location;
        onSelectLocation(
          {
            mode: 'gps',
            lat: latitude,
            lng: longitude,
            label: loc.name,
            locationKey: loc.key,
            fromLabel: loc.fromLabel,
            inLabel: loc.inLabel,
            zona: loc.zona,
          },
          `Localização encontrada: pertinho de ${loc.name}`
        );
        onClose();
      },
      () => {
        setIsLocating(false);
        setGpsNotice({
          tone: 'error',
          text: 'Sem acesso ao GPS — você pode escolher seu bairro abaixo.',
        });
      },
      {
        timeout: 8000,
        enableHighAccuracy: false,
        maximumAge: 0,
      }
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      data-testid="location-selector-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="max-w-md w-full max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18181B] border border-[#E8E6E1] dark:border-[#27272A] shadow-2xl overflow-hidden transition-colors duration-300">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-[#D4D1C9] dark:bg-[#3F3F46]" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 sm:pt-5 pb-3 border-b border-[#E8E6E1] dark:border-[#27272A] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="location-modal-title"
              className="font-display text-lg font-bold text-[#1A1A1A] dark:text-[#F4F4F5] leading-snug"
            >
              Onde você está agora?
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#A1A1AA] mt-0.5">
              Mostramos restaurantes pertinho de você com distância real
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar seletor de localização"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#6B7280] dark:text-[#A1A1AA] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] hover:bg-[#FAF9F6] dark:hover:bg-[#27272A] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. Primary GPS CTA */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleUseGps}
              disabled={isLocating}
              data-testid="use-gps-button"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#EA1D2C] hover:bg-[#C81522] disabled:opacity-70 text-white font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isLocating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Buscando sua localização...</span>
                </>
              ) : (
                <>
                  <LocateFixed className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Usar minha localização atual (GPS)</span>
                </>
              )}
            </button>

            {gpsNotice && (
              <div
                role="alert"
                data-testid="gps-modal-notice"
                className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${
                  gpsNotice.tone === 'warning'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
                    : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] border-[#E8E6E1] dark:border-[#27272A] text-[#4B5563] dark:text-[#D4D4D8]'
                }`}
              >
                <Compass className="w-4 h-4 shrink-0 mt-0.5 text-[#EA1D2C]" aria-hidden="true" />
                <span>{gpsNotice.text}</span>
              </div>
            )}
          </div>

          {/* 2. Manual Neighborhood Search */}
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="neighborhood-search-input" className="sr-only">
                Buscar bairro em SP ou Osasco
              </label>
              <Search
                className="w-4 h-4 text-[#9CA3AF] dark:text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="neighborhood-search-input"
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Buscar bairro em SP ou Osasco..."
                data-testid="neighborhood-search-input"
                className="w-full h-11 pl-10 pr-9 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] text-sm text-[#1A1A1A] dark:text-[#F4F4F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#EA1D2C] transition-colors"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  aria-label="Limpar busca de bairro"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#6B7280] hover:text-[#1A1A1A] dark:hover:text-[#F4F4F5] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Popular Quick Chips */}
            {!filterText.trim() && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
                  Bairros populares
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_NEIGHBORHOOD_CHIPS.map((chip) => {
                    const isSelected =
                      activeLocation?.mode === 'manual' &&
                      activeLocation.locationKey === chip.key;
                    return (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => handleSelectPopularChip(chip.key)}
                        data-testid={`popular-chip-${chip.key}`}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#EA1D2C] text-white border-[#EA1D2C]'
                            : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C]/60'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clear Location Filter ("Qualquer região de SP") */}
            <button
              type="button"
              onClick={handleClearLocation}
              data-testid="clear-location-button"
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeLocation === null
                  ? 'bg-[#1A1A1A] text-white border-[#1A1A1A] dark:bg-[#F4F4F5] dark:text-[#0D0D0F] dark:border-[#F4F4F5]'
                  : 'bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] border-[#E8E6E1] dark:border-[#27272A] hover:border-[#EA1D2C]/50'
              }`}
            >
              <span className="flex items-center gap-2">
                <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Qualquer região de SP</span>
              </span>
              {activeLocation === null && (
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </button>

            {/* Full Filtered Neighborhood Directory (42+ neighborhoods) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                <span>
                  {filterText.trim() ? 'Resultados' : 'Todos os bairros e polos'}
                </span>
                <span className="tabular-nums">
                  {filteredLocations.length}{' '}
                  {filteredLocations.length === 1 ? 'região' : 'regiões'}
                </span>
              </div>

              {filteredLocations.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  Nenhum bairro encontrado com &ldquo;{filterText}&rdquo;. Tente outro nome ou escolha &ldquo;Qualquer região de SP&rdquo;.
                </p>
              ) : (
                <ul
                  data-testid="neighborhood-list"
                  className="divide-y divide-[#E8E6E1] dark:divide-[#27272A] border border-[#E8E6E1] dark:border-[#27272A] rounded-xl overflow-hidden bg-white dark:bg-[#18181B]"
                >
                  {filteredLocations.map((loc) => {
                    const isSelected =
                      activeLocation?.locationKey === loc.key &&
                      activeLocation.mode === 'manual';
                    return (
                      <li key={loc.key}>
                        <button
                          type="button"
                          onClick={() => handleSelectManualNeighborhood(loc)}
                          data-testid={`neighborhood-option-${loc.key}`}
                          className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] dark:hover:bg-[#27272A]/60 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MapPin
                              className={`w-4 h-4 shrink-0 ${
                                isSelected
                                  ? 'text-[#EA1D2C]'
                                  : 'text-[#9CA3AF] dark:text-[#71717A]'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#1A1A1A] dark:text-[#F4F4F5] truncate">
                                {loc.name}
                              </p>
                              <p className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA] truncate">
                                {loc.zona}
                              </p>
                            </div>
                          </div>
                          {isSelected && (
                            <Check
                              className="w-4 h-4 text-[#EA1D2C] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* LGPD Privacy Footer */}
        <div className="px-5 py-3 border-t border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] flex items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#A1A1AA] shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span data-testid="location-privacy-note">
            Sua localização é usada só no seu aparelho pra calcular distâncias.
          </span>
        </div>
      </div>
    </div>
  );
}
