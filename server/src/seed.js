import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, DB_PATH } from './db.js';
import { AREAS, BRANDS, CITIES } from './data.js';

// Deterministic PRNG so the demo data is the same on every machine.
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OIL_BRANDS = BRANDS.filter((b) => !['cgd', 'other'].includes(b.id));
const round2 = (n) => Math.round(n * 100) / 100;
const sqlTime = (d) => d.toISOString().slice(0, 19).replace('T', ' ');

export function seed(file = DB_PATH, { now = new Date() } = {}) {
  for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
  const db = openDb(file);
  const rand = mulberry32(2026);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  const insStation = db.prepare(`INSERT INTO stations (name, brand, address, city, state, lat, lng, fuels, amenities)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insPrice = db.prepare(`INSERT INTO prices (station_id, fuel, price, source, reporter, reported_at)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const insReport = db.prepare(`INSERT INTO reports (station_id, kind, value, reporter, reported_at)
    VALUES (?, ?, ?, ?, ?)`);
  const insUser = db.prepare(`INSERT INTO users (name, points) VALUES (?, ?)`);

  const reporters = ['Aarav_K', 'PriyaRides', 'RoadTripRaj', 'MeeraEV', 'CabWaleBhaiya', 'Ananya_S', 'TruckerSingh', 'BikerVikram'];
  reporters.forEach((r) => insUser.run(r, 40 + Math.floor(rand() * 900)));

  db.exec('BEGIN');
  for (const city of CITIES) {
    for (const area of AREAS[city.id]) {
      const brand = pick(OIL_BRANDS);
      const lat = city.lat + (rand() - 0.5) * 0.16;
      const lng = city.lng + (rand() - 0.5) * 0.16;
      const fuels = ['petrol', 'diesel'];
      if (rand() < 0.6) fuels.push('premium');
      if (rand() < 0.45) fuels.push('cng');
      if (rand() < 0.12) fuels.push('lpg');
      if (rand() < 0.3) fuels.push('ev');
      const amenities = ['air'];
      if (rand() < 0.95) amenities.push('upi');
      if (rand() < 0.85) amenities.push('card');
      if (rand() < 0.5) amenities.push('nitrogen');
      if (rand() < 0.6) amenities.push('washroom');
      if (rand() < 0.7) amenities.push('water');
      if (rand() < 0.3) amenities.push('store');
      if (rand() < 0.2) amenities.push('atm');
      if (rand() < 0.4) amenities.push('open24');

      const { lastInsertRowid: id } = insStation.run(
        `${brand.name} – ${area}`, brand.id, `${area}, ${city.name}`, city.id, city.state,
        round2(lat * 1e4) / 1e4, round2(lng * 1e4) / 1e4,
        JSON.stringify(fuels), JSON.stringify(amenities),
      );

      // 30 days of official daily prices. Retail prices in India move rarely and in small steps.
      for (const fuel of fuels) {
        const base = city.prices[fuel] + (fuel === 'ev' || fuel === 'cng' ? 0 : brand.delta);
        let p = base - 0.6;
        for (let day = 30; day >= 0; day -= 1) {
          if (rand() < 0.08) p += (rand() - 0.35) * 0.5;
          if (day === 0) p = base;
          const t = new Date(now.getTime() - day * 86400e3);
          t.setUTCHours(0, 30, 0, 0); // 6:00 AM IST revision time
          insPrice.run(id, fuel, round2(p), 'official', null, sqlTime(t));
        }
        // Occasional user confirmation in the last few hours
        if (rand() < 0.5) {
          const t = new Date(now.getTime() - rand() * 6 * 3600e3);
          insPrice.run(id, fuel, round2(base), 'user', pick(reporters), sqlTime(t));
        }
      }

      if (fuels.includes('cng') && rand() < 0.7) {
        const t = new Date(now.getTime() - rand() * 90 * 60e3);
        insReport.run(id, 'queue', pick(['none', 'short', 'long', 'very_long']), pick(reporters), sqlTime(t));
      }
      if (rand() < 0.08) {
        const t = new Date(now.getTime() - rand() * 3 * 3600e3);
        insReport.run(id, 'status', pick(['no_stock', 'closed']), pick(reporters), sqlTime(t));
      }
      if (rand() < 0.06) {
        const t = new Date(now.getTime() - rand() * 20 * 86400e3);
        insReport.run(id, 'quality', 'short_fill', pick(reporters), sqlTime(t));
      }
    }
  }
  db.exec('COMMIT');
  return db;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = seed();
  const n = db.prepare('SELECT COUNT(*) AS n FROM stations').get().n;
  console.log(`Seeded ${n} stations into ${DB_PATH}`);
}
