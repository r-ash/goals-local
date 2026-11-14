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
