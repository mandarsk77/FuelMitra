import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.FUELMITRA_DB || path.join(here, '..', 'fuelmitra.db');

export function openDb(file = DB_PATH) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS stations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      fuels TEXT NOT NULL,      -- JSON array of fuel ids sold here
      amenities TEXT NOT NULL   -- JSON array of amenity ids
    );
    CREATE INDEX IF NOT EXISTS idx_stations_geo ON stations(lat, lng);

    CREATE TABLE IF NOT EXISTS prices (
      id INTEGER PRIMARY KEY,
      station_id INTEGER NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      fuel TEXT NOT NULL,
      price REAL NOT NULL,
      source TEXT NOT NULL CHECK (source IN ('official', 'user')),
      reporter TEXT,
      reported_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_prices_station ON prices(station_id, fuel, reported_at);

    -- Non-price reports: CNG queue length, pump open/closed, quality complaints
    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY,
      station_id INTEGER NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('queue', 'status', 'quality')),
      value TEXT NOT NULL,
      note TEXT,
      reporter TEXT,
      reported_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_reports_station ON reports(station_id, kind, reported_at);

    CREATE TABLE IF NOT EXISTS users (
      name TEXT PRIMARY KEY,
      points INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Migrations for databases created before the OpenStreetMap import existed.
  const cols = new Set(db.prepare('PRAGMA table_info(stations)').all().map((c) => c.name));
  if (!cols.has('osm_id')) db.exec('ALTER TABLE stations ADD COLUMN osm_id TEXT'); // e.g. "node/123456"
  if (!cols.has('imported_at')) db.exec('ALTER TABLE stations ADD COLUMN imported_at TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_stations_osm ON stations(osm_id) WHERE osm_id IS NOT NULL');
  return db;
}
