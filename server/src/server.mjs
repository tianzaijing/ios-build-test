import { createApp } from './app.mjs';
import { createPool, migrate } from './db.mjs';

const pool = createPool();
await migrate(pool);
const app = createApp(pool);
const port = Number(process.env.PORT || 8080);
const server = app.listen(port, '0.0.0.0', () => console.log(`人情账簿 API listening on :${port}`));
async function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
