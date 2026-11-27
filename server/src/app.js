import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AMENITIES, BRANDS, CITIES, FUELS } from './data.js';
import { haversineKm } from './geo.js';

const FUEL_IDS = new Set(FUELS.map((f) => f.id));
const REPORT_VALUES = {
  queue: ['none', 'short', 'long', 'very_long'],
  status: ['open', 'closed', 'no_stock'],
  quality: ['short_fill', 'adulteration', 'meter_issue', 'good'],
};
const POINTS = { price: 5, queue: 3, status: 3, quality: 2 };
// How long a non-price report stays "live", in minutes
const REPORT_TTL = { queue: 120, status: 360, quality: 60 * 24 * 30 };

export { haversineKm };
// Loose absolute bounds (₹ per unit) for pumps with no city price to compare against.
const PRICE_BOUNDS = { petrol: [60, 160], premium: [70, 180], diesel: [55, 150], cng: [40, 150], lpg: [35, 120], ev: [5, 40] };

const cleanName = (s) => String(s || '').trim().replace(/[^\p{L}\p{N}_ .-]/gu, '').slice(0, 32) || null;

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ trustProxy?: number, logRequests?: boolean, limits?: { reads: number, writes: number } }} [opts]
 */
export function createApp(db, opts = {}) {
  const {
    trustProxy = 0,
    logRequests = false,
    limits = { reads: 300, writes: 30 }, // per IP: reads per minute, reports per 10 minutes
  } = opts;
  const app = express();
  app.disable('x-powered-by');
  // Behind a host's load balancer, trust its X-Forwarded-For so rate limits see real client IPs.
  app.set('trust proxy', trustProxy);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"], // Leaflet positions map tiles with inline styles
        'img-src': ["'self'", 'data:', 'https://*.tile.openstreetmap.org'],
        'connect-src': ["'self'"],
        'worker-src': ["'self'"],
        'manifest-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        // Not forced: it would break plain-http use on a LAN; hosts serve https anyway.
        'upgrade-insecure-requests': null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(compression());

  if (logRequests) {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        if (req.path === '/api/health') return;
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
      });
      next();
    });
  }

  app.use(express.json({ limit: '10kb' }));

  // The Android/iOS apps load the UI from the phone (these origins) and call this API
  // cross-origin. Extra origins (e.g. a separately hosted website) via CORS_ORIGINS.
  const allowed = new Set([
    'https://localhost', 'http://localhost', 'capacitor://localhost',
    ...(process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean),
  ]);
  app.use('/api', (req, res, next) => {
    const origin = req.get('origin');
    if (origin && allowed.has(origin)) {
      res.set({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '600' });
    }
    if (req.method === 'OPTIONS') return res.sendStatus(origin && allowed.has(origin) ? 204 : 403);
    next();
  });

  const q = {
    latestPrices: db.prepare(`
      SELECT p.fuel, p.price, p.source, p.reporter, p.reported_at
      FROM prices p
      WHERE p.station_id = ? AND p.id = (
        SELECT id FROM prices WHERE station_id = p.station_id AND fuel = p.fuel
        ORDER BY reported_at DESC, id DESC LIMIT 1)`),
    lastUserConfirm: db.prepare(`SELECT fuel, MAX(reported_at) AS at FROM prices
      WHERE station_id = ? AND source = 'user' GROUP BY fuel`),
    liveReports: db.prepare(`SELECT kind, value, note, reporter, reported_at FROM reports
      WHERE station_id = ? AND kind = ? AND reported_at >= datetime('now', ?)
      ORDER BY reported_at DESC`),
    station: db.prepare('SELECT * FROM stations WHERE id = ?'),
    bbox: db.prepare('SELECT * FROM stations WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?'),
    history: db.prepare(`SELECT date(reported_at) AS day, fuel, ROUND(AVG(price), 2) AS price FROM prices
      WHERE station_id = ? AND source = 'official' AND reported_at >= datetime('now', '-31 days')
      GROUP BY day, fuel ORDER BY day`),
    cityAvg: db.prepare(`
      SELECT s.city, p.fuel, ROUND(AVG(p.price), 2) AS avg, MIN(p.price) AS min, MAX(p.price) AS max, COUNT(*) AS n
      FROM stations s JOIN prices p ON p.station_id = s.id
      WHERE p.id = (SELECT id FROM prices WHERE station_id = s.id AND fuel = p.fuel ORDER BY reported_at DESC, id DESC LIMIT 1)
      GROUP BY s.city, p.fuel`),
    cityFuelAvg: db.prepare(`
      SELECT AVG(p.price) AS avg FROM stations s JOIN prices p ON p.station_id = s.id
      WHERE s.city = ? AND p.fuel = ? AND p.source = 'official' AND p.reported_at >= datetime('now', '-2 days')`),
    recentByReporter: db.prepare(`SELECT COUNT(*) AS n FROM prices WHERE station_id = ? AND fuel = ? AND reporter = ?
      AND reported_at >= datetime('now', '-10 minutes')`),
    recentReportByReporter: db.prepare(`SELECT COUNT(*) AS n FROM reports WHERE station_id = ? AND kind = ? AND reporter = ?
      AND reported_at >= datetime('now', '-10 minutes')`),
    insPrice: db.prepare(`INSERT INTO prices (station_id, fuel, price, source, reporter) VALUES (?, ?, ?, 'user', ?)`),
    insReport: db.prepare(`INSERT INTO reports (station_id, kind, value, note, reporter) VALUES (?, ?, ?, ?, ?)`),
    addPoints: db.prepare(`INSERT INTO users (name, points) VALUES (?, ?)
      ON CONFLICT(name) DO UPDATE SET points = points + excluded.points RETURNING points`),
    leaderboard: db.prepare('SELECT name, points FROM users ORDER BY points DESC LIMIT 20'),
    search: db.prepare(`SELECT * FROM stations WHERE name LIKE ? OR address LIKE ? OR state LIKE ? LIMIT 30`),
  };

  function summarize(s, origin) {
    const prices = {};
    for (const r of q.latestPrices.all(s.id)) prices[r.fuel] = { price: r.price, source: r.source, at: r.reported_at };
    for (const r of q.lastUserConfirm.all(s.id)) if (prices[r.fuel]) prices[r.fuel].confirmedAt = r.at;
    const queue = q.liveReports.all(s.id, 'queue', `-${REPORT_TTL.queue} minutes`)[0] || null;
    const status = q.liveReports.all(s.id, 'status', `-${REPORT_TTL.status} minutes`)[0] || null;
    const complaints = q.liveReports.all(s.id, 'quality', `-${REPORT_TTL.quality} minutes`)
      .filter((r) => r.value !== 'good').length;
    const out = {
      id: s.id, osmId: s.osm_id || null, name: s.name, brand: s.brand, address: s.address, city: s.city, state: s.state,
      lat: s.lat, lng: s.lng, fuels: JSON.parse(s.fuels), amenities: JSON.parse(s.amenities),
      prices, queue, status, complaints,
    };
    if (origin) out.distanceKm = Math.round(haversineKm(origin, s) * 100) / 100;
    return out;
  }

  const num = (v) => (v === undefined || v === '' ? NaN : Number(v));

  // Rate limits: generous for reading, tight for writing reports (anti-spam until real login).
  const limitJson = (message) => (_req, res) => res.status(429).json({ error: message });
  app.use('/api', rateLimit({
    windowMs: 60_000, limit: limits.reads, standardHeaders: 'draft-8', legacyHeaders: false,
    skip: (req) => req.method !== 'GET' || req.path === '/health',
    handler: limitJson('Too many requests — please slow down'),
  }));
  const writeLimit = rateLimit({
    windowMs: 10 * 60_000, limit: limits.writes, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: limitJson('Too many reports from this network — try again in a few minutes'),
  });
  app.post('/api/stations/:id/prices', writeLimit);
  app.post('/api/stations/:id/reports', writeLimit);

  const ping = db.prepare('SELECT 1 AS ok');
  app.get('/api/health', (_req, res) => {
    try {
      ping.get();
      res.set('cache-control', 'no-store').json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.get('/api/meta', (_req, res) => {
    res.json({ fuels: FUELS, brands: BRANDS, amenities: AMENITIES, reportValues: REPORT_VALUES,
      cities: CITIES.map(({ prices, ...c }) => c) });
  });

  // GET /api/stations?lat=..&lng=..&radius=5&fuel=petrol&sort=price|distance&brand=iocl
  app.get('/api/stations', (req, res) => {
    const lat = num(req.query.lat);
    const lng = num(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }
    const radius = Math.min(Math.max(num(req.query.radius) || 5, 0.5), 50);
    const fuel = FUEL_IDS.has(req.query.fuel) ? req.query.fuel : 'petrol';
    const sort = req.query.sort === 'distance' ? 'distance' : 'price';
    const brand = req.query.brand ? String(req.query.brand) : null;

    const dLat = radius / 111;
    const dLng = radius / (111 * Math.cos((lat * Math.PI) / 180));
    const origin = { lat, lng };
    const list = q.bbox.all(lat - dLat, lat + dLat, lng - dLng, lng + dLng)
      .filter((s) => JSON.parse(s.fuels).includes(fuel) && (!brand || s.brand === brand))
      .map((s) => summarize(s, origin))
      .filter((s) => s.distanceKm <= radius);

    list.sort((a, b) => (sort === 'distance'
      ? a.distanceKm - b.distanceKm
      : (a.prices[fuel]?.price ?? Infinity) - (b.prices[fuel]?.price ?? Infinity) || a.distanceKm - b.distanceKm));
    res.json({ fuel, radius, sort, count: list.length, stations: list.slice(0, 100) });
  });

  app.get('/api/stations/search', (req, res) => {
    const term = String(req.query.q || '').trim();
    if (term.length < 2) return res.json({ stations: [] });
    const like = `%${term.replace(/[%_]/g, '')}%`;
    res.json({ stations: q.search.all(like, like, like).map((s) => summarize(s)) });
  });

  app.get('/api/stations/:id', (req, res) => {
    const s = q.station.get(Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'Station not found' });
    const history = {};
    for (const r of q.history.all(s.id)) (history[r.fuel] ||= []).push({ day: r.day, price: r.price });
    const recentQuality = q.liveReports.all(s.id, 'quality', `-${REPORT_TTL.quality} minutes`).slice(0, 5);
    res.json({ ...summarize(s), history, recentQuality });
  });

  app.post('/api/stations/:id/prices', (req, res) => {
    const s = q.station.get(Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'Station not found' });
    const { fuel } = req.body || {};
    const price = Number(req.body?.price);
    const reporter = cleanName(req.body?.reporter);
    if (!FUEL_IDS.has(fuel) || !JSON.parse(s.fuels).includes(fuel)) return res.status(400).json({ error: 'This pump does not sell that fuel' });
    if (!reporter) return res.status(400).json({ error: 'Pick a nickname to report prices' });
    if (!Number.isFinite(price)) return res.status(400).json({ error: 'Enter a valid price' });

    // Sanity check against the city's official price — catches typos like 9.47 or 947.
    const ref = q.cityFuelAvg.get(s.city, fuel)?.avg;
    if (ref && (price < ref * 0.88 || price > ref * 1.12)) {
      return res.status(422).json({ error: `That looks off — official prices nearby are around ₹${ref.toFixed(2)}`, reference: ref });
    }
    const [lo, hi] = PRICE_BOUNDS[fuel];
    if (!ref && (price < lo || price > hi)) {
      return res.status(422).json({ error: `That looks off — ${fuel} usually costs between ₹${lo} and ₹${hi}` });
    }
    if (q.recentByReporter.get(s.id, fuel, reporter).n > 0) {
      return res.status(429).json({ error: 'You already reported this price a moment ago' });
    }
    q.insPrice.run(s.id, fuel, Math.round(price * 100) / 100, reporter);
    const { points } = q.addPoints.get(reporter, POINTS.price);
    res.status(201).json({ ok: true, pointsEarned: POINTS.price, points, station: summarize(s) });
  });

  app.post('/api/stations/:id/reports', (req, res) => {
    const s = q.station.get(Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'Station not found' });
    const { kind, value } = req.body || {};
    const reporter = cleanName(req.body?.reporter);
    const note = req.body?.note ? String(req.body.note).slice(0, 200) : null;
    if (!REPORT_VALUES[kind]?.includes(value)) return res.status(400).json({ error: 'Invalid report' });
    if (kind === 'queue' && !JSON.parse(s.fuels).includes('cng')) return res.status(400).json({ error: 'Queue reports are for CNG pumps' });
    if (!reporter) return res.status(400).json({ error: 'Pick a nickname to report' });
    if (q.recentReportByReporter.get(s.id, kind, reporter).n > 0) {
      return res.status(429).json({ error: 'You already reported this a moment ago' });
    }
    q.insReport.run(s.id, kind, value, note, reporter);
    const { points } = q.addPoints.get(reporter, POINTS[kind]);
    res.status(201).json({ ok: true, pointsEarned: POINTS[kind], points, station: summarize(s) });
  });

  // City-level averages: shows how state VAT moves prices — the main way to save in India.
  app.get('/api/cities', (_req, res) => {
    const byCity = {};
    for (const r of q.cityAvg.all()) (byCity[r.city] ||= {})[r.fuel] = { avg: r.avg, min: r.min, max: r.max, stations: r.n };
    res.json({ cities: CITIES.map(({ prices, ...c }) => ({ ...c, fuels: byCity[c.id] || {} })) });
  });

  app.get('/api/leaderboard', (_req, res) => res.json({ users: q.leaderboard.all() }));

  // Serve the built PWA in production
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, {
      // Vite fingerprints files in /assets, so they can be cached forever; everything else
      // (index.html, sw.js, manifest) must be revalidated so updates reach users.
      setHeaders: (res, file) => res.set('cache-control', file.includes(`${path.sep}assets${path.sep}`)
        ? 'public, max-age=31536000, immutable' : 'no-cache'),
    }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Malformed JSON and unexpected errors: answer in JSON, never leak stack traces.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(400).json({ error: 'Invalid request body' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}
