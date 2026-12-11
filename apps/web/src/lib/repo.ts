import { Repo, type NetworkAdapterInterface } from '@automerge/automerge-repo';
import { BrowserWebSocketClientAdapter } from '@automerge/automerge-repo-network-websocket';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-storage-indexeddb';

export const SYNC_URL: string =
  (import.meta.env.VITE_SYNC_URL as string | undefined) ?? 'ws://localhost:3030';

/** Seconds-scale reconnect so a returning connection syncs quickly. */
const RECONNECT_MS = 2000;

/** Set while this tab has been switched to offline by hand (kept across reloads of the tab). */
const PAUSED_KEY = 'lf-local:sync-paused';

/** True when sync has been switched off by hand in this tab (see `setSyncPaused`). */
export function syncPaused(): boolean {
  try {
    return sessionStorage.getItem(PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

function syncAdapter(syncUrl: string): NetworkAdapterInterface {
  return new BrowserWebSocketClientAdapter(syncUrl, RECONNECT_MS);
}

/**
 * The app's Repo. Documents always live in IndexedDB (works with no connection); the WebSocket
 * adapter syncs them with the sync server whenever it is reachable and reconnects by itself.
 * Starts without a connection if sync was switched off by hand earlier in this tab.
 */
export function createAppRepo(syncUrl: string | null = SYNC_URL): Repo {
  return new Repo({
    storage: new IndexedDBStorageAdapter('lf-local'),
    network: syncUrl && !syncPaused() ? [syncAdapter(syncUrl)] : [],
  });
}

/**
 * Switches sync with the server off or on by hand (for testing and demos): off drops the
 * connection and stops reconnecting; on connects again, and the Repo syncs everything changed
 * meanwhile. Remembered for this tab, so a reload stays offline.
 */
export function setSyncPaused(
  repo: Repo,
  paused: boolean,
  syncUrl: string | null = SYNC_URL,
): void {
  try {
    if (paused) sessionStorage.setItem(PAUSED_KEY, '1');
    else sessionStorage.removeItem(PAUSED_KEY);
  } catch {
    /* storage unavailable: the switch still works until reload */
  }
  const net = repo.networkSubsystem;
  if (paused) {
    for (const adapter of [...net.adapters]) {
      try {
        net.removeNetworkAdapter(adapter);
      } catch {
        // A socket that has not opened yet cannot be closed cleanly; it is out of the Repo anyway.
      }
    }
  } else if (net.adapters.length === 0 && syncUrl) {
    net.addNetworkAdapter(syncAdapter(syncUrl));
  }
}
