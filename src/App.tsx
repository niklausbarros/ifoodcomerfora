import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  BarChart3,
  ChevronRight,
  AlertCircle,
  X,
  PanelRightOpen,
} from 'lucide-react';
import { AppHeader } from './components/AppHeader.tsx';
import { Act1Discovery } from './components/Act1Discovery.tsx';
import { Act2InHall } from './components/Act2InHall.tsx';
import { Act3PostVisit } from './components/Act3PostVisit.tsx';
import { LiveDataPanel } from './components/LiveDataPanel.tsx';
import { BiExecutiveDashboard } from './components/BiExecutiveDashboard.tsx';
import {
  GuestWelcomeModal,
  type SelectGuestAttemptResult,
} from './components/GuestWelcomeModal.tsx';
import type { ReservationDraftResult } from './components/ReservationModal.tsx';
import { getRestaurantById } from './data/mockData.ts';
import {
  requestCrmCampaign,
  requestSommelierPairing,
  requestVibeSearch,
} from './services/aiClient.ts';
import { getSpGeoLocationByKey } from './data/spGeo.ts';
import type {
  ActiveUserLocation,
  BirthdayCrmOptIn,
  CircadianMode,
  CloudSyncStatus,
  DietaryRestriction,
  JourneyAct,
  MenuItem,
  OrderItem,
  PersistedJourneyState,
  Restaurant,
  SavedBenefit,
  TableGuest,
  TablePaymentMethod,
  TablePaymentRecord,
  TablePaymentScope,
  TableReview,
  VisitHistoryRecord,
} from './types/journey.ts';
import {
  addTableGuest,
  buildInitialTableGuests,
  calculateBirthdayBenefitSummary,
  calculateOrderMetrics,
  calculateTableSplit,
  canEditOrderItem,
  computeGuestSessionLockState,
  computeTablePaymentStatus,
  deduplicateCompanionsAgainstHost,
  generateReservationCode,
  getCircadianModeFromHour,
  getGuestDisplayLabel,
  isGuestClaimedByOtherSession,
  isValidBirthdayDayMonth,
  MAX_GUESTS_PER_TABLE,
  removeLastIdleGuest,
  resolveGuestCouponBasis,
} from './utils/metrics.ts';
import {
  extractCompanionsFromQuery,
  mergeExtractedCompanions,
} from './utils/companionExtractor.ts';
import {
  clearAllPersistedData,
  clearSessionGuestLock,
  getOrCreateClientSessionId,
  loadJourneyState,
  loadSessionGuestLock,
  resetCurrentJourneyOnly,
  rotateClientSessionId,
  saveJourneyState,
  saveSessionGuestLock,
  type LockedSessionIdentity,
} from './utils/storage.ts';
import {
  decodeTableInvite,
  hydrateInvitePayload,
} from './utils/tableInvite.ts';
import {
  broadcastTableUpdate,
  createTabSenderId,
  readLatestTableSnapshot,
  subscribeTableUpdates,
} from './utils/tableSync.ts';
import {
  buildCloudTablePayload,
  computeTableSyncSignature,
  fetchLiveTable,
  fetchVisitHistory,
  getCloudOrderItemKey,
  getVisitTimestampMs,
  mergeVisitHistory,
  sanitizeRtdbKey,
  syncAddTablePayment,
  syncAddVisitHistory,
  syncCreateOrUpdateTable,
  syncRemoveGuest,
  syncRemoveItem,
  syncUpsertBirthdayOptIn,
  syncUpsertGuest,
  syncUpsertItem,
  syncUpsertTableReview,
} from './services/tableSync.ts';

function clearMesaQueryParam(): void {
  if (typeof window === 'undefined' || !window.history) return;
  const params = new URLSearchParams(window.location.search);
  if (params.has('mesa') || params.has('code')) {
    params.delete('mesa');
    params.delete('code');
    const qs = params.toString();
    window.history.replaceState(
      {},
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    );
  }
}

function readIsBiViewFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('view')?.trim().toLowerCase() === 'bi';
}

function clearBiViewQueryParam(): void {
  if (typeof window === 'undefined' || !window.history) return;
  const params = new URLSearchParams(window.location.search);
  if (params.has('view')) {
    params.delete('view');
    const qs = params.toString();
    window.history.replaceState(
      {},
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname
    );
  }
}

