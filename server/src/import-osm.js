// Import real fuel pump locations from OpenStreetMap (via the Overpass API).
//
//   npm run import:osm                       # pumps within 25 km of each configured city
//   npm run import:osm -- --cities delhi,pune --radius 15
//   npm run import:osm -- --india            # every amenity=fuel in India (large: ~30k+ pumps)
//   npm run import:osm -- --save raw.json    # also keep the raw Overpass response
//   npm run import:osm -- --file raw.json    # import from a saved response (no network)
//   npm run import:osm -- --keep-demo        # don't delete the synthetic demo pumps
//
// Map data © OpenStreetMap contributors, available under the ODbL
// (https://www.openstreetmap.org/copyright). Keep the attribution visible in the app.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb, DB_PATH } from './db.js';
import { BRANDS, BRAND_PATTERNS, CITIES } from './data.js';
import { haversineKm } from './geo.js';

// Tried in order; the public mirrors are used if the main instance is down or unreachable.
export const OVERPASS_URLS = process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
// Pumps farther than this from every configured city get no seeded price: we have no
// state-VAT reference for them, so the first user report sets their price.
export const PRICE_RADIUS_KM = 40;
const REQUEST_TIMEOUT_S = Number(process.env.OVERPASS_TIMEOUT) || 150;

export function buildQuery({ cities = CITIES, radiusKm = 25, india = false } = {}) {
  const head = '[out:json][timeout:300];';
  if (india) {
    return `${head}area["ISO3166-1"="IN"][admin_level=2]->.in;nwr["amenity"="fuel"](area.in);out center tags;`;
  }
  const parts = cities.map((c) => `nwr["amenity"="fuel"](around:${Math.round(radiusKm * 1000)},${c.lat},${c.lng});`);
  return `${head}(${parts.join('')});out center tags;`;
}

export async function fetchOverpass(query, { urls = OVERPASS_URLS, retries = 2 } = {}) {
  let lastError;
  for (const url of urls) {
    try {
      return await fetchFrom(url, query, retries);
    } catch (e) {
      lastError = e;
      const why = e.name === 'TimeoutError' ? `no answer in ${REQUEST_TIMEOUT_S}s`
        : e.cause ? `${e.cause.code || ''} ${e.cause.message}`.trim() : e.message;
      console.warn(`${new URL(url).host} failed (${why})${url === urls.at(-1) ? '' : '; trying the next server…'}`);
    }
  }
  throw lastError;
}

