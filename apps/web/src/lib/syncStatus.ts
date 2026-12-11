import { createContext, useContext, useSyncExternalStore } from 'react';
import type { DocHandle, Repo, StorageId } from '@automerge/automerge-repo';
import { setSyncPaused, syncPaused } from './repo';

export type SyncStatus = 'offline' | 'syncing' | 'synced';

/** How long after connecting or a local change we claim "Syncing" when the server has not said. */
const SETTLE_MS = 1500;

/**
 * Best-effort sync status for the header. Offline = no connection to the sync server (or the
 * browser says it is offline, or sync was switched off by hand: `setPaused`). Otherwise Syncing while a document's heads differ from what the
 * server last acknowledged, or shortly after connecting / changing something; else Synced.
 * Usable with `useSyncExternalStore` (`subscribe` + `getSnapshot`).
 */
export class SyncMonitor {
  private status: SyncStatus;
  private listeners = new Set<() => void>();
  private serverStorageId: StorageId | undefined;
  private peers = new Set<string>();
  private busyUntil = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private watched = new Set<string>();
  private paused = syncPaused();

  constructor(
    private repo: Repo,
    private now: () => number = () => Date.now(),
  ) {
    this.status = this.compute();
  }

  private onPeer = ({ peerId }: { peerId: string }) => {
    this.peers.add(peerId);
    void this.learnStorageId(peerId);
    this.touch();
  };
  private onPeerGone = ({ peerId }: { peerId: string }) => {
    this.peers.delete(peerId);
    this.update();
  };
  private onBrowser = () => this.update();

  /** Begin listening (idempotent-safe to pair with `dispose`; React StrictMode mounts twice). */
  start(): void {
    const net = this.repo.networkSubsystem;
    net.on('peer', this.onPeer);
    net.on('peer-disconnected', this.onPeerGone);
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onBrowser);
      window.addEventListener('offline', this.onBrowser);
    }
    for (const p of this.repo.peers) this.onPeer({ peerId: p });
    // Poll lightly: new documents appear in the repo without an event of their own.
    this.timer = setInterval(() => this.update(), 1000);
    this.update();
  }

  dispose(): void {
    const net = this.repo.networkSubsystem;
    net.off('peer', this.onPeer);
    net.off('peer-disconnected', this.onPeerGone);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onBrowser);
      window.removeEventListener('offline', this.onBrowser);
    }
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SyncStatus => this.status;

  /** Whether sync was switched off by hand (`setPaused`). Usable as a `getSnapshot`. */
  isPaused = (): boolean => this.paused;

  /** Switch sync with the server off (drops the connection) or back on (reconnects and syncs). */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    setSyncPaused(this.repo, paused);
    if (paused) this.peers.clear();
    this.status = this.compute();
    for (const l of this.listeners) l();
  }

  private async learnStorageId(peerId: string): Promise<void> {
    // The peer's storage id arrives with its metadata shortly after the connection opens.
    for (let i = 0; i < 20 && !this.serverStorageId; i++) {
      const id = this.repo.getStorageIdOfPeer(peerId as never);
      if (id) {
        this.serverStorageId = id;
        this.repo.subscribeToRemotes([id]);
        this.update();
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  private touch(): void {
    this.busyUntil = this.now() + SETTLE_MS;
    this.update();
  }

  private watch(handle: DocHandle<unknown>): void {
    if (this.watched.has(handle.documentId)) return;
    this.watched.add(handle.documentId);
    handle.on('change', () => this.touch());
    handle.on('remote-heads', () => this.update());
  }

  private compute(): SyncStatus {
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (this.paused || !online || this.peers.size === 0) return 'offline';
    let pending = false;
    for (const handle of Object.values(this.repo.handles)) {
      if (!handle.isReady()) continue;
      this.watch(handle);
      if (this.serverStorageId) {
        const info = handle.getSyncInfo(this.serverStorageId);
        const heads = JSON.stringify([...handle.heads()].sort());
        if (!info || JSON.stringify([...info.lastHeads].sort()) !== heads) pending = true;
      }
    }
    if (pending && this.now() < this.busyUntil + 10_000) return 'syncing';
    return this.now() < this.busyUntil ? 'syncing' : 'synced';
  }

  private update(): void {
    const next = this.compute();
    if (next === this.status) return;
    this.status = next;
    for (const l of this.listeners) l();
  }
}

/** The app's SyncMonitor, for components below the header (provided by App). */
export const SyncMonitorContext = createContext<SyncMonitor | null>(null);

const alwaysSynced = () => () => {};
/** Whether sync was switched off by hand (false when there is no monitor). */
export function useSyncPaused(): boolean {
  const monitor = useContext(SyncMonitorContext);
  return useSyncExternalStore(
    monitor?.subscribe ?? alwaysSynced,
    monitor?.isPaused ?? (() => false),
  );
}

/** This device's sync status ('synced' when there is no monitor, e.g. in isolated tests). */
export function useSyncStatus(): SyncStatus {
  const monitor = useContext(SyncMonitorContext);
  return useSyncExternalStore(
    monitor?.subscribe ?? alwaysSynced,
    monitor?.getSnapshot ?? (() => 'synced' as const),
  );
}
