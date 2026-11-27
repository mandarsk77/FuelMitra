import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { seed } from '../src/seed.js';
import { createApp, haversineKm } from '../src/app.js';

let server; let base; let dir;
const DELHI = { lat: 28.6139, lng: 77.209 };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fuelmitra-'));
  const db = seed(path.join(dir, 'test.db'));
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const get = (p) => fetch(base + p).then(async (r) => ({ status: r.status, body: await r.json() }));
const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, body: await r.json() }));

test('haversine: Delhi to Mumbai is ~1150 km', () => {
  const d = haversineKm(DELHI, { lat: 19.076, lng: 72.8777 });
  assert.ok(d > 1100 && d < 1200, String(d));
});

test('nearby stations sorted by price, all within radius and selling the fuel', async () => {
  const { status, body } = await get(`/stations?lat=${DELHI.lat}&lng=${DELHI.lng}&radius=15&fuel=diesel`);
  assert.equal(status, 200);
  assert.ok(body.count > 0);
  for (const s of body.stations) {
    assert.ok(s.distanceKm <= 15);
    assert.ok(s.fuels.includes('diesel'));
  }
  const prices = body.stations.map((s) => s.prices.diesel.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
});

test('stations requires coordinates', async () => {
  assert.equal((await get('/stations')).status, 400);
});

test('price report: accepted, rejects outliers, rate-limited, awards points', async () => {
  const { body } = await get(`/stations?lat=${DELHI.lat}&lng=${DELHI.lng}&radius=15&fuel=petrol`);
  const st = body.stations[0];
  const good = st.prices.petrol.price;

  const typo = await post(`/stations/${st.id}/prices`, { fuel: 'petrol', price: good / 10, reporter: 'tester' });
  assert.equal(typo.status, 422);

  const ok = await post(`/stations/${st.id}/prices`, { fuel: 'petrol', price: good, reporter: 'tester' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.pointsEarned, 5);
  assert.equal(ok.body.station.prices.petrol.source, 'user');

  const again = await post(`/stations/${st.id}/prices`, { fuel: 'petrol', price: good, reporter: 'tester' });
  assert.equal(again.status, 429);

  const lb = await get('/leaderboard');
  assert.ok(lb.body.users.some((u) => u.name === 'tester' && u.points === 5));
});

test('queue reports only on CNG pumps', async () => {
  const { body } = await get(`/stations?lat=${DELHI.lat}&lng=${DELHI.lng}&radius=20&fuel=cng`);
  const cng = body.stations[0];
  const r = await post(`/stations/${cng.id}/reports`, { kind: 'queue', value: 'long', reporter: 'tester2' });
  assert.equal(r.status, 201);
  assert.equal(r.body.station.queue.value, 'long');

  const all = await get(`/stations?lat=${DELHI.lat}&lng=${DELHI.lng}&radius=20&fuel=petrol`);
  const noCng = all.body.stations.find((s) => !s.fuels.includes('cng'));
  if (noCng) {
    const bad = await post(`/stations/${noCng.id}/reports`, { kind: 'queue', value: 'long', reporter: 'tester2' });
    assert.equal(bad.status, 400);
  }
});

test('city averages reflect state VAT differences', async () => {
  const { body } = await get('/cities');
  const delhi = body.cities.find((c) => c.id === 'delhi');
  const hyd = body.cities.find((c) => c.id === 'hyderabad');
  assert.ok(hyd.fuels.petrol.avg > delhi.fuels.petrol.avg);
});

test('station detail includes 30-day history', async () => {
  const { body } = await get('/stations/1');
  assert.ok(body.history.petrol.length >= 30);
});

test('CORS: app origins allowed, others not', async () => {
  const pre = (origin) => fetch(`${base}/stations`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
  for (const o of ['https://localhost', 'capacitor://localhost']) {
    const r = await pre(o);
    assert.equal(r.status, 204);
    assert.equal(r.headers.get('access-control-allow-origin'), o);
  }
  const bad = await pre('https://evil.example');
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  const get = await fetch(`${base}/health`, { headers: { origin: 'capacitor://localhost' } });
  assert.equal(get.headers.get('access-control-allow-origin'), 'capacitor://localhost');
});
