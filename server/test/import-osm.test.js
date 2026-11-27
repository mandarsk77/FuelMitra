import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { seed } from '../src/seed.js';
import { buildQuery, detectBrand, detectFuels, importStations, parseArgs, toStation } from '../src/import-osm.js';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/overpass-sample.json', import.meta.url)));
const stationsFrom = (els) => els.map((e) => toStation(e)).filter(Boolean)
  .filter((s, i, arr) => arr.findIndex((x) => x.osm_id === s.osm_id) === i);

function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-osm-'));
  return { db: seed(path.join(dir, 'x.db')), done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('query: city mode uses one around() per city; India mode uses the country area', () => {
  const q = buildQuery({ cities: [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }], radiusKm: 10 });
  assert.equal(q.match(/around:10000/g).length, 2);
  assert.match(buildQuery({ india: true }), /ISO3166-1"="IN"/);
});

test('brand detection from brand / operator / name tags', () => {
  assert.equal(detectBrand({ brand: 'Indian Oil' }), 'iocl');
  assert.equal(detectBrand({ operator: 'Hindustan Petroleum Corporation Limited' }), 'hpcl');
  assert.equal(detectBrand({ name: 'HP Petrol Pump' }), 'hpcl');
  assert.equal(detectBrand({ name: 'BPCL - Shree Ganesh' }), 'bpcl');
  assert.equal(detectBrand({ name: 'Reliance Petroleum' }), 'jiobp');
  assert.equal(detectBrand({ name: 'Essar' }), 'nayara');
  assert.equal(detectBrand({ name: 'IGL CNG Station', operator: 'Indraprastha Gas Limited' }), 'cgd');
  assert.equal(detectBrand({ name: 'Shiv Shakti Filling Station' }), 'other');
  assert.equal(detectBrand({ name: 'Bharat Mata Filling Station' }), 'other', 'should not match a bare "bharat"');
  // Seen in real Delhi data
  assert.equal(detectBrand({ name: 'BP' }), 'bpcl');
  assert.equal(detectBrand({ name: 'IBP Petrol Pump' }), 'iocl');
  assert.equal(detectBrand({ name: 'Hindustan Petroluem' }), 'hpcl');
  assert.equal(detectBrand({ name: 'HCG CNG Station' }), 'cgd');
  assert.equal(detectBrand({ name: 'Indraprastha CNG gas station pump' }), 'cgd');
  assert.equal(detectBrand({ name: 'Jio' }), 'jiobp');
  assert.equal(detectBrand({ brand: 'Jio-bp' }), 'jiobp');
  assert.equal(detectBrand({ name: 'Bpl Nagar Filling Station' }), 'other');
});

test('fuel detection honours fuel:* tags and falls back sensibly', () => {
  assert.deepEqual(detectFuels({ 'fuel:diesel': 'yes', 'fuel:octane_91': 'yes', 'fuel:octane_95': 'yes' }, 'iocl').sort(), ['diesel', 'petrol', 'premium']);
  assert.deepEqual(detectFuels({ 'fuel:diesel': 'yes', 'fuel:cng': 'no' }, 'iocl'), ['diesel']);
  assert.deepEqual(detectFuels({ name: 'IGL CNG Station' }, 'cgd'), ['cng']);
  assert.deepEqual(detectFuels({}, 'other'), ['petrol', 'diesel']);
  assert.deepEqual(detectFuels({ name: 'AB FAST CHARGING' }, 'other'), ['ev']);
  assert.deepEqual(detectFuels({ name: 'Cng petrol pump' }, 'other').sort(), ['cng', 'diesel', 'petrol']);
});

test('toStation: names, addresses, amenities, city assignment', () => {
  const [iocl, igl, hp, , nagpur, blr] = fixture.elements.map((e) => toStation(e));
  assert.equal(iocl.osm_id, 'node/1001');
  assert.equal(iocl.name, 'Indian Oil Coco – Barakhamba Road');
  assert.equal(iocl.city, 'delhi');
  assert.deepEqual(iocl.amenities.sort(), ['air', 'open24', 'upi', 'washroom']);
  assert.equal(igl.osm_id, 'way/2002');
  assert.equal(igl.lat, 28.5672, 'ways use their centre point');
  assert.equal(hp.name, 'Hindustan Petroleum – Bandra West');
  assert.equal(hp.city, 'mumbai');
  assert.equal(nagpur.city, '', 'Nagpur is >40 km from every configured city');
  assert.equal(nagpur.state, 'Maharashtra');
  assert.equal(blr.name, 'Fuel station');
  assert.equal(blr.city, 'bengaluru');
  assert.equal(toStation(fixture.elements[7]), null, 'elements without coordinates are skipped');
});

test('import replaces demo pumps, seeds prices only where a city reference exists, and is idempotent', () => {
  const { db, done } = tempDb();
  try {
    const stations = stationsFrom(fixture.elements);
    assert.equal(stations.length, 6);
    const first = importStations(db, stations);
    assert.equal(first.added, 6);
    assert.ok(first.removedDemo > 100);
    assert.equal(first.unpriced, 1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM stations').get().n, 6);

    const iocl = db.prepare("SELECT id FROM stations WHERE osm_id = 'node/1001'").get();
    const prices = db.prepare('SELECT fuel, price FROM prices WHERE station_id = ?').all(iocl.id);
    assert.deepEqual(prices.map((p) => p.fuel).sort(), ['diesel', 'petrol', 'premium']);
    const nagpur = db.prepare("SELECT id FROM stations WHERE osm_id = 'node/1005'").get();
    assert.equal(db.prepare('SELECT COUNT(*) n FROM prices WHERE station_id = ?').get(nagpur.id).n, 0);

    // A user report survives a re-import, and nothing is duplicated.
    db.prepare("INSERT INTO prices (station_id, fuel, price, source, reporter) VALUES (?, 'petrol', 94.5, 'user', 'x')").run(iocl.id);
    const second = importStations(db, stations, { now: new Date(Date.now() + 1000) });
    assert.equal(second.added, 0);
    assert.equal(second.updated, 6);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM stations').get().n, 6);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM prices WHERE source = 'user' AND station_id = ?").get(iocl.id).n, 1);
  } finally { done(); }
});

test('stale pumps are removed only inside covered cities', () => {
  const { db, done } = tempDb();
  try {
    const stations = stationsFrom(fixture.elements);
    importStations(db, stations);
    const withoutIgl = stations.filter((s) => s.osm_id !== 'way/2002' && s.osm_id !== 'node/1003');
    // Re-import Delhi only: the IGL pump (Delhi) is gone from OSM; the HP pump (Mumbai) is not in scope.
    const stats = importStations(db, withoutIgl, { coveredCities: ['delhi'], now: new Date(Date.now() + 2000) });
    assert.equal(stats.removedStale, 1);
    assert.ok(db.prepare("SELECT 1 FROM stations WHERE osm_id = 'node/1003'").get());
    assert.equal(db.prepare("SELECT 1 FROM stations WHERE osm_id = 'way/2002'").get(), undefined);
  } finally { done(); }
});

test('keep-demo leaves synthetic pumps in place', () => {
  const { db, done } = tempDb();
  try {
    const before = db.prepare('SELECT COUNT(*) n FROM stations').get().n;
    importStations(db, stationsFrom(fixture.elements), { keepDemo: true });
    assert.equal(db.prepare('SELECT COUNT(*) n FROM stations').get().n, before + 6);
  } finally { done(); }
});

test('CLI argument parsing', () => {
  assert.deepEqual(parseArgs(['--cities', 'delhi, pune', '--radius', '10']).cities, ['delhi', 'pune']);
  assert.throws(() => parseArgs(['--radius', '500']));
  assert.throws(() => parseArgs(['--bogus']));
});