export default function App() {
  // Circadian theme initialized from device local hour (06:00-17:59 Day, 18:00-05:59 Night)
  const [circadianMode, setCircadianMode] = useState<CircadianMode>(() =>
    getCircadianModeFromHour(new Date().getHours())
  );

  // Journey state hydrated from localStorage + per-tab sessionStorage identity lock
  const [journey, setJourney] = useState<PersistedJourneyState>(() => {
    const initial = loadJourneyState();
    if (typeof window !== 'undefined' && initial.reservation) {
      const params = new URLSearchParams(window.location.search);
      if (!params.has('code') && !params.has('mesa')) {
        const savedLock = loadSessionGuestLock(initial.reservation.code);
        if (
          savedLock &&
          initial.reservation.tableGuests.some((g) => g.id === savedLock.guestId)
        ) {
          return {
            ...initial,
            activeGuestId: savedLock.guestId,
          };
        }
      }
    }
    return initial;
  });

  // Unique per-tab/device presence session ID stored ONLY in sessionStorage (`ifood_client_session_id`)
  const [clientSessionId, setClientSessionId] = useState<string>(() =>
    getOrCreateClientSessionId()
  );
  const clientSessionIdRef = useRef<string>(clientSessionId);
  clientSessionIdRef.current = clientSessionId;

  // Strict per-tab identity lock persisted in sessionStorage (`ifood_session_guest_${code}`)
  const [sessionLock, setSessionLock] = useState<LockedSessionIdentity | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') || params.has('mesa')) {
      return null;
    }
    const initial = loadJourneyState();
    if (!initial.reservation) return null;
    const existing = loadSessionGuestLock(initial.reservation.code);
    if (
      existing &&
      initial.reservation.tableGuests.some((g) => g.id === existing.guestId)
    ) {
      return existing;
    }
    const hostGuest = initial.reservation.tableGuests.find((g) => g.isHost);
    const defaultHostLock: LockedSessionIdentity = {
      guestId: hostGuest?.id ?? 'host',
      isHost: true,
    };
    saveSessionGuestLock(initial.reservation.code, defaultHostLock);
    return defaultHostLock;
  });

  // Transient UI states
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLoadingSommelier, setIsLoadingSommelier] = useState(false);
  const [sommelierSheetOpen, setSommelierSheetOpen] = useState(false);
  const [sommelierTriggerDishName, setSommelierTriggerDishName] = useState<
    string | null
  >(null);
  const [isGeneratingCampaign, setIsGeneratingCampaign] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isBiViewOpen, setIsBiViewOpen] = useState<boolean>(() =>
    readIsBiViewFromUrl()
  );
  // Desktop right panel visibility: starts open on normal desktop visits, starts minimized on invite links (?code= or ?mesa=)
  const [isDataPanelOpen, setIsDataPanelOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') || params.has('mesa')) {
      return false;
    }
    return true;
  });
  const [welcomeModalOpen, setWelcomeModalOpen] = useState(false);
  const [joinedGuestNotice, setJoinedGuestNotice] = useState<string | null>(
    null
  );
  const [inviteErrorToast, setInviteErrorToast] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('local');
  // In-memory ONLY active user location (LGPD: GPS coordinates NEVER touch localStorage or Firebase)
  const [activeLocation, setActiveLocation] = useState<ActiveUserLocation | null>(
    () => {
      const paulista = getSpGeoLocationByKey('paulista');
      if (!paulista) return null;
      return {
        mode: 'manual',
        lat: paulista.lat,
        lng: paulista.lng,
        label: paulista.name,
        locationKey: paulista.key,
        fromLabel: paulista.fromLabel,
        inLabel: paulista.inLabel,
        zona: paulista.zona,
      };
    }
  );

  const lastSommelierKeyRef = useRef<string>('');
  const processedDeepLinkRef = useRef(false);
  const tabSenderIdRef = useRef<string>(createTabSenderId());
  const shouldBroadcastSyncRef = useRef(false);
  const journeyRef = useRef<PersistedJourneyState>(journey);
  journeyRef.current = journey;
  const sessionLockRef = useRef<LockedSessionIdentity | null>(sessionLock);
  sessionLockRef.current = sessionLock;
  const pendingCloudWritesRef = useRef(0);
  const lastLocalMutationSeqRef = useRef(0);
  const clearedHistoryBeforeMsRef = useRef(0);
  const nameSyncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  useEffect(() => {
    const timers = nameSyncTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const runCloudWrite = useCallback(async (task: () => Promise<boolean>) => {
    pendingCloudWritesRef.current += 1;
    lastLocalMutationSeqRef.current += 1;
    try {
      const ok = await task();
      setCloudSyncStatus(ok ? 'cloud' : 'local');
    } catch {
      setCloudSyncStatus('local');
    } finally {
      pendingCloudWritesRef.current = Math.max(
        0,
        pendingCloudWritesRef.current - 1
      );
    }
  }, []);

  // Inspect ?code=...&mesa=... deep link on first mount (cloud-first, &mesa= fallback)
  useEffect(() => {
    if (processedDeepLinkRef.current || typeof window === 'undefined') return;

    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code')?.trim() ?? '';
    const mesaParam = params.get('mesa');
    if (!codeParam && !mesaParam) {
      processedDeepLinkRef.current = true;
      return;
    }

    let cancelled = false;

    const hydrateFromDeepLink = async () => {
      const decoded = mesaParam ? decodeTableInvite(mesaParam) : null;
      const hydratedFallback = decoded ? hydrateInvitePayload(decoded) : null;
      const targetCode = codeParam || hydratedFallback?.reservation.code || '';

      // 1. Try loading the freshest live table directly from Firebase RTDB
      if (targetCode) {
        const cloudRes = await fetchLiveTable(targetCode);
        if (cancelled) return;

        if (cloudRes.ok && cloudRes.table) {
          processedDeepLinkRef.current = true;
          setCloudSyncStatus('cloud');
          lastSommelierKeyRef.current = '';
          shouldBroadcastSyncRef.current = false;

          const tableCode = cloudRes.table.reservation.code;
          const mySessionId = clientSessionIdRef.current;
          const existingLock = loadSessionGuestLock(tableCode);
          const matchedGuestIdx = existingLock
            ? cloudRes.table.guests.findIndex((g) => g.id === existingLock.guestId)
            : -1;
          const matchedGuest =
            matchedGuestIdx >= 0 ? cloudRes.table.guests[matchedGuestIdx] : null;
          const validExistingGuestLock =
            existingLock &&
            !existingLock.isHost &&
            matchedGuest &&
            !isGuestClaimedByOtherSession(matchedGuest, mySessionId)
              ? existingLock
              : null;

          // If this tab already holds a valid guest lock on reload and cloud missed claim stamp, restore claim stamp
          let hydratedReservation = cloudRes.table.reservation;
          if (
            validExistingGuestLock &&
            matchedGuest &&
            matchedGuest.claimedBySessionId !== mySessionId
          ) {
            const stampedGuest: TableGuest = {
              ...matchedGuest,
              claimedBySessionId: mySessionId,
              claimedAt: matchedGuest.claimedAt || new Date().toISOString(),
            };
            hydratedReservation = {
              ...hydratedReservation,
              tableGuests: hydratedReservation.tableGuests.map((g) =>
                g.id === stampedGuest.id ? stampedGuest : g
              ),
            };
            void runCloudWrite(() =>
              syncUpsertGuest(tableCode, stampedGuest, matchedGuestIdx)
            );
          }

          setSessionLock(validExistingGuestLock);
          setJourney((prev) => ({
            ...prev,
            reservation: hydratedReservation,
            orderItems: cloudRes.table!.tableItems,
            tableReviews: cloudRes.table!.tableReviews,
            tablePayments: cloudRes.table!.tablePayments,
            birthdayOptIns: cloudRes.table!.birthdayOptIns,
            activeAct: 2,
            activeGuestId:
              validExistingGuestLock?.guestId ??
              cloudRes.table!.guests.find((g) => !g.isHost)?.id ??
              cloudRes.table!.guests[0]?.id ??
              'host',
            payFullTable: false,
            sommelierRecommendation: null,
            lastCampaign: null,
          }));
          setSommelierSheetOpen(false);
          setWelcomeModalOpen(!validExistingGuestLock);
          clearMesaQueryParam();
          return;
        }

        setCloudSyncStatus(cloudRes.ok ? 'cloud' : 'local');
      }

      if (cancelled) return;
      processedDeepLinkRef.current = true;

      // 2. Fallback to ?mesa= encoded payload (merged with local browser snapshot if available)
      if (!hydratedFallback) {
        setInviteErrorToast(
          'Ops, esse convite expirou ou está incompleto. Escolha um restaurante abaixo.'
        );
        setJourney((prev) => ({
          ...prev,
          activeAct: 1,
        }));
        clearMesaQueryParam();
        return;
      }

      const liveSnapshot = readLatestTableSnapshot(hydratedFallback.reservation.code);
      const mergedGuests =
        liveSnapshot && liveSnapshot.tableGuests.length > 0
          ? liveSnapshot.tableGuests
          : hydratedFallback.reservation.tableGuests;
      const mergedItems =
        liveSnapshot && liveSnapshot.orderItems.length >= hydratedFallback.orderItems.length
          ? liveSnapshot.orderItems
          : hydratedFallback.orderItems;

      const finalReservation = {
        ...hydratedFallback.reservation,
        guests: mergedGuests.length,
        tableGuests: mergedGuests,
      };

      const mergedPayments = liveSnapshot?.tablePayments ?? [];
      const existingLock = loadSessionGuestLock(finalReservation.code);
      const validExistingGuestLock =
        existingLock &&
        !existingLock.isHost &&
        mergedGuests.some((g) => g.id === existingLock.guestId)
          ? existingLock
          : null;

      lastSommelierKeyRef.current = '';
      shouldBroadcastSyncRef.current = false;
      setSessionLock(validExistingGuestLock);
      setJourney((prev) => ({
        ...prev,
        reservation: finalReservation,
        orderItems: mergedItems,
        tableReviews: [],
        tablePayments: mergedPayments,
        birthdayOptIns: [],
        activeAct: 2,
        activeGuestId:
          validExistingGuestLock?.guestId ??
          mergedGuests.find((g) => !g.isHost)?.id ??
          mergedGuests[0]?.id ??
          'host',
        payFullTable: false,
        sommelierRecommendation: null,
        lastCampaign: null,
      }));
      setSommelierSheetOpen(false);
      setWelcomeModalOpen(!validExistingGuestLock);
      clearMesaQueryParam();

      // Seed Firebase RTDB in background if table wasn't stored there yet
      void runCloudWrite(() =>
        syncCreateOrUpdateTable(
          finalReservation.code,
          buildCloudTablePayload(finalReservation, mergedItems, [], mergedPayments)
        )
      );
    };

    void hydrateFromDeepLink();
    return () => {
      cancelled = true;
    };
  }, [runCloudWrite]);

  // Live Cross-Tab Synchronization: subscribe to BroadcastChannel('ifood_comer_fora_mesa') + storage events
  const activeReservationCode = journey.reservation?.code ?? '';
  useEffect(() => {
    if (!activeReservationCode) return;
    return subscribeTableUpdates(
      activeReservationCode,
      tabSenderIdRef.current,
      (snapshot) => {
        shouldBroadcastSyncRef.current = false;
        setJourney((prev) => {
          if (!prev.reservation || prev.reservation.code !== snapshot.reservationCode) {
            return prev;
          }
          const nextGuests =
            snapshot.tableGuests.length > 0
              ? snapshot.tableGuests
              : prev.reservation.tableGuests;
          const lockedId = sessionLockRef.current?.guestId ?? prev.activeGuestId;
          const lockedStillExists = nextGuests.some((g) => g.id === lockedId);
          return {
            ...prev,
            reservation: {
              ...prev.reservation,
              guests: nextGuests.length,
              tableGuests: nextGuests,
            },
            orderItems: snapshot.orderItems,
            tablePayments: snapshot.tablePayments ?? prev.tablePayments,
            activeGuestId: lockedStillExists ? lockedId : prev.activeGuestId,
          };
        });
      }
    );
  }, [activeReservationCode]);

  // Broadcast local table mutations (items, guests, or payments) immediately to any other open tab on the same reservationCode
  useEffect(() => {
    if (!shouldBroadcastSyncRef.current || !journey.reservation) return;
    shouldBroadcastSyncRef.current = false;
    broadcastTableUpdate(
      journey.reservation.code,
      journey.orderItems,
      journey.reservation.tableGuests,
      tabSenderIdRef.current,
      journey.tablePayments
    );
  }, [
    journey.reservation,
    journey.orderItems,
    journey.tablePayments,
  ]);

  const mergeIncomingCloudVisits = useCallback(
    (cloudVisits: VisitHistoryRecord[]) => {
      const cutoff = clearedHistoryBeforeMsRef.current;
      const filteredCloud =
        cutoff > 0
          ? cloudVisits.filter((v) => getVisitTimestampMs(v) >= cutoff)
          : cloudVisits;
      if (filteredCloud.length === 0) return;

      setJourney((prev) => {
        const merged = mergeVisitHistory(filteredCloud, prev.visitHistory, 20);
        const prevSig = prev.visitHistory.map((v) => v.id).join('|');
        const nextSig = merged.map((v) => v.id).join('|');
        if (prevSig === nextSig) return prev;
        return {
          ...prev,
          visitHistory: merged,
        };
      });
    },
    []
  );

  // Hydrate shared cloud visit history once on mount (graceful localStorage fallback if offline)
  useEffect(() => {
    let cancelled = false;
    const loadInitialHistory = async () => {
      const res = await fetchVisitHistory();
      if (cancelled || !res.ok) return;
      mergeIncomingCloudVisits(res.visits);
    };
    void loadInitialHistory();
    return () => {
      cancelled = true;
    };
  }, [mergeIncomingCloudVisits]);

  // Continuous 2-second cloud polling while any reservation is active (Acts 1, 2 & 3 — including after coupon generation!)
  const shouldPollCloud = Boolean(activeReservationCode);

  useEffect(() => {
    if (!shouldPollCloud || !activeReservationCode) return;

    let cancelled = false;
    let inFlight = false;
    let seededMissingTable = false;

    const pollOnce = async () => {
      if (cancelled || inFlight || pendingCloudWritesRef.current > 0) return;
      inFlight = true;
      const seqAtStart = lastLocalMutationSeqRef.current;

      try {
        const [res, historyRes] = await Promise.all([
          fetchLiveTable(activeReservationCode),
          fetchVisitHistory(),
        ]);
        if (cancelled) return;

        if (historyRes.ok) {
          mergeIncomingCloudVisits(historyRes.visits);
        }

        setCloudSyncStatus(res.ok ? 'cloud' : 'local');
        if (!res.ok) return;

        // If user clicked something locally while GET was in-flight, ignore stale response
        if (
          seqAtStart !== lastLocalMutationSeqRef.current ||
          pendingCloudWritesRef.current > 0
        ) {
          return;
        }

        const current = journeyRef.current;
        if (!current.reservation || current.reservation.code !== activeReservationCode) {
          return;
        }

        if (!res.table) {
          // Table not yet created on RTDB (e.g. restored from localStorage): seed once
          if (!seededMissingTable) {
            seededMissingTable = true;
            void runCloudWrite(() =>
              syncCreateOrUpdateTable(
                activeReservationCode,
                buildCloudTablePayload(
                  current.reservation!,
                  current.orderItems,
                  current.tableReviews,
                  current.tablePayments,
                  current.birthdayOptIns
                )
              )
            );
          }
          return;
        }

        const localSig = computeTableSyncSignature(
          current.reservation.tableGuests,
          current.orderItems,
          current.tableReviews,
          current.tablePayments,
          current.birthdayOptIns
        );
        const remoteSig = computeTableSyncSignature(
          res.table.guests,
          res.table.tableItems,
          res.table.tableReviews,
          res.table.tablePayments,
          res.table.birthdayOptIns
        );

        if (localSig !== remoteSig) {
          if (res.table.tablePayments.some((p) => p.scope === 'full')) {
            setSommelierSheetOpen(false);
          }
          shouldBroadcastSyncRef.current = false;
          setJourney((prev) => {
            if (!prev.reservation || prev.reservation.code !== activeReservationCode) {
              return prev;
            }
            const nextGuests =
              res.table!.guests.length > 0
                ? res.table!.guests
                : prev.reservation.tableGuests;
            const lockedId = sessionLockRef.current?.guestId ?? prev.activeGuestId;
            const lockedStillExists = nextGuests.some((g) => g.id === lockedId);
            const hostGuest = nextGuests.find((g) => g.isHost);
            return {
              ...prev,
              reservation: {
                ...prev.reservation,
                guests: nextGuests.length,
                tableGuests: nextGuests,
                restrictions: hostGuest
                  ? [...hostGuest.restrictions]
                  : prev.reservation.restrictions,
                ...(res.table!.reservation.isBirthdayReservation
                  ? {
                      isBirthdayReservation: true,
                      birthdayMaxCap: res.table!.reservation.birthdayMaxCap,
                      ...(res.table!.reservation.birthdayHostName
                        ? { birthdayHostName: res.table!.reservation.birthdayHostName }
                        : {}),
                    }
                  : {}),
              },
              orderItems: res.table!.tableItems,
              tableReviews: res.table!.tableReviews,
              tablePayments: res.table!.tablePayments,
              birthdayOptIns: res.table!.birthdayOptIns,
              activeGuestId: lockedStillExists ? lockedId : prev.activeGuestId,
            };
          });
        }
      } finally {
        inFlight = false;
      }
    };

    void pollOnce();
    const intervalId = setInterval(() => {
      void pollOnce();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [shouldPollCloud, activeReservationCode, runCloudWrite, mergeIncomingCloudVisits]);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (circadianMode === 'night') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [circadianMode]);

  // Persist journey state to localStorage on every update
  useEffect(() => {
    saveJourneyState(journey);
  }, [journey]);

  // Reset viewport scroll cleanly when switching between Acts or revealing confirmation/coupon screens
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [
    journey.activeAct,
    Boolean(journey.reservation),
    Boolean(journey.lastCampaign),
  ]);

  // Resolve active table guest (defaults to host 'Você')
  const tableGuests: TableGuest[] = useMemo(() => {
    if (!journey.reservation) return [];
    if (journey.reservation.tableGuests?.length > 0) {
      return journey.reservation.tableGuests;
    }
    return buildInitialTableGuests(
      journey.reservation.guests,
      journey.reservation.restrictions
    );
  }, [journey.reservation]);

  // Resolve locked session participant (always strictly bound to sessionLock when present)
  const effectiveLockedGuestId = sessionLock?.guestId ?? journey.activeGuestId;
  const isHostSession = sessionLock ? sessionLock.isHost : true;

  const activeGuestIndex = useMemo(() => {
    const idx = tableGuests.findIndex((g) => g.id === effectiveLockedGuestId);
    return idx >= 0 ? idx : 0;
  }, [tableGuests, effectiveLockedGuestId]);

  const activeGuest: TableGuest = useMemo(() => {
    return (
      tableGuests[activeGuestIndex] ?? {
        id: 'host',
        name: 'Você',
        isHost: true,
        restrictions: journey.reservation?.restrictions ?? [],
      }
    );
  }, [tableGuests, activeGuestIndex, journey.reservation]);

  const activeGuestDisplayLabel = useMemo(
    () => getGuestDisplayLabel(activeGuest, activeGuestIndex),
    [activeGuest, activeGuestIndex]
  );

  // Trigger Dica da Casa aware of active participant, their dishes, and their individual restrictions
  const activeGuestMainDishIds = useMemo(
    () =>
      journey.orderItems
        .filter(
          (item) =>
            (item.category === 'Destaque' || item.category === 'Prato') &&
            (item.orderedByGuestId === activeGuest.id || item.sharedWithTable)
        )
        .map((item) => item.menuItemId)
        .sort((a, b) => a - b),
    [journey.orderItems, activeGuest.id]
  );

  const tableMainDishIds = useMemo(
    () =>
      journey.orderItems
        .filter(
          (item) => item.category === 'Destaque' || item.category === 'Prato'
        )
        .map((item) => item.menuItemId)
        .sort((a, b) => a - b),
    [journey.orderItems]
  );

  const effectiveSommelierDishIds =
    activeGuestMainDishIds.length > 0
      ? activeGuestMainDishIds
      : tableMainDishIds;

  const tableDishNames = useMemo(
    () =>
      Array.from(
        new Set(
          journey.orderItems
            .filter(
              (item) =>
                item.category === 'Destaque' || item.category === 'Prato'
            )
            .map((item) => item.name)
        )
      ),
    [journey.orderItems]
  );

  const sommelierTriggerKey =
    journey.reservation && effectiveSommelierDishIds.length > 0
      ? `${journey.reservation.restaurantId}:${activeGuest.id}:${activeGuestDisplayLabel}:${effectiveSommelierDishIds.join(',')}:${activeGuest.restrictions.join(',')}:${tableGuests.length}`
      : '';

  useEffect(() => {
    if (!sommelierTriggerKey || !journey.reservation) {
      lastSommelierKeyRef.current = '';
      return;
    }

    if (lastSommelierKeyRef.current === sommelierTriggerKey) {
      return;
    }

    lastSommelierKeyRef.current = sommelierTriggerKey;
    let cancelled = false;

    const runSommelier = async () => {
      setIsLoadingSommelier(true);
      try {
        const { recommendation, source } = await requestSommelierPairing(
          journey.reservation!.restaurantId,
          effectiveSommelierDishIds,
          activeGuest.restrictions,
          {
            activeGuestName: activeGuestDisplayLabel,
            isHost: activeGuest.isHost,
            guestCount: Math.max(1, tableGuests.length),
            tableDishNames,
          }
        );
        if (!cancelled) {
          setJourney((prev) => ({
            ...prev,
            sommelierRecommendation: recommendation,
            aiSource: source,
          }));
        }
      } finally {
        if (!cancelled) {
          setIsLoadingSommelier(false);
        }
      }
    };

    runSommelier();
    return () => {
      cancelled = true;
    };
  }, [
    sommelierTriggerKey,
    journey.reservation,
    activeGuest.id,
    activeGuestDisplayLabel,
    activeGuest.isHost,
    activeGuest.restrictions,
    tableGuests.length,
    effectiveSommelierDishIds,
    tableDishNames,
  ]);

  const handleToggleRestriction = useCallback(
    (restriction: DietaryRestriction) => {
      setJourney((prev) => {
        const exists = prev.restrictions.includes(restriction);
        return {
          ...prev,
          restrictions: exists
            ? prev.restrictions.filter((r) => r !== restriction)
            : [...prev.restrictions, restriction],
        };
      });
    },
    []
  );

  const handleRunVibeSearch = useCallback(
    async (queryOverride?: string) => {
      const effectiveQuery = (queryOverride ?? journey.searchQuery).trim();
      if (!effectiveQuery) {
        setSearchError(
          'Conta o que você procura ou escolhe uma ideia pronta abaixo.'
        );
        return;
      }

      setSearchError(null);
      setInviteErrorToast(null);
      setIsSearching(true);
      // Clear companions from any previous search immediately so old names never leak
      setJourney((prev) => ({
        ...prev,
        extractedCompanions: [],
      }));
      try {
        const {
          results,
          detectedLocation,
          extractedGuests,
          extractedCompanions,
          detectedMealIntent,
          source,
        } = await requestVibeSearch(
          effectiveQuery,
          journey.restrictions,
          activeLocation
        );
        setJourney((prev) => ({
          ...prev,
          searchQuery: effectiveQuery,
          vibeResults: results,
          detectedLocation,
          extractedGuests,
          extractedCompanions,
          detectedMealIntent,
          aiSource: source,
        }));
      } finally {
        setIsSearching(false);
      }
    },
    [journey.searchQuery, journey.restrictions, activeLocation]
  );

  const handleConfirmReservation = useCallback(
    (restaurant: Restaurant, draft: ReservationDraftResult) => {
      const rawCompanions = mergeExtractedCompanions(
        journey.extractedCompanions,
        extractCompanionsFromQuery(journey.searchQuery)
      );
      const nowIso = new Date().toISOString();
      const mySessionId = clientSessionIdRef.current;
      const cleanBirthdayHostName = draft.isBirthdayReservation
        ? draft.birthdayHostName?.trim() || ''
        : '';
      const effectiveCompanions = deduplicateCompanionsAgainstHost(
        rawCompanions,
        cleanBirthdayHostName
      );
      const generatedGuests = buildInitialTableGuests(
        draft.guests,
        journey.restrictions,
        effectiveCompanions,
        {
          hostName: cleanBirthdayHostName,
          isBirthdayPerson: draft.isBirthdayReservation,
        }
      ).map((g) =>
        g.isHost
          ? {
              ...g,
              claimedBySessionId: mySessionId,
              claimedAt: nowIso,
            }
          : g
      );
      const newReservation = {
        code: generateReservationCode(),
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        neighborhood: restaurant.neighborhood,
        cuisine: restaurant.cuisine,
        dateIso: draft.dateIso,
        dateLabel: draft.dateLabel,
        timeSlot: draft.timeSlot,
        mealPeriod: draft.mealPeriod,
        guests: draft.guests,
        seatingArea: draft.seatingArea,
        specialNote: draft.specialNote,
        bookingBenefit: draft.bookingBenefit,
        restrictions: [...journey.restrictions],
        tableGuests: generatedGuests,
        ...(draft.isBirthdayReservation
          ? {
              isBirthdayReservation: true,
              birthdayMaxCap:
                draft.birthdayMaxCap ?? restaurant.birthdayMaxCap ?? 120,
              ...(cleanBirthdayHostName
                ? { birthdayHostName: cleanBirthdayHostName }
                : {}),
            }
          : {}),
        createdAt: nowIso,
      };
      const hostGuest = generatedGuests.find((g) => g.isHost) ?? generatedGuests[0];
      const hostLock: LockedSessionIdentity = {
        guestId: hostGuest?.id ?? 'host',
        isHost: true,
      };
      saveSessionGuestLock(newReservation.code, hostLock);
      setSessionLock(hostLock);

      lastSommelierKeyRef.current = '';
      shouldBroadcastSyncRef.current = true;
      setSommelierSheetOpen(false);
      setJoinedGuestNotice(null);
      setJourney((prev) => ({
        ...prev,
        extractedCompanions: effectiveCompanions,
        reservation: newReservation,
        activeGuestId: hostLock.guestId,
        payFullTable: false,
        orderItems: [],
        tableReviews: [],
        tablePayments: [],
        birthdayOptIns: [],
        sommelierRecommendation: null,
        lastCampaign: null,
      }));
      void runCloudWrite(() =>
        syncCreateOrUpdateTable(
          newReservation.code,
          buildCloudTablePayload(newReservation, [], [], [], [])
        )
      );
    },
    [
      journey.restrictions,
      journey.extractedCompanions,
      journey.searchQuery,
      runCloudWrite,
    ]
  );

  const handleAddTableGuest = useCallback(() => {
    if (sessionLockRef.current && !sessionLockRef.current.isHost) return;
    const currentRes = journeyRef.current.reservation;
    if (!currentRes) return;
    const updatedGuests = addTableGuest(currentRes.tableGuests);
    if (updatedGuests.length === currentRes.tableGuests.length) {
      return;
    }
    const addedGuest = updatedGuests[updatedGuests.length - 1];

    shouldBroadcastSyncRef.current = true;
    setJourney((prev) => {
      if (!prev.reservation) return prev;
      return {
        ...prev,
        reservation: {
          ...prev.reservation,
          guests: updatedGuests.length,
          tableGuests: updatedGuests,
        },
      };
    });

    if (addedGuest) {
      void runCloudWrite(() =>
        syncUpsertGuest(currentRes.code, addedGuest, updatedGuests.length - 1)
      );
    }
  }, [runCloudWrite]);

  const handleRemoveTableGuest = useCallback((): boolean => {
    if (sessionLockRef.current && !sessionLockRef.current.isHost) return false;
    const current = journeyRef.current;
    if (!current.reservation) return false;
    const { guests: updatedGuests, removed } = removeLastIdleGuest(
      current.reservation.tableGuests,
      current.orderItems
    );
    if (!removed) return false;

    const code = current.reservation.code;
    shouldBroadcastSyncRef.current = true;
    setJourney((prev) => {
      if (!prev.reservation) return prev;
      const stillActive = updatedGuests.some((g) => g.id === prev.activeGuestId);
      return {
        ...prev,
        activeGuestId: stillActive ? prev.activeGuestId : 'host',
        reservation: {
          ...prev.reservation,
          guests: updatedGuests.length,
          tableGuests: updatedGuests,
        },
      };
    });

    void runCloudWrite(() => syncRemoveGuest(code, removed.id));
    return true;
  }, [runCloudWrite]);

  const handleUpdateGuestName = useCallback(
    (guestId: string, name: string, immediate = false) => {
      if (sessionLockRef.current && !sessionLockRef.current.isHost) return;
      shouldBroadcastSyncRef.current = true;
      lastLocalMutationSeqRef.current += 1;
      setJourney((prev) => {
        if (!prev.reservation) return prev;
        const guestIdx = prev.reservation.tableGuests.findIndex(
          (g) => g.id === guestId
        );
        const updatedGuests = prev.reservation.tableGuests.map((g) =>
          g.id === guestId ? { ...g, name } : g
        );
        const resolvedOwnerLabel =
          guestIdx >= 0
            ? getGuestDisplayLabel(updatedGuests[guestIdx], guestIdx)
            : name.trim();
        const updatedOrders = prev.orderItems.map((o) =>
          o.orderedByGuestId === guestId
            ? { ...o, orderedByName: resolvedOwnerLabel || o.orderedByName }
            : o
        );
        return {
          ...prev,
          reservation: {
            ...prev.reservation,
            tableGuests: updatedGuests,
          },
          orderItems: updatedOrders,
        };
      });

      const flushToCloud = () => {
        nameSyncTimersRef.current.delete(guestId);
        const current = journeyRef.current;
        if (!current.reservation) return;
        const idx = current.reservation.tableGuests.findIndex(
          (g) => g.id === guestId
        );
        if (idx < 0) return;
        const targetGuest: TableGuest = {
          ...current.reservation.tableGuests[idx],
          name,
        };
        const resolvedLabel = getGuestDisplayLabel(targetGuest, idx);
        const ownedItems = current.orderItems
          .filter((o) => o.orderedByGuestId === guestId)
          .map((o) => ({ ...o, orderedByName: resolvedLabel }));
        const code = current.reservation.code;
        void runCloudWrite(async () => {
          const okGuest = await syncUpsertGuest(code, targetGuest, idx);
          if (ownedItems.length > 0) {
            await Promise.all(
              ownedItems.map((it) => syncUpsertItem(code, it))
            );
          }
          return okGuest;
        });
      };

      const existingTimer = nameSyncTimersRef.current.get(guestId);
      if (existingTimer) clearTimeout(existingTimer);

      if (immediate) {
        flushToCloud();
        return;
      }

      const timer = setTimeout(flushToCloud, 280);
      nameSyncTimersRef.current.set(guestId, timer);
    },
    [runCloudWrite]
  );

  const handleToggleGuestRestriction = useCallback(
    (guestId: string, restriction: DietaryRestriction) => {
      const lock = sessionLockRef.current;
      // Guests may ONLY edit their own dietary restrictions
      if (lock && !lock.isHost && guestId !== lock.guestId) {
        return;
      }
      const currentRes = journeyRef.current.reservation;
      if (!currentRes) return;
      const guestIdx = currentRes.tableGuests.findIndex((g) => g.id === guestId);
      if (guestIdx < 0) return;

      const target = currentRes.tableGuests[guestIdx];
      const exists = target.restrictions.includes(restriction);
      const updatedTarget: TableGuest = {
        ...target,
        restrictions: exists
          ? target.restrictions.filter((r) => r !== restriction)
          : [...target.restrictions, restriction],
      };

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => {
        if (!prev.reservation) return prev;
        const updatedGuests = prev.reservation.tableGuests.map((g) =>
          g.id === guestId ? updatedTarget : g
        );
        const host = updatedGuests.find((g) => g.isHost);
        return {
          ...prev,
          reservation: {
            ...prev.reservation,
            tableGuests: updatedGuests,
            restrictions: host
              ? [...host.restrictions]
              : prev.reservation.restrictions,
          },
        };
      });

      void runCloudWrite(() =>
        syncUpsertGuest(currentRes.code, updatedTarget, guestIdx)
      );
    },
    [runCloudWrite]
  );

  // Real in-app simulation of opening the generated ?code=...&mesa=... link as an invited friend (no window.open!)
  const handleOpenAsGuestPreview = useCallback(() => {
    const current = journeyRef.current;
    if (!current.reservation) return;

    // Assign a fresh per-tab session ID for local preview so any previously claimed names appear locked accurately
    const freshSessionId = rotateClientSessionId();
    clientSessionIdRef.current = freshSessionId;
    setClientSessionId(freshSessionId);

    clearSessionGuestLock(current.reservation.code);
    setSessionLock(null);
    lastSommelierKeyRef.current = '';
    setSommelierSheetOpen(false);
    setJourney((prev) => ({
      ...prev,
      activeAct: 2,
      sommelierRecommendation: null,
    }));
    setWelcomeModalOpen(true);
  }, []);

  const handleSelectExistingGuestFromWelcome = useCallback(
    async (guestId: string): Promise<SelectGuestAttemptResult> => {
      const currentRes = journeyRef.current.reservation;
      if (!currentRes) return { ok: false };

      const mySessionId = clientSessionIdRef.current;
      const localGuests = currentRes.tableGuests ?? [];
      const localPicked = localGuests.find((g) => g.id === guestId);
      // Never allow an invited guest to claim the Host profile
      if (!localPicked || localPicked.isHost) return { ok: false };

      // Fast local check before hitting the network
      if (isGuestClaimedByOtherSession(localPicked, mySessionId)) {
        return { ok: false, blockedName: localPicked.name };
      }

      // Fresh cloud race-condition check right before confirming entry
      let latestGuests = localGuests;
      const liveRes = await fetchLiveTable(currentRes.code);
      setCloudSyncStatus(liveRes.ok ? 'cloud' : 'local');
      if (liveRes.ok && liveRes.table && liveRes.table.guests.length > 0) {
        latestGuests = liveRes.table.guests;
      }

      const pickedIdx = latestGuests.findIndex((g) => g.id === guestId);
      const picked = pickedIdx >= 0 ? latestGuests[pickedIdx] : undefined;
      if (!picked || picked.isHost) return { ok: false };

      if (isGuestClaimedByOtherSession(picked, mySessionId)) {
        // Sync fresher remote presence locks immediately into local state so UI reflects the lock
        setJourney((prev) => {
          if (!prev.reservation || prev.reservation.code !== currentRes.code) {
            return prev;
          }
          return {
            ...prev,
            reservation: {
              ...prev.reservation,
              guests: latestGuests.length,
              tableGuests: latestGuests,
            },
          };
        });
        return { ok: false, blockedName: picked.name };
      }

      const claimedGuest: TableGuest = {
        ...picked,
        claimedBySessionId: mySessionId,
        claimedAt: new Date().toISOString(),
      };
      const updatedGuests = latestGuests.map((g) =>
        g.id === claimedGuest.id ? claimedGuest : g
      );

      const guestLock: LockedSessionIdentity = {
        guestId: claimedGuest.id,
        isHost: false,
      };
      saveSessionGuestLock(currentRes.code, guestLock);
      setSessionLock(guestLock);

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => {
        if (!prev.reservation || prev.reservation.code !== currentRes.code) {
          return prev;
        }
        return {
          ...prev,
          activeGuestId: claimedGuest.id,
          reservation: {
            ...prev.reservation,
            guests: updatedGuests.length,
            tableGuests: updatedGuests,
          },
        };
      });

      await runCloudWrite(() =>
        syncUpsertGuest(currentRes.code, claimedGuest, pickedIdx)
      );

      setWelcomeModalOpen(false);
      setJoinedGuestNotice(getGuestDisplayLabel(claimedGuest, pickedIdx));
      clearMesaQueryParam();
      return { ok: true };
    },
    [runCloudWrite]
  );

  const handleClaimBlankGuestFromWelcome = useCallback(
    async (guestId: string, name: string, restrictions: DietaryRestriction[]) => {
      const cleanName = name.trim();
      const current = journeyRef.current;
      const currentRes = current.reservation;
      if (!cleanName || !currentRes) return;

      const mySessionId = clientSessionIdRef.current;
      let latestGuests = currentRes.tableGuests;
      const liveRes = await fetchLiveTable(currentRes.code);
      setCloudSyncStatus(liveRes.ok ? 'cloud' : 'local');
      if (liveRes.ok && liveRes.table && liveRes.table.guests.length > 0) {
        latestGuests = liveRes.table.guests;
      }

      // Check if the targeted blank slot is still unclaimed; if taken in the same second, pick another free blank slot
      let targetIdx = latestGuests.findIndex(
        (g) =>
          g.id === guestId &&
          !g.isHost &&
          g.name.trim().length === 0 &&
          !isGuestClaimedByOtherSession(g, mySessionId)
      );
      if (targetIdx < 0) {
        targetIdx = latestGuests.findIndex(
          (g) =>
            !g.isHost &&
            g.name.trim().length === 0 &&
            !isGuestClaimedByOtherSession(g, mySessionId)
        );
      }

      const nowIso = new Date().toISOString();
      let finalGuest: TableGuest;
      let updatedGuests: TableGuest[];
      let finalIndex: number;

      if (targetIdx >= 0) {
        const existingSlot = latestGuests[targetIdx];
        finalGuest = {
          ...existingSlot,
          name: cleanName,
          restrictions:
            restrictions.length > 0
              ? [...restrictions]
              : [...existingSlot.restrictions],
          claimedBySessionId: mySessionId,
          claimedAt: nowIso,
        };
        updatedGuests = latestGuests.map((g) =>
          g.id === finalGuest.id ? finalGuest : g
        );
        finalIndex = targetIdx;
      } else {
        // Fallback: all blank slots were claimed concurrently, append as a new guest up to max capacity
        if (latestGuests.length >= MAX_GUESTS_PER_TABLE) return;
        finalGuest = {
          id: `guest-join-${Date.now().toString(36)}`,
          name: cleanName,
          isHost: false,
          restrictions: [...restrictions],
          claimedBySessionId: mySessionId,
          claimedAt: nowIso,
        };
        updatedGuests = [...latestGuests, finalGuest];
        finalIndex = updatedGuests.length - 1;
      }

      const guestLock: LockedSessionIdentity = {
        guestId: finalGuest.id,
        isHost: false,
      };
      saveSessionGuestLock(currentRes.code, guestLock);
      setSessionLock(guestLock);

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => {
        if (!prev.reservation) return prev;
        const updatedOrders = prev.orderItems.map((o) =>
          o.orderedByGuestId === finalGuest.id
            ? { ...o, orderedByName: cleanName }
            : o
        );
        return {
          ...prev,
          activeGuestId: finalGuest.id,
          reservation: {
            ...prev.reservation,
            guests: updatedGuests.length,
            tableGuests: updatedGuests,
          },
          orderItems: updatedOrders,
        };
      });

      const ownedItems = current.orderItems
        .filter((o) => o.orderedByGuestId === finalGuest.id)
        .map((o) => ({ ...o, orderedByName: cleanName }));

      await runCloudWrite(async () => {
        const okGuest = await syncUpsertGuest(
          currentRes.code,
          finalGuest,
          finalIndex
        );
        if (ownedItems.length > 0) {
          await Promise.all(
            ownedItems.map((it) => syncUpsertItem(currentRes.code, it))
          );
        }
        return okGuest;
      });

      setWelcomeModalOpen(false);
      setJoinedGuestNotice(cleanName);
      clearMesaQueryParam();
    },
    [runCloudWrite]
  );

  const handleJoinAsNewGuestFromWelcome = useCallback(
    async (name: string, restrictions: DietaryRestriction[]) => {
      const cleanName = name.trim();
      const currentRes = journeyRef.current.reservation;
      if (!cleanName || !currentRes) return;

      const mySessionId = clientSessionIdRef.current;
      let latestGuests = currentRes.tableGuests;
      const liveRes = await fetchLiveTable(currentRes.code);
      setCloudSyncStatus(liveRes.ok ? 'cloud' : 'local');
      if (liveRes.ok && liveRes.table && liveRes.table.guests.length > 0) {
        latestGuests = liveRes.table.guests;
      }
      if (latestGuests.length >= MAX_GUESTS_PER_TABLE) return;

      const newGuestId = `guest-join-${Date.now().toString(36)}`;
      const newGuest: TableGuest = {
        id: newGuestId,
        name: cleanName,
        isHost: false,
        restrictions,
        claimedBySessionId: mySessionId,
        claimedAt: new Date().toISOString(),
      };
      const updatedGuests = [...latestGuests, newGuest];
      const nextIndex = updatedGuests.length - 1;

      const guestLock: LockedSessionIdentity = {
        guestId: newGuestId,
        isHost: false,
      };
      saveSessionGuestLock(currentRes.code, guestLock);
      setSessionLock(guestLock);

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => {
        if (!prev.reservation) return prev;
        return {
          ...prev,
          activeGuestId: newGuestId,
          reservation: {
            ...prev.reservation,
            guests: updatedGuests.length,
            tableGuests: updatedGuests,
          },
        };
      });

      await runCloudWrite(() =>
        syncUpsertGuest(currentRes.code, newGuest, nextIndex)
      );

      setWelcomeModalOpen(false);
      setJoinedGuestNotice(cleanName);
      clearMesaQueryParam();
    },
    [runCloudWrite]
  );

  const computeAppTableLockState = useCallback(
    (
      current: PersistedJourneyState,
      lockedGuestId: string
    ): {
      isTableFullyClosed: boolean;
      isMyPartPaid: boolean;
      isMenuLockedForMe: boolean;
      hasPartialPayment: boolean;
    } => {
      if (current.tablePayments.length === 0) {
        return {
          isTableFullyClosed: false,
          isMyPartPaid: false,
          isMenuLockedForMe: false,
          hasPartialPayment: false,
        };
      }
      const guests = current.reservation?.tableGuests ?? [];
      const split = calculateTableSplit(current.orderItems, guests);
      const restRef = current.reservation
        ? getRestaurantById(current.reservation.restaurantId)
        : undefined;
      const birthdaySummary = calculateBirthdayBenefitSummary({
        isBirthdayReservation: current.reservation?.isBirthdayReservation,
        restaurantBirthdayEligible: Boolean(restRef?.birthdayFreeFor8),
        birthdayMaxCap:
          current.reservation?.birthdayMaxCap ?? restRef?.birthdayMaxCap,
        tableGuests: guests,
        split,
      });
      const paymentStatus = computeTablePaymentStatus(
        current.tablePayments,
        guests,
        split,
        birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : undefined
      );
      return computeGuestSessionLockState(paymentStatus, lockedGuestId);
    },
    []
  );

  const handleAddOrderItem = useCallback(
    (item: MenuItem, viaUpsellIA: boolean, sharedWithTable = false) => {
      const current = journeyRef.current;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const { isMenuLockedForMe, hasPartialPayment } =
        computeAppTableLockState(current, lockedId);
      // Block adding items ONLY if the table is fully closed OR this participant already paid their part
      if (isMenuLockedForMe) {
        return;
      }
      // Block adding shared items once at least 1 participant has already paid (individual items stay 100% open!)
      if (sharedWithTable && hasPartialPayment) {
        return;
      }
      const guests = current.reservation?.tableGuests ?? [];
      const currentGuestIdxRaw = guests.findIndex((g) => g.id === lockedId);
      const currentGuestIdx = currentGuestIdxRaw >= 0 ? currentGuestIdxRaw : 0;
      const currentGuest =
        guests[currentGuestIdx] ?? {
          id: 'host',
          name: 'Você',
          isHost: true,
          restrictions: [],
        };
      const currentGuestLabel = getGuestDisplayLabel(
        currentGuest,
        currentGuestIdx
      );

      // Auto-open Sommelier Bottom Sheet when adding a main dish unless active guest ALREADY has both drink & dessert
      if (
        !viaUpsellIA &&
        (item.category === 'Destaque' || item.category === 'Prato')
      ) {
        const hasDrink = current.orderItems.some(
          (o) =>
            o.category === 'Bebida' &&
            (o.orderedByGuestId === currentGuest.id || o.sharedWithTable)
        );
        const hasDessert = current.orderItems.some(
          (o) =>
            o.category === 'Sobremesa' &&
            (o.orderedByGuestId === currentGuest.id || o.sharedWithTable)
        );
        if (!(hasDrink && hasDessert)) {
          setSommelierTriggerDishName(item.name);
          setSommelierSheetOpen(true);
        }
      }

      const isShared = Boolean(
        sharedWithTable && !hasPartialPayment && guests.length >= 2
      );
      const existingIndex = current.orderItems.findIndex(
        (o) =>
          o.menuItemId === item.id &&
          o.viaUpsellIA === viaUpsellIA &&
          Boolean(o.sharedWithTable) === isShared &&
          o.orderedByGuestId === currentGuest.id
      );

      let resultingItem: OrderItem;
      const nextOrderItems = [...current.orderItems];
      if (existingIndex >= 0) {
        resultingItem = {
          ...nextOrderItems[existingIndex],
          quantity: nextOrderItems[existingIndex].quantity + 1,
        };
        nextOrderItems[existingIndex] = resultingItem;
      } else {
        resultingItem = {
          menuItemId: item.id,
          name: item.name,
          category: item.category,
          price: item.price,
          quantity: 1,
          viaUpsellIA,
          orderedByGuestId: currentGuest.id,
          orderedByName: currentGuestLabel,
          sharedWithTable: isShared,
        };
        nextOrderItems.push(resultingItem);
      }

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => ({
        ...prev,
        orderItems: nextOrderItems,
      }));

      if (current.reservation) {
        const code = current.reservation.code;
        void runCloudWrite(() => syncUpsertItem(code, resultingItem));
      }
    },
    [computeAppTableLockState, runCloudWrite]
  );

  const handleDecrementOrderItem = useCallback(
    (menuItemId: number) => {
      const current = journeyRef.current;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      if (computeAppTableLockState(current, lockedId).isMenuLockedForMe) {
        return;
      }
      // Strictly decrement ONLY items owned by the locked session participant
      const idx = current.orderItems.findIndex(
        (o) =>
          o.menuItemId === menuItemId &&
          !o.sharedWithTable &&
          canEditOrderItem(o, lockedId)
      );
      if (idx < 0) return;

      const targetItem = current.orderItems[idx];
      const targetKey = getCloudOrderItemKey(targetItem);
      const updated = [...current.orderItems];
      let removedCompletely = false;
      let decrementedItem: OrderItem | null = null;

      if (updated[idx].quantity <= 1) {
        updated.splice(idx, 1);
        removedCompletely = true;
      } else {
        decrementedItem = {
          ...updated[idx],
          quantity: updated[idx].quantity - 1,
        };
        updated[idx] = decrementedItem;
      }

      const stillHasMainDish = updated.some(
        (o) => o.category === 'Destaque' || o.category === 'Prato'
      );

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => ({
        ...prev,
        orderItems: updated,
        sommelierRecommendation: stillHasMainDish
          ? prev.sommelierRecommendation
          : null,
      }));

      if (current.reservation) {
        const code = current.reservation.code;
        if (removedCompletely) {
          void runCloudWrite(() => syncRemoveItem(code, targetKey));
        } else if (decrementedItem) {
          const itemToSync = decrementedItem;
          void runCloudWrite(() => syncUpsertItem(code, itemToSync));
        }
      }
    },
    [computeAppTableLockState, runCloudWrite]
  );

  const handleIncrementOrderItemByIndex = useCallback(
    (itemIndex: number) => {
      const current = journeyRef.current;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const { isMenuLockedForMe, hasPartialPayment } =
        computeAppTableLockState(current, lockedId);
      if (isMenuLockedForMe) {
        return;
      }
      if (itemIndex < 0 || itemIndex >= current.orderItems.length) return;
      const targetItem = current.orderItems[itemIndex];
      if (!canEditOrderItem(targetItem, lockedId)) return;
      if (targetItem.sharedWithTable && hasPartialPayment) return;

      const incrementedItem: OrderItem = {
        ...targetItem,
        quantity: targetItem.quantity + 1,
      };
      const updated = [...current.orderItems];
      updated[itemIndex] = incrementedItem;

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => ({
        ...prev,
        orderItems: updated,
      }));

      if (current.reservation) {
        const code = current.reservation.code;
        void runCloudWrite(() => syncUpsertItem(code, incrementedItem));
      }
    },
    [computeAppTableLockState, runCloudWrite]
  );

  const handleDecrementOrderItemByIndex = useCallback(
    (itemIndex: number) => {
      const current = journeyRef.current;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const { isMenuLockedForMe, hasPartialPayment } =
        computeAppTableLockState(current, lockedId);
      if (isMenuLockedForMe) {
        return;
      }
      if (itemIndex < 0 || itemIndex >= current.orderItems.length) return;
      const targetItem = current.orderItems[itemIndex];
      if (!canEditOrderItem(targetItem, lockedId)) return;
      if (targetItem.sharedWithTable && hasPartialPayment) return;

      const targetKey = getCloudOrderItemKey(targetItem);
      const updated = [...current.orderItems];
      let removedCompletely = false;
      let decrementedItem: OrderItem | null = null;

      if (targetItem.quantity <= 1) {
        updated.splice(itemIndex, 1);
        removedCompletely = true;
      } else {
        decrementedItem = {
          ...targetItem,
          quantity: targetItem.quantity - 1,
        };
        updated[itemIndex] = decrementedItem;
      }

      const stillHasMainDish = updated.some(
        (o) => o.category === 'Destaque' || o.category === 'Prato'
      );

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => ({
        ...prev,
        orderItems: updated,
        sommelierRecommendation: stillHasMainDish
          ? prev.sommelierRecommendation
          : null,
      }));

      if (current.reservation) {
        const code = current.reservation.code;
        if (removedCompletely) {
          void runCloudWrite(() => syncRemoveItem(code, targetKey));
        } else if (decrementedItem) {
          const itemToSync = decrementedItem;
          void runCloudWrite(() => syncUpsertItem(code, itemToSync));
        }
      }
    },
    [computeAppTableLockState, runCloudWrite]
  );

  const handleToggleShareOrderItem = useCallback(
    (itemIndex: number) => {
      const current = journeyRef.current;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const { isMenuLockedForMe, hasPartialPayment } =
        computeAppTableLockState(current, lockedId);
      if (isMenuLockedForMe || hasPartialPayment) {
        return;
      }
      if (itemIndex < 0 || itemIndex >= current.orderItems.length) return;

      const originalItem = current.orderItems[itemIndex];
      // Strictly disallow toggling share state on another participant's item
      if (!canEditOrderItem(originalItem, lockedId)) return;

      const oldKey = getCloudOrderItemKey(originalItem);
      const toggledItem: OrderItem = {
        ...originalItem,
        sharedWithTable: !originalItem.sharedWithTable,
      };
      const newKey = getCloudOrderItemKey(toggledItem);

      const updated = [...current.orderItems];
      // Check if an item with the exact newKey already exists so we merge cleanly
      const mergeIdx = updated.findIndex(
        (o, idx) => idx !== itemIndex && getCloudOrderItemKey(o) === newKey
      );
      let finalItemToUpsert = toggledItem;
      if (mergeIdx >= 0) {
        finalItemToUpsert = {
          ...updated[mergeIdx],
          quantity: updated[mergeIdx].quantity + toggledItem.quantity,
        };
        updated[mergeIdx] = finalItemToUpsert;
        updated.splice(itemIndex, 1);
      } else {
        updated[itemIndex] = toggledItem;
      }

      shouldBroadcastSyncRef.current = true;
      setJourney((prev) => ({
        ...prev,
        orderItems: updated,
      }));

      if (current.reservation) {
        const code = current.reservation.code;
        void runCloudWrite(async () => {
          const removedOk = await syncRemoveItem(code, oldKey);
          const upsertedOk = await syncUpsertItem(code, finalItemToUpsert);
          return removedOk && upsertedOk;
        });
      }
    },
    [computeAppTableLockState, runCloudWrite]
  );

  // Flush the active participant's current order items to Firebase before showing "Pedido realizado!"
  const handleConfirmAndSendOrder = useCallback(async () => {
    const current = journeyRef.current;
    if (!current.reservation) return;
    const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
    const ownItems = current.orderItems.filter(
      (item) => item.orderedByGuestId === lockedId
    );
    const code = current.reservation.code;
    if (ownItems.length === 0) return;
    await runCloudWrite(async () => {
      const results = await Promise.all(
        ownItems.map((item) => syncUpsertItem(code, item))
      );
      return results.every(Boolean);
    });
  }, [runCloudWrite]);

  // Save guest birthday DD/MM opt-in for CRM cascade and sync immediately to Firebase RTDB
  const handleSaveBirthdayOptIn = useCallback(
    async (birthDayMonth: string) => {
      const cleanDate = birthDayMonth.trim();
      const current = journeyRef.current;
      if (!current.reservation || !isValidBirthdayDayMonth(cleanDate)) return;

      const guests = current.reservation.tableGuests ?? [];
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const guestIdxRaw = guests.findIndex((g) => g.id === lockedId);
      const guestIdx = guestIdxRaw >= 0 ? guestIdxRaw : 0;
      const targetGuest = guests[guestIdx];
      if (!targetGuest || targetGuest.isHost) return;

      const optIn: BirthdayCrmOptIn = {
        guestId: targetGuest.id,
        guestName: getGuestDisplayLabel(targetGuest, guestIdx),
        birthDayMonth: cleanDate,
        createdAt: new Date().toISOString(),
      };

      setJourney((prev) => ({
        ...prev,
        birthdayOptIns: [
          ...prev.birthdayOptIns.filter((o) => o.guestId !== optIn.guestId),
          optIn,
        ],
      }));

      const code = current.reservation.code;
      await runCloudWrite(() => syncUpsertBirthdayOptIn(code, optIn));
    },
    [runCloudWrite]
  );

  const handleConfirmSimulatedPayment = useCallback(
    async (payload: {
      scope: TablePaymentScope;
      method: TablePaymentMethod;
      amount: number;
      cardLabel?: string;
      coveredGuestIds?: string[];
    }) => {
      const current = journeyRef.current;
      if (!current.reservation || isProcessingPayment) return;

      setIsProcessingPayment(true);
      try {
        // ~700ms simulated confirmation feedback
        await new Promise((resolve) => setTimeout(resolve, 700));

        const latest = journeyRef.current;
        if (!latest.reservation) return;

        const guests =
          latest.reservation.tableGuests?.length > 0
            ? latest.reservation.tableGuests
            : buildInitialTableGuests(
                latest.reservation.guests,
                latest.reservation.restrictions
              );
        const lockedId = sessionLockRef.current?.guestId ?? latest.activeGuestId;
        const payerIdxRaw = guests.findIndex((g) => g.id === lockedId);
        const payerIdx = payerIdxRaw >= 0 ? payerIdxRaw : 0;
        const payer = guests[payerIdx] ?? guests[0];
        const payerName = getGuestDisplayLabel(payer, payerIdx);

        const normalizedCoveredIds = Array.isArray(payload.coveredGuestIds)
          ? Array.from(
              new Set(
                payload.coveredGuestIds.filter(
                  (id): id is string =>
                    typeof id === 'string' && id.trim().length > 0
                )
              )
            )
          : undefined;

        const paymentRecord: TablePaymentRecord = {
          id: `pay-${sanitizeRtdbKey(payer.id)}-${payload.scope}`,
          payerGuestId: payer.id,
          payerName,
          scope: payload.scope,
          method: payload.method,
          amount: Number(Math.max(0, payload.amount).toFixed(2)),
          ...(payload.cardLabel ? { cardLabel: payload.cardLabel } : {}),
          ...(normalizedCoveredIds && normalizedCoveredIds.length > 0
            ? { coveredGuestIds: normalizedCoveredIds }
            : {}),
          paidAt: new Date().toISOString(),
        };

        const mergedPayments = [
          ...latest.tablePayments.filter((p) => p.id !== paymentRecord.id),
          paymentRecord,
        ].sort((a, b) => Date.parse(a.paidAt) - Date.parse(b.paidAt));

        shouldBroadcastSyncRef.current = true;
        setJourney((prev) => ({
          ...prev,
          tablePayments: mergedPayments,
        }));

        const reservationCode = latest.reservation.code;
        await runCloudWrite(() =>
          syncAddTablePayment(reservationCode, paymentRecord)
        );
      } finally {
        setIsProcessingPayment(false);
      }
    },
    [isProcessingPayment, runCloudWrite]
  );

  const handleGenerateBenefit = useCallback(async () => {
    const current = journeyRef.current;
    if (!current.reservation) return;

    setIsGeneratingCampaign(true);
    try {
      // Pull one final live snapshot right before closing so no just-added friend order/payment is missed
      let finalGuests =
        current.reservation.tableGuests?.length > 0
          ? current.reservation.tableGuests
          : buildInitialTableGuests(
              current.reservation.guests,
              current.reservation.restrictions
            );
      let finalOrderItems = current.orderItems;
      let latestRemoteReviews = current.tableReviews;
      let finalPayments = current.tablePayments;

      if (pendingCloudWritesRef.current === 0) {
        const latestCloud = await fetchLiveTable(current.reservation.code);
        setCloudSyncStatus(latestCloud.ok ? 'cloud' : 'local');
        if (latestCloud.ok && latestCloud.table) {
          if (latestCloud.table.guests.length > 0) {
            finalGuests = latestCloud.table.guests;
          }
          if (latestCloud.table.tableItems.length > 0) {
            finalOrderItems = latestCloud.table.tableItems;
          }
          if (latestCloud.table.tableReviews.length > 0) {
            latestRemoteReviews = latestCloud.table.tableReviews;
          }
          if (latestCloud.table.tablePayments.length > 0) {
            const byId = new Map<string, TablePaymentRecord>();
            for (const p of latestCloud.table.tablePayments) byId.set(p.id, p);
            for (const p of current.tablePayments) {
              if (!byId.has(p.id)) byId.set(p.id, p);
            }
            finalPayments = Array.from(byId.values()).sort(
              (a, b) => Date.parse(a.paidAt) - Date.parse(b.paidAt)
            );
          }
        }
      }

      const isCollaborative = finalGuests.length >= 2;
      const lockedId = sessionLockRef.current?.guestId ?? current.activeGuestId;
      const evaluatorIdxRaw = finalGuests.findIndex((g) => g.id === lockedId);
      const evaluatorIdx = evaluatorIdxRaw >= 0 ? evaluatorIdxRaw : 0;
      const evaluator = finalGuests[evaluatorIdx] ?? finalGuests[0];
      const evaluatorName = getGuestDisplayLabel(evaluator, evaluatorIdx);
      const split = calculateTableSplit(finalOrderItems, finalGuests);
      const restRef = getRestaurantById(current.reservation.restaurantId);
      const birthdaySummary = calculateBirthdayBenefitSummary({
        isBirthdayReservation: current.reservation.isBirthdayReservation,
        restaurantBirthdayEligible: Boolean(restRef?.birthdayFreeFor8),
        birthdayMaxCap:
          current.reservation.birthdayMaxCap ?? restRef?.birthdayMaxCap,
        tableGuests: finalGuests,
        split,
      });
      const effectiveTableTotal = birthdaySummary.isGoalReached
        ? birthdaySummary.netTableTotal
        : split.tableTotal;
      const evaluatorRow =
        split.byGuest.find((r) => r.guestId === evaluator.id) ??
        split.byGuest[0];
      const rawIndividualShare = evaluatorRow?.totalShare ?? 0;
      const effectiveIndividualShare =
        evaluator.isHost && birthdaySummary.isGoalReached
          ? birthdaySummary.hostNetShare
          : rawIndividualShare;
      const paymentStatus = computeTablePaymentStatus(
        finalPayments,
        finalGuests,
        split,
        birthdaySummary.isGoalReached ? birthdaySummary.netTableTotal : undefined
      );

      const couponBasis = resolveGuestCouponBasis({
        guestId: evaluator.id,
        rating: current.rating,
        individualShare:
          effectiveIndividualShare > 0
            ? effectiveIndividualShare
            : rawIndividualShare,
        tableTotal: effectiveTableTotal,
        payFullTableSelected: current.payFullTable,
        isCollaborative,
        paymentStatus,
      });

      const evaluatorItems = finalOrderItems.filter(
        (i) => i.orderedByGuestId === evaluator.id || i.sharedWithTable
      );
      const paidFullSelf =
        couponBasis.ownPayment?.scope === 'full' ||
        couponBasis.ownPayment?.scope === 'remaining' ||
        couponBasis.ownPayment?.scope === 'solo' ||
        (!isCollaborative && !couponBasis.coveredByFullPayer);
      const itemsForMessage = paidFullSelf
        ? finalOrderItems
        : evaluatorItems.length > 0
          ? evaluatorItems
          : finalOrderItems;

      const { campaign, source } = await requestCrmCampaign(
        current.reservation.restaurantId,
        itemsForMessage,
        evaluator.restrictions,
        current.rating,
        current.feedbackTags,
        {
          spentOverride: couponBasis.couponSpentBasis,
          evaluatorName,
          isHost: evaluator.isHost,
        }
      );

      const metrics = calculateOrderMetrics(finalOrderItems);
      const now = new Date();
      const nowIso = now.toISOString();
      const formattedDate = now.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

      const newReview: TableReview = {
        guestId: evaluator.id,
        guestName: evaluatorName,
        rating: current.rating,
        tags: [...current.feedbackTags],
        isDetractor: current.rating <= 3,
        paidAmount: couponBasis.recordedPaidAmount,
        couponCode: campaign.codigoCupom,
        discountPercent: campaign.discountPercent,
        maxDiscountCap: campaign.maxCap,
        estimatedIncrementalRevenue:
          campaign.economics.estimatedIncrementalReturn,
        message: campaign.mensagem,
        createdAt: nowIso,
      };

      const newBenefit: SavedBenefit = {
        id: `ben-${now.getTime()}`,
        restaurantId: current.reservation.restaurantId,
        restaurantName: current.reservation.restaurantName,
        codigoCupom: campaign.codigoCupom,
        beneficioResumo: campaign.beneficioResumo,
        discountPercent: campaign.discountPercent,
        maxCap: campaign.maxCap,
        validadeDias: campaign.validadeDias,
        tipo: campaign.tipo,
        janelaEnvio: campaign.janelaEnvio,
        mensagem: campaign.mensagem,
        economics: campaign.economics,
        createdAt: nowIso,
      };

      const visitTicketAmount =
        couponBasis.recordedPaidAmount > 0
          ? couponBasis.recordedPaidAmount
          : couponBasis.couponSpentBasis;

      const visitId = `vis-${sanitizeRtdbKey(current.reservation.code)}-${sanitizeRtdbKey(evaluator.id)}-${now.getTime()}`;
      const newVisit: VisitHistoryRecord = {
        id: visitId,
        restaurantId: current.reservation.restaurantId,
        restaurantName: current.reservation.restaurantName,
        neighborhood: current.reservation.neighborhood,
        reservationCode: current.reservation.code,
        guestName: evaluatorName,
        date: formattedDate,
        createdAt: nowIso,
        rating: current.rating,
        feedbackTags: [...current.feedbackTags],
        baseTicket: metrics.baseTicket,
        aiUpsellAmount: metrics.aiUpsellAmount,
        finalTicket: visitTicketAmount,
        aiUpsellPercent: metrics.aiUpsellPercent,
        itemsCount: metrics.totalItems,
        couponCode: campaign.codigoCupom,
        discountPercent: campaign.discountPercent,
        maxCap: campaign.maxCap,
      };

      const mergedReviews = [
        ...latestRemoteReviews.filter((r) => r.guestId !== newReview.guestId),
        newReview,
      ].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

      const reservationCode = current.reservation.code;
      await runCloudWrite(async () => {
        const [revOk, histOk] = await Promise.all([
          syncUpsertTableReview(reservationCode, newReview),
          syncAddVisitHistory(newVisit),
        ]);
        return revOk && histOk;
      });

      setJourney((prev) => ({
        ...prev,
        reservation: prev.reservation
          ? {
              ...prev.reservation,
              guests: finalGuests.length,
              tableGuests: finalGuests,
            }
          : prev.reservation,
        orderItems: finalOrderItems,
        tableReviews: mergedReviews,
        tablePayments: finalPayments,
        lastCampaign: campaign,
        aiSource: source,
        savedBenefits: [newBenefit, ...prev.savedBenefits],
        visitHistory: mergeVisitHistory([newVisit], prev.visitHistory, 20),
      }));
    } finally {
      setIsGeneratingCampaign(false);
    }
  }, [runCloudWrite]);

  const handleClearVisitHistory = useCallback(() => {
    clearedHistoryBeforeMsRef.current = Date.now();
    setJourney((prev) => ({
      ...prev,
      visitHistory: [],
    }));
  }, []);

  const handleResetJourney = useCallback(() => {
    clearSessionGuestLock(journeyRef.current.reservation?.code);
    setSessionLock(null);
    lastSommelierKeyRef.current = '';
    setSearchError(null);
    setInviteErrorToast(null);
    setSommelierSheetOpen(false);
    setWelcomeModalOpen(false);
    setJoinedGuestNotice(null);
    clearMesaQueryParam();
    setJourney((prev) => resetCurrentJourneyOnly(prev));
  }, []);

  const handleClearAll = useCallback(() => {
    clearSessionGuestLock();
    setSessionLock(null);
    lastSommelierKeyRef.current = '';
    clearedHistoryBeforeMsRef.current = Date.now();
    setSearchError(null);
    setInviteErrorToast(null);
    setSommelierSheetOpen(false);
    setWelcomeModalOpen(false);
    setJoinedGuestNotice(null);
    clearMesaQueryParam();
    setJourney(clearAllPersistedData());
  }, []);

  const canAccessAct2 = Boolean(journey.reservation);
  const canAccessAct3 =
    Boolean(journey.reservation) &&
    (journey.orderItems.length > 0 || journey.tablePayments.length > 0);

  const handleSelectAct = useCallback(
    (act: JourneyAct) => {
      if (act === 2 && !canAccessAct2) return;
      if (act === 3 && !canAccessAct3) return;
      setSommelierSheetOpen(false);
      const lockedId = sessionLockRef.current?.guestId;
      setJourney((prev) => ({
        ...prev,
        activeAct: act,
        activeGuestId: lockedId || prev.activeGuestId || 'host',
      }));
    },
    [canAccessAct2, canAccessAct3]
  );

  const activePanelBadgeCount = useMemo(() => {
    const itemsTotal = journey.orderItems.reduce(
      (sum, item) => sum + item.quantity,
      0
    );
    return itemsTotal + journey.savedBenefits.length;
  }, [journey.orderItems, journey.savedBenefits.length]);

  const handleOpenBiDashboard = useCallback(() => {
    setMobileDrawerOpen(false);
    setIsBiViewOpen(true);
    if (typeof window !== 'undefined' && window.history) {
      const params = new URLSearchParams(window.location.search);
      params.set('view', 'bi');
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}?${params.toString()}`
      );
    }
  }, []);

  const handleCloseBiDashboard = useCallback(() => {
    setIsBiViewOpen(false);
    clearBiViewQueryParam();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setIsBiViewOpen(readIsBiViewFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const localBiFallback = useMemo(() => {
    const tables = [];
    if (journey.reservation) {
      const restaurant = getRestaurantById(journey.reservation.restaurantId);
      if (restaurant) {
        tables.push({
          reservation: journey.reservation,
          restaurant,
          guests: journey.reservation.tableGuests ?? [],
          tableItems: journey.orderItems,
          tableReviews: journey.tableReviews,
          tablePayments: journey.tablePayments,
          birthdayOptIns: journey.birthdayOptIns,
          updatedAt: Date.now(),
        });
      }
    }
    return {
      tables,
      history: journey.visitHistory,
    };
  }, [
    journey.reservation,
    journey.orderItems,
    journey.tableReviews,
    journey.tablePayments,
    journey.birthdayOptIns,
    journey.visitHistory,
  ]);

  if (isBiViewOpen) {
    return (
      <BiExecutiveDashboard
        mode={circadianMode}
        onToggleMode={() =>
          setCircadianMode((prev) => (prev === 'day' ? 'night' : 'day'))
        }
        onBackToApp={handleCloseBiDashboard}
        localFallback={localBiFallback}
      />
    );
  }

  return (
    <div
      data-theme={circadianMode}
      className="min-h-screen bg-[#FAF9F6] dark:bg-[#0D0D0F] text-[#1A1A1A] dark:text-[#F4F4F5] transition-colors duration-500"
    >
      {/* Floating Desktop Reopen Button when right Data Panel is minimized */}
      {!isDataPanelOpen && (
        <button
          type="button"
          data-testid="reopen-data-panel-button"
          onClick={() => setIsDataPanelOpen(true)}
          aria-label="Abrir painel Dados e Benefícios"
          className="hidden lg:flex fixed top-5 right-5 z-40 items-center gap-2.5 h-11 px-4 rounded-2xl border border-[#E8E6E1] dark:border-[#27272A] bg-white/95 dark:bg-[#18181B]/95 backdrop-blur-md text-xs font-display font-bold text-[#1A1A1A] dark:text-[#F4F4F5] shadow-lg shadow-black/8 dark:shadow-black/50 hover:border-[#EA1D2C]/60 hover:shadow-xl transition-all duration-300 cursor-pointer"
        >
          <PanelRightOpen
            className="w-4 h-4 text-[#EA1D2C] shrink-0"
            aria-hidden="true"
          />
          <span>Dados &amp; Benefícios</span>
          {journey.reservation && cloudSyncStatus === 'cloud' && (
            <span
              data-testid="reopen-cloud-dot"
              title="Mesa sincronizada na nuvem"
              aria-label="Mesa sincronizada na nuvem"
              className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
            />
          )}
          {activePanelBadgeCount > 0 && (
            <span
              data-testid="reopen-panel-badge"
              className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-[#EA1D2C] text-white text-[11px] font-bold tabular-nums"
            >
              {activePanelBadgeCount}
            </span>
          )}
        </button>
      )}

      <div className="max-w-6xl mx-auto lg:px-8 lg:py-8">
        <div className="flex flex-col lg:flex-row items-start justify-center gap-8 transition-all duration-300">
          {/* Primary Column: Mobile App Experience */}
          <main
            data-testid="primary-mobile-shell"
            className={`w-full lg:max-w-md shrink-0 lg:rounded-3xl lg:border border-[#E8E6E1] dark:border-[#27272A] bg-[#FAF9F6] dark:bg-[#0D0D0F] lg:bg-white lg:dark:bg-[#18181B] lg:shadow-xl lg:shadow-black/5 dark:lg:shadow-black/40 overflow-clip min-h-screen lg:min-h-[760px] flex flex-col transition-all duration-500 ${
              !isDataPanelOpen ? 'lg:mx-auto' : ''
            }`}
          >
            <AppHeader
              mode={circadianMode}
              onToggleMode={() =>
                setCircadianMode((prev) => (prev === 'day' ? 'night' : 'day'))
              }
              activeAct={journey.activeAct}
              canAccessAct2={canAccessAct2}
              canAccessAct3={canAccessAct3}
              onSelectAct={handleSelectAct}
              onResetJourney={handleResetJourney}
              onClearAll={handleClearAll}
            />

            {/* Friendly Error Toast for Corrupted/Expired ?mesa= Deep Links */}
            {inviteErrorToast && (
              <div
                role="alert"
                data-testid="invite-error-toast"
                className="mx-4 mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/60 flex items-start justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
              >
                <span className="flex items-start gap-2 leading-relaxed">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span>{inviteErrorToast}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setInviteErrorToast(null)}
                  aria-label="Fechar aviso de convite inválido"
                  className="p-0.5 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Mobile-only top drawer trigger for Dados & Benefícios */}
            <div className="lg:hidden px-4 pt-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#E8E6E1] dark:border-[#27272A] bg-white dark:bg-[#18181B] flex items-center justify-between gap-2 text-xs font-semibold text-[#1A1A1A] dark:text-[#F4F4F5] hover:border-[#EA1D2C]/50 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <BarChart3
                    className="w-4 h-4 text-[#EA1D2C] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Dados &amp; Benefícios</span>
                  {journey.savedBenefits.length > 0 && (
                    <span className="text-[#EA1D2C] tabular-nums">
                      ({journey.savedBenefits.length})
                    </span>
                  )}
                </span>
                <ChevronRight
                  className="w-4 h-4 text-[#6B7280] shrink-0"
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="flex-1 flex flex-col">
              {journey.activeAct === 1 && (
                <Act1Discovery
                  mode={circadianMode}
                  activeLocation={activeLocation}
                  onChangeActiveLocation={setActiveLocation}
                  searchQuery={journey.searchQuery}
                  onSearchQueryChange={(q) =>
                    setJourney((prev) => ({ ...prev, searchQuery: q }))
                  }
                  restrictions={journey.restrictions}
                  onToggleRestriction={handleToggleRestriction}
                  vibeResults={journey.vibeResults}
                  detectedLocation={journey.detectedLocation}
                  extractedGuests={journey.extractedGuests}
                  extractedCompanions={journey.extractedCompanions}
                  detectedMealIntent={journey.detectedMealIntent}
                  isSearching={isSearching}
                  searchError={searchError}
                  onRunVibeSearch={handleRunVibeSearch}
                  reservation={journey.reservation}
                  orderItems={journey.orderItems}
                  onConfirmReservation={handleConfirmReservation}
                  onAddGuest={handleAddTableGuest}
                  onRemoveGuest={handleRemoveTableGuest}
                  onUpdateGuestName={handleUpdateGuestName}
                  onToggleGuestRestriction={handleToggleGuestRestriction}
                  onOpenAsGuest={handleOpenAsGuestPreview}
                  onEditReservation={() => {
                    clearSessionGuestLock(journeyRef.current.reservation?.code);
                    setSessionLock(null);
                    setSommelierSheetOpen(false);
                    setJoinedGuestNotice(null);
                    setJourney((prev) => ({
                      ...prev,
                      reservation: null,
                      activeGuestId: 'host',
                      payFullTable: false,
                      orderItems: [],
                      tableReviews: [],
                      tablePayments: [],
                      birthdayOptIns: [],
                      sommelierRecommendation: null,
                      lastCampaign: null,
                    }));
                  }}
                  onSimulateArrival={() => {
                    const lockedId = sessionLockRef.current?.guestId ?? 'host';
                    setJourney((prev) => ({
                      ...prev,
                      activeAct: 2,
                      activeGuestId: lockedId,
                    }));
                  }}
                />
              )}

              {journey.activeAct === 2 && journey.reservation && (
                <Act2InHall
                  reservation={journey.reservation}
                  activeGuestId={effectiveLockedGuestId}
                  isHostSession={isHostSession}
                  orderItems={journey.orderItems}
                  onAddItem={handleAddOrderItem}
                  onDecrementItem={handleDecrementOrderItem}
                  onIncrementOrderItemByIndex={handleIncrementOrderItemByIndex}
                  onDecrementOrderItemByIndex={handleDecrementOrderItemByIndex}
                  onToggleShareItem={handleToggleShareOrderItem}
                  onAddGuest={handleAddTableGuest}
                  onRemoveGuest={handleRemoveTableGuest}
                  onUpdateGuestName={handleUpdateGuestName}
                  onToggleGuestRestriction={handleToggleGuestRestriction}
                  onOpenAsGuest={handleOpenAsGuestPreview}
                  sommelierRecommendation={journey.sommelierRecommendation}
                  isLoadingSommelier={isLoadingSommelier}
                  sommelierSheetOpen={sommelierSheetOpen}
                  sommelierTriggerDishName={sommelierTriggerDishName}
                  onOpenSommelierSheet={() => setSommelierSheetOpen(true)}
                  onCloseSommelierSheet={() => setSommelierSheetOpen(false)}
                  joinedGuestNotice={joinedGuestNotice}
                  onDismissJoinedGuestNotice={() => setJoinedGuestNotice(null)}
                  cloudSyncStatus={cloudSyncStatus}
                  tablePayments={journey.tablePayments}
                  onConfirmAndSendOrder={handleConfirmAndSendOrder}
                  onProceedToCheckout={() => {
                    setSommelierSheetOpen(false);
                    const lockedId = sessionLockRef.current?.guestId;
                    setJourney((prev) => ({
                      ...prev,
                      activeAct: 3,
                      activeGuestId: lockedId || prev.activeGuestId || 'host',
                    }));
                  }}
                />
              )}

              {journey.activeAct === 3 && journey.reservation && (
                <Act3PostVisit
                  reservation={journey.reservation}
                  activeGuestId={effectiveLockedGuestId}
                  payFullTable={journey.payFullTable}
                  onTogglePayFullTable={(payFullTable) =>
                    setJourney((prev) => ({ ...prev, payFullTable }))
                  }
                  cloudSyncStatus={cloudSyncStatus}
                  orderItems={journey.orderItems}
                  tablePayments={journey.tablePayments}
                  isProcessingPayment={isProcessingPayment}
                  onConfirmSimulatedPayment={handleConfirmSimulatedPayment}
                  rating={journey.rating}
                  onChangeRating={(stars) =>
                    setJourney((prev) => ({ ...prev, rating: stars }))
                  }
                  feedbackTags={journey.feedbackTags}
                  onToggleFeedbackTag={(tag) =>
                    setJourney((prev) => ({
                      ...prev,
                      feedbackTags: prev.feedbackTags.includes(tag)
                        ? prev.feedbackTags.filter((t) => t !== tag)
                        : [...prev.feedbackTags, tag],
                    }))
                  }
                  phoneSimulated={journey.phoneSimulated}
                  optInAccepted={journey.optInAccepted}
                  onToggleOptIn={(optInAccepted) =>
                    setJourney((prev) => ({ ...prev, optInAccepted }))
                  }
                  isGeneratingCampaign={isGeneratingCampaign}
                  campaign={journey.lastCampaign}
                  birthdayOptIns={journey.birthdayOptIns}
                  onSaveBirthdayOptIn={handleSaveBirthdayOptIn}
                  onGenerateBenefit={handleGenerateBenefit}
                  onStartNewExperience={handleResetJourney}
                />
              )}
            </div>
          </main>

          {/* Desktop Side Column: Live Data & Metrics Panel (Collapsible) */}
          {isDataPanelOpen && (
            <div
              data-testid="desktop-data-panel-column"
              className="hidden lg:block flex-1 max-w-xl sticky top-8 transition-all duration-300"
            >
              <LiveDataPanel
                aiSource={journey.aiSource}
                cloudSyncStatus={cloudSyncStatus}
                activeAct={journey.activeAct}
                payFullTable={journey.payFullTable}
                reservation={journey.reservation}
                orderItems={journey.orderItems}
                tableReviews={journey.tableReviews}
                tablePayments={journey.tablePayments}
                birthdayOptIns={journey.birthdayOptIns}
                lastCampaign={journey.lastCampaign}
                savedBenefits={journey.savedBenefits}
                visitHistory={journey.visitHistory}
                onClearVisitHistory={handleClearVisitHistory}
                onMinimizeDesktop={() => setIsDataPanelOpen(false)}
                onOpenBiDashboard={handleOpenBiDashboard}
              />
            </div>
          )}
        </div>
      </div>

      {/* Guest Deep-Link Welcome Modal ("Você entrou na mesa!") */}
      {welcomeModalOpen && journey.reservation && (
        <GuestWelcomeModal
          reservation={journey.reservation}
          orderItems={journey.orderItems}
          mySessionId={clientSessionId}
          onSelectExistingGuest={handleSelectExistingGuestFromWelcome}
          onClaimBlankGuest={handleClaimBlankGuestFromWelcome}
          onJoinAsNewGuest={handleJoinAsNewGuestFromWelcome}
        />
      )}

      {/* Mobile Slide-Over Drawer for Live Data & Benefits */}
      {mobileDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Dados e Benefícios"
          className="fixed inset-0 z-50 lg:hidden flex justify-end bg-black/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm h-full bg-[#FAF9F6] dark:bg-[#0D0D0F] p-4 overflow-y-auto shadow-2xl">
            <LiveDataPanel
              aiSource={journey.aiSource}
              cloudSyncStatus={cloudSyncStatus}
              activeAct={journey.activeAct}
              payFullTable={journey.payFullTable}
              reservation={journey.reservation}
              orderItems={journey.orderItems}
              tableReviews={journey.tableReviews}
              tablePayments={journey.tablePayments}
              birthdayOptIns={journey.birthdayOptIns}
              lastCampaign={journey.lastCampaign}
              savedBenefits={journey.savedBenefits}
              visitHistory={journey.visitHistory}
              onClearVisitHistory={handleClearVisitHistory}
              onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
              onOpenBiDashboard={handleOpenBiDashboard}
            />
          </div>
        </div>
      )}
    </div>
  );
}
