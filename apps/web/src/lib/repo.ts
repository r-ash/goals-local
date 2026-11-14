import { Repo } from '@automerge/automerge-repo';
import { BrowserWebSocketClientAdapter } from '@automerge/automerge-repo-network-websocket';
import { IndexedDBStorageAdapter } from '@automerge/automerge-repo-storage-indexeddb';

export const SYNC_URL: string =
  (import.meta.env.VITE_SYNC_URL as string | undefined) ?? 'ws://localhost:3030';

/** Seconds-scale reconnect so a returning connection syncs quickly. */
const RECONNECT_MS = 2000;

/**
 * The app's Repo. Documents always live in IndexedDB (works with no connection); the WebSocket
 * adapter syncs them with the sync server whenever it is reachable and reconnects by itself.
 */
export function createAppRepo(syncUrl: string | null = SYNC_URL): Repo {
  return new Repo({
    storage: new IndexedDBStorageAdapter('lf-local'),
    network: syncUrl ? [new BrowserWebSocketClientAdapter(syncUrl, RECONNECT_MS)] : [],
  });
}
