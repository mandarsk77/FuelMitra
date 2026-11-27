# Deploying FuelMitra

One container serves both the website and the API. The SQLite database lives on a
persistent disk mounted at `/data`. Two ready-made options are below; any host that runs a
Dockerfile with a persistent volume will work.

| | **Fly.io** (recommended) | **Render** |
| --- | --- | --- |
| Nearest region | **Mumbai** (`bom`) | Singapore |
| Setup | Command line (`flyctl`) | Point-and-click |
| Rough cost* | A few US$/month (pay as you go, sleeps when idle) | ~US$7/month + disk |

\*Check each provider's current pricing; both need a payment card on file.

> **One machine only.** SQLite is a file on one disk. Never scale to 2+ machines/instances:
> each would get its own separate database.

---

## Option A: Fly.io (Mumbai)

1. **Install the CLI** and sign up/log in: see https://fly.io/docs/flyctl/install/, then
   ```bash
   fly auth signup
   ```
   (or `fly auth login` if you have an account).

2. **Create the app** from the repo folder. This keeps the included `fly.toml`:
   ```bash
   fly launch --no-deploy --copy-config --name <your-app-name> --region bom
   ```
   Pick a unique name, e.g. `fuelmitra-yourname`. Answer **No** to adding databases (Postgres/Redis).

3. **Create the disk** (1 GB is plenty):
   ```bash
   fly volumes create fuelmitra_data --region bom --size 1
   ```

4. **Deploy** (one machine):
   ```bash
   fly deploy --ha=false
   ```

5. **Open it**: `https://<your-app-name>.fly.dev`. Check `https://<your-app-name>.fly.dev/api/health` shows `{"ok":true}`.

**Load real pumps for more cities** (runs on the server, against its database):
```bash
fly ssh console -C "node server/src/import-osm.js --cities mumbai,bengaluru,pune"
```
Re-run for any city that fails. The free OpenStreetMap servers are sometimes busy.

**Updates**: after `git pull` / new commits, run `fly deploy --ha=false` again. Data on the volume is kept.

**Always on**: by default the machine sleeps when idle and wakes in 1–2 s. To keep it awake,
set `min_machines_running = 1` in `fly.toml` (costs more).

---

## Option B: Render (no command line)

1. Sign in at https://render.com with GitHub.
2. **New → Blueprint**, pick the `FuelMitra` repo. Render reads `render.yaml` (web service + 1 GB disk, Singapore).
3. Click **Apply**. The first build takes a few minutes. Your URL is shown on the service page (`https://fuelmitra-xxxx.onrender.com`).
4. Render redeploys automatically on every push to `main`.

Import more cities from the service's **Shell** tab:
```bash
node server/src/import-osm.js --cities mumbai,bengaluru
```

Don't use Render's free plan for this app: it has no persistent disk, so every restart would wipe all reports and points.

---

## Custom domain (optional)

Buy a domain (e.g. `fuelmitra.in`) from any registrar, then:
- **Fly.io**: run `fly certs add fuelmitra.in` and add the DNS records it prints.
- **Render**: open *Settings → Custom Domains* and follow the DNS instructions.

Both issue the https certificate automatically.

## Point the mobile apps at the server

In `web/.env.app`:
```
VITE_API_URL=https://<your-app-name>.fly.dev     # or your custom domain
VITE_PUBLIC_URL=https://<your-app-name>.fly.dev  # used in share links
```
Then rebuild:
```bash
npm run build:app -w web
```
Then build the APK in Android Studio, or run `./gradlew assembleDebug` in `web/android`.
Because the address is https, this build no longer allows insecure (plain-http) traffic.

## Backups

Run a consistent backup on the server while it's running:
```bash
fly ssh console -C "node server/src/backup.js"
```
On Render, run `node server/src/backup.js` in the Shell tab. Each run writes `/data/backups/fuelmitra-<date>.db` and keeps the newest 7.

That copy is on the **same disk**, so also download one regularly. For Fly.io:
```bash
fly ssh sftp get /data/backups/<file>.db
```
Fly.io additionally takes daily volume snapshots (`fly volumes snapshots list`).

**Restore**: stop the app, copy the backup over `/data/fuelmitra.db`, start it again.

## Configuration

All optional, set via `fly secrets set KEY=value` / Render *Environment*:

| Variable | Default (Docker) | Meaning |
| --- | --- | --- |
| `INITIAL_DATA` | `demo` | What a brand-new database starts with: `demo` (fictional pumps) or `osm-snapshot` (real Delhi NCR pumps). Only used on first boot. |
| `TRUST_PROXY` | `1` | Proxy hops in front of the app, so rate limits see real user IPs. |
| `CORS_ORIGINS` | none | Extra comma-separated origins allowed to call the API (only if you host the website elsewhere). |
| `LOG_REQUESTS` | `1` in production | One log line per request (`fly logs` / Render *Logs*). |
| `PORT` | `8080` | Port inside the container. |
| `FUELMITRA_DB` | `/data/fuelmitra.db` | Database path. |

Built-in protection: security headers (CSP, HSTS), gzip, and per-IP rate limits:
300 reads/minute, and 30 reports per 10 minutes.

## Run the container yourself

```bash
docker build -t fuelmitra .
```
```bash
docker run -p 8080:8080 -v fuelmitra-data:/data fuelmitra
```
Open http://localhost:8080.
