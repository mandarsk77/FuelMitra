# FuelMitra ⛽🇮🇳

Crowd-sourced fuel prices for India: find the cheapest petrol, diesel, CNG, auto-LPG or EV charging near you, see live CNG queues, and flag pumps that short-fill.

One codebase serves both the **website** and the **mobile app**. The web client is an installable PWA ("Add to Home screen" on Android/iOS), and it can be wrapped for the Play Store / App Store with Capacitor (see Roadmap).

## Why it's different from a US-style gas app

In India, pump prices within a city are almost identical (the oil companies set them daily). The things people actually need are:

| Need | Feature |
| --- | --- |
| Prices vary by **state VAT** | City/state comparison + "fill up in X instead of Y saves ₹…" |
| **CNG queues** can take 30+ minutes | Live queue reports (expire after 2 h) |
| Pumps run **out of stock** or close | Open / closed / no-stock reports |
| **Short-filling** and adulteration | Quality complaints, shown on station cards |
| UPI, free air, washrooms on highways | Amenity filters and chips |
| Splitting road-trip costs | Trip calculator with tolls and per-person split |

## Run it

Requires Node 22.5 or later, because it uses the built-in `node:sqlite`, so there are no native dependencies.

```bash
npm install
npm run dev       # API on :4000, web on http://localhost:5173 (Ctrl+C stops both)
```

On first start the API creates `server/fuelmitra.db` with ~144 fictional demo pumps. After that your data
(including imported OpenStreetMap pumps) is kept across restarts; `npm run seed` resets it to the demo data.

Production (one process serves the API and the built PWA):

```bash
npm run build && npm start   # http://localhost:4000
```

Tests: `npm test`

**Put it online:** see [DEPLOY.md](DEPLOY.md). It covers Fly.io (Mumbai region) or Render, a custom domain, backups, and pointing the apps at your server.

### Load real pump locations from OpenStreetMap

```bash
npm run import:osm -w server                                   # all 12 cities, 25 km around each
npm run import:osm -w server -- --cities delhi,pune --radius 15
npm run import:osm -w server -- --india                        # every pump in India (slow, large)
npm run import:osm -w server -- --save osm.json                # keep the raw response…
npm run import:osm -w server -- --file osm.json                # …and re-import it offline
```

No network? The repo includes a snapshot of 463 real pumps around Delhi, Gurugram and Noida:

```bash
npm run import:osm -w server -- --file data/osm-delhi-ncr.json
```

This queries the public [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) for `amenity=fuel`, one city at a time, falling back to the `overpass.private.coffee` and `overpass.kumi.systems` mirrors if the main server is unreachable. A city that fails is skipped (its existing pumps are kept) and the importer tells you how to re-run just those cities. It then:
- **replaces the demo pumps** (`--keep-demo` keeps them);
- **upserts by OSM id**, so re-running keeps each pump's price history and reports, and removes pumps deleted from OSM (only within the cities you imported);
- works out the **brand** (IOCL, BPCL, HPCL, Jio-bp, Nayara, Shell, CNG distributors such as IGL/MGL/Adani, or independent) from `brand`/`operator`/`name`, and **fuels and amenities** from `fuel:*`, `payment:*`, `toilets`, `compressed_air` and `opening_hours`. Untagged pumps are assumed to sell petrol and diesel;
- gives each pump its city's reference price. Pumps more than 40 km from every configured city start with **no price**, and the first user report sets it (with a sanity range check).

