import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { seed } from '../src/seed.js';
import { createApp } from '../src/app.js';

let dir; let db; let server; let base;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fm-prod-'));
  db = seed(path.join(dir, 't.db'));
  server = createApp(db, { limits: { reads: 5, writes: 2 } }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('security headers are set and x-powered-by is hidden', async () => {
  const r = await fetch(`${base}/meta`);
  assert.equal(r.headers.get('x-powered-by'), null);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(r.headers.get('content-security-policy'), /tile\.openstreetmap\.org/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('large JSON responses are compressed', async () => {
  const r = await fetch(`${base}/stations?lat=28.61&lng=77.21&radius=20`, { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(r.headers.get('content-encoding'), 'gzip');
  assert.ok((await r.json()).count > 0);
});

test('malformed JSON gets a 400 JSON error, not a stack trace', async () => {
  const r = await fetch(`${base}/stations/1/prices`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { error: 'Invalid request body' });
});

test('write rate limit: third report in the window is refused', async () => {
  const post = (reporter) => fetch(`${base}/stations/1/reports`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'status', value: 'open', reporter }),
  });
  // (malformed bodies are rejected before the limiter, so they don't use up slots)
  assert.equal((await post('a')).status, 201);
  assert.equal((await post('b')).status, 201);
  const third = await post('c');
  assert.equal(third.status, 429);
  assert.match((await third.json()).error, /Too many reports/);
});

test('read rate limit applies, but never to the health check', async () => {
  let last;
  for (let i = 0; i < 6; i += 1) last = await fetch(`${base}/leaderboard`);
  assert.equal(last.status, 429);
  const h = await fetch(`${base}/health`);
  assert.equal(h.status, 200);
  assert.equal(h.headers.get('cache-control'), 'no-store');
});

test('health check reports 503 when the database is unusable', async () => {
  const d = seed(path.join(dir, 'h.db'));
  const s = createApp(d).listen(0);
  await new Promise((r) => s.once('listening', r));
  d.close();
  const r = await fetch(`http://localhost:${s.address().port}/api/health`);
  s.close();
  assert.equal(r.status, 503);
});

test('server boots a fresh DB from the OSM snapshot and shuts down cleanly on SIGTERM', async () => {
  const dbFile = path.join(dir, 'boot', 'fm.db');
  const child = spawn(process.execPath, ['--no-warnings', 'src/index.js'], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { ...process.env, PORT: '0', FUELMITRA_DB: dbFile, INITIAL_DATA: 'osm-snapshot' },
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`no start: ${out}`)), 15000);
    child.stdout.on('data', () => { if (out.includes('FuelMitra API on')) { clearTimeout(t); resolve(); } });
  });
  assert.match(out, /imported 463 OpenStreetMap pumps/);
  child.kill('SIGTERM');
  const code = await new Promise((r) => child.on('exit', r));
  assert.equal(code, 0);
  assert.match(out, /SIGTERM received/);
  // WAL checkpointed into the main file on close
  assert.ok(!fs.existsSync(`${dbFile}-wal`) || fs.statSync(`${dbFile}-wal`).size === 0);
});

test('backup script writes a consistent copy and prunes old ones', async () => {
  const dbFile = path.join(dir, 'bk', 'fm.db');
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  seed(dbFile).close();
  const out = path.join(dir, 'bk', 'backups');
  fs.mkdirSync(out);
  for (const n of ['20200101-000000', '20200102-000000']) fs.writeFileSync(path.join(out, `fuelmitra-${n}.db`), '');
  const run = spawn(process.execPath, ['--no-warnings', 'src/backup.js', out], {
    cwd: path.join(import.meta.dirname, '..'), env: { ...process.env, FUELMITRA_DB: dbFile, BACKUP_KEEP: '2' },
  });
  assert.equal(await new Promise((r) => run.on('exit', r)), 0);
  const files = fs.readdirSync(out).sort();
  assert.equal(files.length, 2);
  assert.ok(!files.includes('fuelmitra-20200101-000000.db'), 'oldest pruned');
  const { DatabaseSync } = await import('node:sqlite');
  const copy = new DatabaseSync(path.join(out, files.at(-1)));
  assert.ok(copy.prepare('SELECT COUNT(*) n FROM stations').get().n > 100);
  copy.close();
});
