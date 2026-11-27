import type { OrderItem, TableGuest, TablePaymentRecord } from '../types/journey.ts';

export const TABLE_SYNC_CHANNEL_NAME = 'ifood_comer_fora_mesa';

export interface TableSyncSnapshot {
  type: 'TABLE_SYNC';
  reservationCode: string;
  senderId: string;
  updatedAt: number;
  orderItems: OrderItem[];
  tableGuests: TableGuest[];
  tablePayments?: TablePaymentRecord[];
}

export function getTableSnapshotStorageKey(reservationCode: string): string {
  return `ifood_comer_fora_table_${reservationCode.trim().toUpperCase()}`;
}

export function createTabSenderId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function readLatestTableSnapshot(
  reservationCode: string
): TableSyncSnapshot | null {
  if (typeof window === 'undefined' || !reservationCode) return null;
  try {
    const raw = window.localStorage.getItem(
      getTableSnapshotStorageKey(reservationCode)
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TableSyncSnapshot>;
    if (
      parsed &&
      parsed.type === 'TABLE_SYNC' &&
      parsed.reservationCode === reservationCode &&
      Array.isArray(parsed.orderItems) &&
      Array.isArray(parsed.tableGuests) &&
      typeof parsed.updatedAt === 'number'
    ) {
      return parsed as TableSyncSnapshot;
    }
    return null;
  } catch {
    return null;
  }
}

export function broadcastTableUpdate(
  reservationCode: string,
  orderItems: OrderItem[],
  tableGuests: TableGuest[],
  senderId: string,
  tablePayments: TablePaymentRecord[] = []
): TableSyncSnapshot | null {
  if (typeof window === 'undefined' || !reservationCode) return null;

  const snapshot: TableSyncSnapshot = {
    type: 'TABLE_SYNC',
    reservationCode,
    senderId,
    updatedAt: Date.now(),
    orderItems,
    tableGuests,
    tablePayments,
  };

  // 1. Persist per-table snapshot in localStorage (also triggers `storage` event in other tabs!)
  try {
    window.localStorage.setItem(
      getTableSnapshotStorageKey(reservationCode),
      JSON.stringify(snapshot)
    );
  } catch {
    // Ignore storage quota errors in sandboxed iframes
  }

  // 2. Post immediately on BroadcastChannel for instant low-latency cross-tab sync
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(TABLE_SYNC_CHANNEL_NAME);
      channel.postMessage(snapshot);
      channel.close();
    } catch {
      // Gracefully ignore if BroadcastChannel is blocked in restricted context
    }
  }

  return snapshot;
}

export function subscribeTableUpdates(
  reservationCode: string,
  currentSenderId: string,
  onRemoteUpdate: (snapshot: TableSyncSnapshot) => void
): () => void {
  if (typeof window === 'undefined' || !reservationCode) {
    return () => {};
  }

  const storageKey = getTableSnapshotStorageKey(reservationCode);
  let lastAppliedTimestamp = 0;

  const handleIncoming = (candidate: unknown) => {
    if (!candidate || typeof candidate !== 'object') return;
    const msg = candidate as Partial<TableSyncSnapshot>;
    if (
      msg.type !== 'TABLE_SYNC' ||
      msg.reservationCode !== reservationCode ||
      msg.senderId === currentSenderId ||
      !Array.isArray(msg.orderItems) ||
      !Array.isArray(msg.tableGuests) ||
      typeof msg.updatedAt !== 'number'
    ) {
      return;
    }
    if (msg.updatedAt <= lastAppliedTimestamp) return;
    lastAppliedTimestamp = msg.updatedAt;
    onRemoteUpdate(msg as TableSyncSnapshot);
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(TABLE_SYNC_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        handleIncoming(event.data);
      };
    } catch {
      channel = null;
    }
  }

  const handleStorageEvent = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      handleIncoming(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed storage payload
    }
  };

  window.addEventListener('storage', handleStorageEvent);

  return () => {
    window.removeEventListener('storage', handleStorageEvent);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close error
      }
    }
  };
}