OSM data is © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright). The app shows this credit and a "Fix it on OpenStreetMap" link on each imported pump. The public Overpass server is for light use: run imports occasionally (e.g. weekly), not per request. For all-India or frequent refreshes, use a [Geofabrik India extract](https://download.geofabrik.de/asia/india.html) or your own Overpass instance (`OVERPASS_URL=...` uses only that server).

Behind a corporate proxy, Node's `fetch` needs `NODE_USE_ENV_PROXY=1` (already set in the npm script).

## Mobile apps (Android & iOS)

The apps are the same web app wrapped with [Capacitor](https://capacitorjs.com) (`web/android`, `web/ios`),
with native GPS and share sheet. Inside an app the UI is loaded from the phone, so it needs the
**full address of your API server**, set in `web/.env.app`:

```bash
cp web/.env.app.example web/.env.app      # then edit VITE_API_URL
npm run build:app -w web                  # builds the site and copies it into both native projects
```

### Try it on an Android phone (debug build)

1. Find your computer's Wi-Fi IP (`ipconfig` on Windows, `ipconfig getifaddr en0` on Mac). Phone and computer must be on the same Wi-Fi.
2. Start the API: `npm run dev`. Allow port 4000 through your firewall if asked.
3. Install the debug APK on the phone (enable "Install unknown apps"), or build it yourself:
   open `web/android` in **Android Studio** (`npm run android -w web`) and press Run, or run `./gradlew assembleDebug` in `web/android`
   (APK at `web/android/app/build/outputs/apk/debug/app-debug.apk`).
4. On first launch, if the built-in address doesn't match, the app shows **Server address**: enter `http://<your-ip>:4000` and tap **Try again**. It's remembered.
   (This box only appears in builds pointed at a plain-http address. Builds for a deployed https server, e.g. `https://fuelmitra.fly.dev`, never show it.)

The Android emulator reaches your computer at `http://10.0.2.2:4000`.

### iOS

Needs a Mac with Xcode: `npm run build:app -w web && npm run ios -w web`, then Run. iOS blocks plain-http
except to local network addresses, so for anything beyond local testing point `VITE_API_URL` at an https server.

### Before publishing to the stores

- **Change the app ID** `com.fuelmitra.app` in `web/capacitor.config.ts` (and `applicationId` in `web/android/app/build.gradle`,
  the bundle ID in Xcode) to a reverse domain you own. It can't be changed after the first store release.
- Deploy the API over **https** and set `VITE_API_URL` to it. Plain-http builds also allow insecure traffic, which the stores reject.
- Android: create a signing key and build a release bundle (`./gradlew bundleRelease`); bump `versionCode` each release.
- Add a privacy policy (the app uses location) for both store listings.

## Structure

```
server/   Express API + SQLite
  src/data.js     fuels, brands, amenities, cities & sample base prices
  src/db.js       schema (stations, prices, reports, users)
  src/seed.js     deterministic demo data incl. 30-day price history
  src/import-osm.js  OpenStreetMap importer (Overpass)
  src/app.js      REST API
  test/           node:test API tests
web/      React + Vite PWA, Leaflet/OpenStreetMap map
  src/views/      Nearby, CityPrices, TripCalc, Leaderboard
  src/components/ StationMap, StationCard, StationDetail, Sparkline
  public/         manifest, service worker (offline last-known prices), icon
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/meta` | fuels, brands, amenities, cities |
| GET | `/api/stations?lat&lng&radius&fuel&sort=price\|distance&brand` | nearby pumps |
| GET | `/api/stations/search?q=` | by name/area/state |
| GET | `/api/stations/:id` | detail + 30-day history + recent complaints |
| POST | `/api/stations/:id/prices` | `{fuel, price, reporter}`. Rejects values more than ±12% off the city's official price; one per 10 min per user |
| POST | `/api/stations/:id/reports` | `{kind: queue\|status\|quality, value, reporter, note?}` |
| GET | `/api/cities` | per-city averages per fuel |
| GET | `/api/leaderboard` | points |

## ⚠️ Data

Until you run the OSM import, all stations are **fictional demo data**. Prices are always sample values until an official feed is connected. Real launch data sources to evaluate:
- Daily retail prices published by IOCL / BPCL / HPCL (check terms of use before scraping; prefer a licensed feed)
- Pump locations: OpenStreetMap `amenity=fuel` (ODbL) plus user submissions
- CNG: city gas distributors (IGL, MGL, etc.)

## Roadmap

- [ ] Real auth (phone OTP), replacing nicknames; anti-abuse (reputation-weighted reports)
- [x] OSM import for pump locations
- [ ] Ingest daily OMC prices at 6 AM IST; schedule weekly OSM refresh; move to PostGIS at all-India scale
- [ ] Import EV chargers (`amenity=charging_station`)
- [ ] Hindi + regional languages (i18n)
- [x] Capacitor apps for Android and iOS
- [x] Production-ready server: Docker, Fly.io/Render configs, CI, backups
- [ ] Store release (signing, https API), push alerts ("CNG queue short at your usual pump")
- [ ] Route planner: cheapest fill-up point along a highway, crossing state borders
- [ ] Self-host map tiles or use a commercial provider (OSM's public tiles are not for production traffic)
