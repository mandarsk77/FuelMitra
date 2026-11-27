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
npm run seed      # creates server/fuelmitra.db with ~144 demo pumps in 12 cities
npm run dev       # API on :4000, web on :5173 (proxied)
```

Production (one process serves the API and the built PWA):

```bash
npm run build && npm start   # http://localhost:4000
```

Tests: `npm test`

## Structure

```
server/   Express API + SQLite
  src/data.js     fuels, brands, amenities, cities & sample base prices
  src/db.js       schema (stations, prices, reports, users)
  src/seed.js     deterministic demo data incl. 30-day price history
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

All stations and prices in the seed are **fictional demo data**. Real launch data sources to evaluate:
- Daily retail prices published by IOCL / BPCL / HPCL (check terms of use before scraping; prefer a licensed feed)
- Pump locations: OpenStreetMap `amenity=fuel` (ODbL) plus user submissions
- CNG: city gas distributors (IGL, MGL, etc.)

## Roadmap

- [ ] Real auth (phone OTP), replacing nicknames; anti-abuse (reputation-weighted reports)
- [ ] Ingest daily OMC prices at 6 AM IST; OSM import for all ~90k pumps (move to PostGIS)
- [ ] Hindi + regional languages (i18n)
- [ ] Capacitor wrapper → Play Store / App Store, push alerts ("CNG queue short at your usual pump")
- [ ] Route planner: cheapest fill-up point along a highway, crossing state borders
- [ ] Self-host map tiles or use a commercial provider (OSM's public tiles are not for production traffic)