async function fetchFrom(url, query, retries) {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'FuelMitra-importer/0.1' },
      body: new URLSearchParams({ data: query }),
      // Without a timeout, a server that never answers stalls the whole import.
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_S * 1000),
    });
    if (res.ok) return res.json();
    // 429 = rate limited, 504 = server busy: both are normal on the public instance.
    if ((res.status === 429 || res.status === 504) && attempt < retries) {
      const wait = 15000 * (attempt + 1);
      console.warn(`Overpass returned ${res.status}; retrying in ${wait / 1000}s…`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    const body = (await res.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    throw new Error(`HTTP ${res.status} ${body.slice(0, 120)}`);
  }
}

const yes = (v) => v != null && v !== 'no';

export function detectBrand(tags) {
  const hay = [tags.brand, tags['brand:en'], tags.operator, tags.name, tags['name:en']]
    .filter(Boolean).join(' | ').toLowerCase();
  for (const [id, re] of BRAND_PATTERNS) if (re.test(hay)) return id;
  return 'other';
}

export function detectFuels(tags, brand) {
  const fuelTags = Object.keys(tags).filter((k) => k.startsWith('fuel:'));
  const fuels = new Set();
  if (fuelTags.length) {
    if (['fuel:octane_91', 'fuel:octane_92', 'fuel:petrol', 'fuel:gasoline', 'fuel:octane_95'].some((k) => yes(tags[k]))) fuels.add('petrol');
    if (['fuel:octane_95', 'fuel:octane_97', 'fuel:octane_98', 'fuel:octane_100'].some((k) => yes(tags[k]))) fuels.add('premium');
    if (yes(tags['fuel:diesel']) || yes(tags['fuel:HGV_diesel'])) fuels.add('diesel');
    if (yes(tags['fuel:cng'])) fuels.add('cng');
    if (yes(tags['fuel:lpg'])) fuels.add('lpg');
    if (fuels.size) return [...fuels];
  }
  // Untagged: most Indian pumps sell petrol + diesel; CNG distributors' stations sell CNG.
  const name = `${tags.name || ''} ${tags['name:en'] || ''} ${tags.operator || ''}`.toLowerCase();
  // EV chargers are sometimes mis-tagged as amenity=fuel.
  if (/\b(charging|charger|ev station)\b/.test(name) && !/petrol|diesel/.test(name)) return ['ev'];
  if (brand === 'cgd' || /\bcng\b/.test(name)) return /petrol|diesel/.test(name) ? ['petrol', 'diesel', 'cng'] : ['cng'];
  return ['petrol', 'diesel'];
}

export function detectAmenities(tags) {
  const a = [];
  if (yes(tags.compressed_air)) a.push('air');
  if (tags['payment:upi'] === 'yes' || tags['payment:bhim'] === 'yes') a.push('upi');
  if (['payment:cards', 'payment:debit_cards', 'payment:credit_cards', 'payment:visa', 'payment:rupay'].some((k) => tags[k] === 'yes')) a.push('card');
  if (yes(tags.toilets)) a.push('washroom');
  if (yes(tags.drinking_water)) a.push('water');
  if (yes(tags.shop)) a.push('store');
  if (yes(tags.atm)) a.push('atm');
  if (tags.opening_hours === '24/7') a.push('open24');
  return a;
}

function nearestCity(point, cities) {
  let best = null; let bestKm = Infinity;
  for (const c of cities) {
    const km = haversineKm(point, c);
    if (km < bestKm) { best = c; bestKm = km; }
  }
  return { city: best, km: bestKm };
}

const titleCase = (s) => s.replace(/\b\w/g, (m) => m.toUpperCase());

/** Convert one Overpass element into a station row, or null if it can't be placed. */
export function toStation(el, cities = CITIES) {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  const tags = el.tags || {};
  if (lat == null || lng == null) return null;

  const brand = detectBrand(tags);
  const brandName = BRANDS.find((b) => b.id === brand).name;
  const { city, km } = nearestCity({ lat, lng }, cities);
  const inCity = km <= PRICE_RADIUS_KM;

  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const locality = tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:place'];
  const town = tags['addr:city'] || tags['addr:district'] || (inCity ? city.name : null);
  const address = [street, locality, town].filter(Boolean).join(', ')
    || (inCity ? `${city.name} area` : `${lat.toFixed(4)}, ${lng.toFixed(4)}`);

  let name = (tags['name:en'] || tags.name || '').trim();
  if (!name) name = brand === 'other' ? 'Fuel station' : brandName;
  if (name === name.toUpperCase() && /[A-Z]/.test(name)) name = titleCase(name.toLowerCase());
  const where = locality || tags['addr:street'];
  if (where && !name.toLowerCase().includes(where.toLowerCase()) && name.length < 40) name = `${name} – ${where}`;

  return {
    osm_id: `${el.type}/${el.id}`,
    name: name.slice(0, 120),
    brand,
    address: address.slice(0, 200),
    // Pumps outside every configured city are stored with city '' (no price reference).
    city: inCity ? city.id : '',
    state: tags['addr:state'] || (inCity ? city.state : ''),
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    fuels: detectFuels(tags, brand),
    amenities: detectAmenities(tags),
  };
}

const sqlTime = (d) => d.toISOString().slice(0, 19).replace('T', ' ');

/**
 * Upsert stations by osm_id. Existing pumps keep their price history and reports.
 * Pumps that disappeared from OSM are removed, but only within the cities this import covered.
 */
export function importStations(db, stations, { keepDemo = false, coveredCities = null, now = new Date() } = {}) {
  const cityById = Object.fromEntries(CITIES.map((c) => [c.id, c]));
  const brandById = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
  const today = new Date(now); today.setUTCHours(0, 30, 0, 0); // 6:00 AM IST revision
  if (today > now) today.setUTCDate(today.getUTCDate() - 1);
  const stamp = sqlTime(now);

  const find = db.prepare('SELECT id, fuels FROM stations WHERE osm_id = ?');
  const insert = db.prepare(`INSERT INTO stations (osm_id, name, brand, address, city, state, lat, lng, fuels, amenities, imported_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const update = db.prepare(`UPDATE stations SET name = ?, brand = ?, address = ?, city = ?, state = ?, lat = ?, lng = ?,
    fuels = ?, amenities = ?, imported_at = ? WHERE id = ?`);
  const hasPrice = db.prepare('SELECT 1 FROM prices WHERE station_id = ? AND fuel = ? LIMIT 1');
  const insPrice = db.prepare(`INSERT INTO prices (station_id, fuel, price, source, reporter, reported_at) VALUES (?, ?, ?, 'official', NULL, ?)`);

  const seedPrices = (id, s) => {
    const city = cityById[s.city];
    if (!city) return;
    for (const fuel of s.fuels) {
      if (hasPrice.get(id, fuel)) continue;
      const delta = fuel === 'cng' || fuel === 'ev' ? 0 : brandById[s.brand].delta;
      insPrice.run(id, fuel, Math.round((city.prices[fuel] + delta) * 100) / 100, sqlTime(today));
    }
  };

  const stats = { added: 0, updated: 0, removedDemo: 0, removedStale: 0, unpriced: 0 };
  db.exec('BEGIN');
  try {
    if (!keepDemo) stats.removedDemo = Number(db.prepare('DELETE FROM stations WHERE osm_id IS NULL').run().changes);
    for (const s of stations) {
      const row = [s.name, s.brand, s.address, s.city, s.state, s.lat, s.lng, JSON.stringify(s.fuels), JSON.stringify(s.amenities), stamp];
      const existing = find.get(s.osm_id);
      let id;
      if (existing) { update.run(...row, existing.id); id = existing.id; stats.updated += 1; } else {
        id = Number(insert.run(s.osm_id, ...row).lastInsertRowid); stats.added += 1;
      }
      seedPrices(id, s);
      if (!s.city) stats.unpriced += 1;
    }
    if (coveredCities?.length) {
      const marks = coveredCities.map(() => '?').join(',');
      stats.removedStale = Number(db.prepare(`DELETE FROM stations WHERE osm_id IS NOT NULL AND city IN (${marks})
        AND (imported_at IS NULL OR imported_at < ?)`).run(...coveredCities, stamp).changes);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return stats;
}

export function parseArgs(argv) {
  const opts = { radiusKm: 25, india: false, keepDemo: false, cities: null, file: null, save: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--india') opts.india = true;
    else if (a === '--keep-demo') opts.keepDemo = true;
    else if (a === '--radius') opts.radiusKm = Number(argv[++i]);
    else if (a === '--cities') opts.cities = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--file') opts.file = argv[++i];
    else if (a === '--save') opts.save = argv[++i];
    else throw new Error(`Unknown option ${a}`);
  }
  if (!(opts.radiusKm > 0 && opts.radiusKm <= 60)) throw new Error('--radius must be between 1 and 60 km');
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cities = opts.cities ? CITIES.filter((c) => opts.cities.includes(c.id)) : CITIES;
  if (opts.cities && cities.length !== opts.cities.length) {
    throw new Error(`Unknown city. Known: ${CITIES.map((c) => c.id).join(', ')}`);
  }

  let data;
  let fetchedCities = cities;
  const failed = [];
  if (opts.file) {
    data = JSON.parse(fs.readFileSync(opts.file, 'utf8'));
  } else if (opts.india) {
    console.log('Querying OpenStreetMap for fuel stations in all of India…');
    data = await fetchOverpass(buildQuery({ india: true }));
  } else {
    // One query per city: a single combined query is slow enough that public servers drop it.
    data = { elements: [] };
    fetchedCities = [];
    for (const [i, c] of cities.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 3000)); // be polite to the free servers
      process.stdout.write(`Fetching ${c.name}… `);
      try {
        const res = await fetchOverpass(buildQuery({ cities: [c], radiusKm: opts.radiusKm }));
        console.log(`${res.elements.length} pumps`);
        data.elements.push(...res.elements);
        fetchedCities.push(c);
      } catch (e) {
        console.log(`failed (${e.message}) — keeping existing pumps for ${c.name}`);
        failed.push(c);
      }
    }
    if (!fetchedCities.length) throw new Error('Could not fetch any city from OpenStreetMap');
  }
  if (opts.save && !opts.file) fs.writeFileSync(opts.save, JSON.stringify(data));

  const seen = new Set();
  const stations = [];
  for (const el of data.elements || []) {
    const s = toStation(el);
    if (!s || seen.has(s.osm_id)) continue;
    // In city mode, a pump inside one city's circle can still be nearest to another
    // configured city; keep it. Drop anything not assigned to a city we asked for.
    if (!opts.india && !opts.file && !fetchedCities.some((c) => c.id === s.city)) continue;
    seen.add(s.osm_id);
    stations.push(s);
  }

  const db = openDb();
  const covered = opts.india ? CITIES.map((c) => c.id).concat('') : opts.file ? null : fetchedCities.map((c) => c.id);
  const stats = importStations(db, stations, { keepDemo: opts.keepDemo, coveredCities: covered });

  const byBrand = {};
  for (const s of stations) byBrand[s.brand] = (byBrand[s.brand] || 0) + 1;
  console.log(`Imported ${stations.length} pumps into ${DB_PATH}`);
  console.log(`  added ${stats.added}, updated ${stats.updated}, removed ${stats.removedDemo} demo + ${stats.removedStale} no longer in OSM`);
  if (failed.length) console.log(`  ⚠ not updated: ${failed.map((c) => c.name).join(', ')} — re-run with --cities ${failed.map((c) => c.id).join(',')}`);
  if (stats.unpriced) console.log(`  ${stats.unpriced} pumps are outside the configured cities and have no seeded price`);
  console.log('  by brand:', Object.entries(byBrand).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
}

const runDirectly = process.argv[1] === fileURLToPath(import.meta.url);
// Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY is set at startup; set it by
// re-running ourselves, so the npm script stays cross-platform (no `VAR=1 cmd` syntax).
const needsProxyRestart = runDirectly && (process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY;
if (needsProxyRestart) {
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
    stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(r.status ?? 1);
} else if (runDirectly) {
  main().catch((e) => {
    console.error(e.cause ? `${e.message}: ${e.cause.code || ''} ${e.cause.message}` : e.message);
    process.exit(1);
  });
}
