// Server entry point. Configuration (all optional):
//   PORT           port to listen on (default 4000)
//   HOST           interface to bind (default 0.0.0.0, i.e. reachable from the network)
//   FUELMITRA_DB   SQLite file path (default server/fuelmitra.db; /data/fuelmitra.db in Docker)
//   INITIAL_DATA   what a brand-new database starts with: "demo" (default) or "osm-snapshot"
//   TRUST_PROXY    number of proxies in front (1 on Fly.io/Render) so rate limits see real IPs
//   CORS_ORIGINS   extra comma-separated origins allowed to call the API
//   LOG_REQUESTS   "1" to log one line per request (default on when NODE_ENV=production)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDb, DB_PATH } from './db.js';
import { seed } from './seed.js';
import { importStations, toStation } from './import-osm.js';

const env = process.env;
const prod = env.NODE_ENV === 'production';

function initialData() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = seed(DB_PATH); // demo pumps for all 12 cities
  if (env.INITIAL_DATA === 'osm-snapshot') {
    // Real OpenStreetMap pumps for Delhi NCR (bundled), replacing the demo pumps.
    const file = fileURLToPath(new URL('../data/osm-delhi-ncr.json', import.meta.url));
    const els = JSON.parse(fs.readFileSync(file, 'utf8')).elements;
    const seen = new Set();
    const stations = els.map((e) => toStation(e)).filter((s) => s && !seen.has(s.osm_id) && seen.add(s.osm_id));
    const stats = importStations(db, stations);
    console.log(`New database: imported ${stats.added} OpenStreetMap pumps (Delhi NCR)`);
  } else {
    console.log('New database: loaded demo pumps (fictional)');
  }
  return db;
}

const db = fs.existsSync(DB_PATH) ? openDb() : initialData();
const app = createApp(db, {
  trustProxy: Number(env.TRUST_PROXY) || 0,
  logRequests: env.LOG_REQUESTS ? env.LOG_REQUESTS === '1' : prod,
});

const port = Number(env.PORT) || 4000;
const server = app.listen(port, env.HOST || '0.0.0.0', () => {
  console.log(`FuelMitra API on http://localhost:${port} (db: ${DB_PATH})`);
});

// Hosts send SIGTERM before restarting or redeploying: finish in-flight requests,
// then close the database so the write-ahead log is checkpointed into the main file.
let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    try { db.close(); } catch { /* already closed */ }
    process.exit(0);
  });
  server.closeIdleConnections?.();
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
