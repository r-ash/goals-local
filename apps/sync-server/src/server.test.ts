import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Repo } from '@automerge/automerge-repo';
import { BrowserWebSocketClientAdapter } from '@automerge/automerge-repo-network-websocket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSyncServer, type RunningSyncServer } from './server';

let dir: string;
let server: RunningSyncServer;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'lf-sync-'));
  server = await startSyncServer({ port: 0, dataDir: dir });
});

afterEach(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('sync server', () => {
  it('serves a health endpoint', async () => {
    const res = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  it('relays a document between two clients', async () => {
    const url = `ws://127.0.0.1:${server.port}`;
    const a = new Repo({ network: [new BrowserWebSocketClientAdapter(url)] });
    const b = new Repo({ network: [new BrowserWebSocketClientAdapter(url)] });
    await Promise.all([a.networkSubsystem.whenReady(), b.networkSubsystem.whenReady()]);
    await vi.waitFor(() => expect(server.repo.peers.length).toBe(2), { timeout: 5000 });
    const handle = a.create<{ hello: string }>({ hello: 'world' });
    await a.flush();
    const found = await b.find<{ hello: string }>(handle.url);
    await found.whenReady();
    expect(found.doc().hello).toBe('world');
    await a.shutdown();
    await b.shutdown();
  });
});
