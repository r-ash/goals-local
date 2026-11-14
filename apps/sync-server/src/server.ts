import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Repo } from '@automerge/automerge-repo';
import { NodeWSServerAdapter } from '@automerge/automerge-repo-network-websocket';
import { NodeFSStorageAdapter } from '@automerge/automerge-repo-storage-nodefs';
import { WebSocketServer } from 'ws';

export interface SyncServerOptions {
  port: number;
  dataDir: string;
}

export interface RunningSyncServer {
  port: number;
  repo: Repo;
  close(): Promise<void>;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': '*',
};

/** An automerge-repo relay: stores Project documents on disk and syncs them over WebSocket. */
export async function startSyncServer(opts: SyncServerOptions): Promise<RunningSyncServer> {
  const wss = new WebSocketServer({ noServer: true });
  const repo = new Repo({
    network: [new NodeWSServerAdapter(wss as never)],
    storage: new NodeFSStorageAdapter(opts.dataDir),
    // This is a relay: share every document with every connected peer.
    sharePolicy: async () => true,
  });

  const server: Server = createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS).end();
      return;
    }
    if (req.url === '/health') {
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', peerId: repo.peerId }));
      return;
    }
    res.writeHead(404, CORS).end();
  });
  server.on('upgrade', (req, socket, head) => {
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  // The repo attaches its adapters to the WebSocketServer only after its storage id resolves.
  // Wait for that before accepting sockets, or a fast client's join message is dropped.
  await repo.storageId();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await new Promise<void>((resolve) => server.listen(opts.port, resolve));
  const port = (server.address() as AddressInfo).port;

  return {
    port,
    repo,
    async close() {
      await repo.flush();
      for (const client of wss.clients) client.terminate();
      wss.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
