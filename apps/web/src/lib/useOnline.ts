import { useSyncExternalStore } from 'react';
import { useSyncPaused } from './syncStatus';

function subscribe(cb: () => void): () => void {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/**
 * Whether the app should use the network: the browser believes it has a connection, and sync has
 * not been switched off by hand (the header's offline switch makes the whole app behave offline).
 */
export function useOnline(): boolean {
  const browserOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const paused = useSyncPaused();
  return browserOnline && !paused;
}
