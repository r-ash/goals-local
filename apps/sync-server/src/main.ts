import { resolve } from 'node:path';
import { startSyncServer } from './server';

const port = Number(process.env.PORT ?? 3030);
const dataDir = resolve(process.env.DATA_DIR ?? './data');

const server = await startSyncServer({ port, dataDir });
console.log(`sync-server listening on :${server.port}, storage in ${dataDir}`);

const shutdown = async () => {
  await server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// automerge-repo rejects a promise (withTimeout, 60 s) when a peer asks for a document nobody has.
// That must not take the whole relay down for every other Collaborator.
process.on('unhandledRejection', (reason) => {
  console.error('sync-server: unhandled rejection (ignored):', reason);
});
