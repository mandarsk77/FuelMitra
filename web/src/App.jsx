import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, canChangeServer, getApiBase, setApiBase } from './api.js';
import { getPosition } from './native.js';
import Nearby from './views/Nearby.jsx';
import CityPrices from './views/CityPrices.jsx';
import TripCalc from './views/TripCalc.jsx';
import Leaderboard from './views/Leaderboard.jsx';
import StationDetail from './components/StationDetail.jsx';

const TABS = [
  { id: 'nearby', label: 'Nearby', icon: '⛽' },
  { id: 'cities', label: 'City prices', icon: '🗺️' },
  { id: 'trip', label: 'Trip cost', icon: '🚗' },
  { id: 'leaders', label: 'Top Mitras', icon: '🏆' },
];

const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

export default function App() {
  const [meta, setMeta] = useState(null);
  const [tab, setTab] = useState(() => (location.hash.slice(1) in { nearby: 1, cities: 1, trip: 1, leaders: 1 } ? location.hash.slice(1) : 'nearby'));
  const [fuel, setFuelState] = useState(() => store.get('fm.fuel', 'petrol'));
  const [place, setPlaceState] = useState(() => store.get('fm.place', null));
  const [nickname, setNicknameState] = useState(() => store.get('fm.nick', ''));
  const [selectedId, setSelectedId] = useState(null);
  const [toast, setToast] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const setFuel = (f) => { setFuelState(f); store.set('fm.fuel', f); };
  const setPlace = (p) => { setPlaceState(p); store.set('fm.place', p); };
  const setNickname = (n) => { setNicknameState(n); store.set('fm.nick', n); };

  const [offline, setOffline] = useState(false);
  const [serverDraft, setServerDraft] = useState(getApiBase);
  const loadMeta = useCallback(() => {
    setOffline(false);
    api.meta().then(setMeta).catch(() => setOffline(true));
  }, []);
  useEffect(loadMeta, [loadMeta]);
  useEffect(() => { history.replaceState(null, '', `#${tab}`); }, [tab]);

  // Default location: device GPS, otherwise New Delhi until the user picks a city.
  useEffect(() => {
    if (place || !meta) return;
    const fallback = meta.cities[0];
    setPlace({ lat: fallback.lat, lng: fallback.lng, label: fallback.name, city: fallback.id });
    locate(true);
  }, [meta]); // eslint-disable-line react-hooks/exhaustive-deps

  const locate = useCallback((silent = false) => {
    getPosition()
      .then(({ lat, lng }) => setPlace({ lat, lng, label: 'Your location', gps: true }))
      .catch(() => { if (!silent) setToast({ type: 'error', text: 'Couldn’t get your location — pick a city instead' }); });
  }, []);

  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  const nearestCity = useMemo(() => {
    if (!meta || !place) return null;
    return [...meta.cities].sort((a, b) => ((a.lat - place.lat) ** 2 + (a.lng - place.lng) ** 2) - ((b.lat - place.lat) ** 2 + (b.lng - place.lng) ** 2))[0];
  }, [meta, place]);

  if (offline) {
    return (
      <div className="splash">
        <img src="/icon.svg" alt="" width="72" height="72" />
        <p><b>Can’t reach the FuelMitra server.</b><br />Check your internet connection and try again.</p>
        {canChangeServer && (
          <label className="server-field">Server address
            <input value={serverDraft} onChange={(e) => setServerDraft(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="http://192.168.1.5:4000" />
          </label>
        )}
        <button className="btn primary" onClick={() => { if (canChangeServer) setApiBase(serverDraft); loadMeta(); }}>Try again</button>
      </div>
    );
  }
  if (!meta || !place) return <div className="splash"><img src="/icon.svg" alt="" width="72" height="72" /><p>Loading FuelMitra…</p></div>;

  const ctx = { meta, fuel, setFuel, place, setPlace, locate, nearestCity, nickname, setNickname, setToast, openStation: setSelectedId, refreshKey };

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#nearby" onClick={() => setTab('nearby')}>
          <img src="/icon.svg" alt="" width="30" height="30" />
          <span>Fuel<b>Mitra</b></span>
        </a>
        <nav className="tabs-top" aria-label="Sections">
          {TABS.map((t) => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </nav>
        <div className="fuel-switch" role="radiogroup" aria-label="Fuel type">
          {meta.fuels.map((f) => (
            <button key={f.id} role="radio" aria-checked={fuel === f.id} className={fuel === f.id ? 'on' : ''} onClick={() => setFuel(f.id)}>{f.label}</button>
          ))}
        </div>
      </header>

      <main className={`view view-${tab}`}>
        {tab === 'nearby' && <Nearby {...ctx} />}
        {tab === 'cities' && <CityPrices {...ctx} />}
        {tab === 'trip' && <TripCalc {...ctx} />}
        {tab === 'leaders' && <Leaderboard {...ctx} />}
      </main>

      <nav className="tabs-bottom" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>{t.label}
          </button>
        ))}
      </nav>

      {selectedId && (
        <StationDetail id={selectedId} {...ctx} onClose={() => setSelectedId(null)}
          onChanged={() => setRefreshKey((k) => k + 1)} />
      )}
      {toast && <div className={`toast ${toast.type}`} role="status">{toast.text}</div>}
    </div>
  );
}
