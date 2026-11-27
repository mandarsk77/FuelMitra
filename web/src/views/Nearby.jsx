import { useEffect, useState } from 'react';
import { api } from '../api.js';
import StationMap from '../components/StationMap.jsx';
import StationCard from '../components/StationCard.jsx';

export default function Nearby({ meta, fuel, place, setPlace, locate, openStation, refreshKey, setToast }) {
  const [radius, setRadius] = useState(8);
  const [sort, setSort] = useState('price');
  const [brand, setBrand] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api.nearby({ lat: place.lat, lng: place.lng, radius, fuel, sort, brand })
      .then((d) => { if (live) setData(d); })
      .catch((e) => setToast({ type: 'error', text: e.message }))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [place.lat, place.lng, radius, fuel, sort, brand, refreshKey, setToast]);

  useEffect(() => {
    if (query.trim().length < 2) { setResults(null); return undefined; }
    const t = setTimeout(() => api.search(query).then((d) => setResults(d.stations)).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [query]);

  const stations = data?.stations || [];
  const priced = stations.map((s) => s.prices[fuel]?.price).filter(Boolean);
  const min = priced.length ? Math.min(...priced) : null;
  const max = priced.length ? Math.max(...priced) : null;
  const fuelMeta = meta.fuels.find((f) => f.id === fuel);

  return (
    <div className="nearby">
      <section className="panel">
        <div className="controls">
          <div className="where">
            <select aria-label="City" value={place.gps ? '' : place.city || ''}
              onChange={(e) => { const c = meta.cities.find((x) => x.id === e.target.value); if (c) setPlace({ lat: c.lat, lng: c.lng, label: c.name, city: c.id }); }}>
              {place.gps && <option value="">📍 Your location</option>}
              {meta.cities.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.state}</option>)}
            </select>
            <button className="btn ghost" onClick={() => locate(false)} title="Use my location">📍 Locate me</button>
          </div>
          <div className="search">
            <input type="search" placeholder="Search pump, area or state…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {results && (
              <ul className="search-results">
                {results.length === 0 && <li className="muted">No pumps found</li>}
                {results.map((s) => (
                  <li key={s.id}><button onClick={() => { setQuery(''); setPlace({ lat: s.lat, lng: s.lng, label: s.address, city: s.city }); openStation(s.id); }}>
                    <b>{s.name}</b><span>{s.address}</span></button></li>
                ))}
              </ul>
            )}
          </div>
          <div className="filters">
            <label>Within
              <select value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                {[3, 5, 8, 15, 25].map((r) => <option key={r} value={r}>{r} km</option>)}
              </select>
            </label>
            <label>Brand
              <select value={brand} onChange={(e) => setBrand(e.target.value)}>
                <option value="">All brands</option>
                {meta.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <div className="seg" role="radiogroup" aria-label="Sort by">
              <button role="radio" aria-checked={sort === 'price'} className={sort === 'price' ? 'on' : ''} onClick={() => setSort('price')}>Cheapest</button>
              <button role="radio" aria-checked={sort === 'distance'} className={sort === 'distance' ? 'on' : ''} onClick={() => setSort('distance')}>Nearest</button>
            </div>
          </div>
        </div>

        <div className="summary">
          {loading && !data ? 'Finding pumps…' : (
            <>
              <b>{data?.count ?? stations.length}</b> {fuelMeta.label} pumps within {radius} km
              {data && data.count > stations.length && <> (showing {sort === 'price' ? 'cheapest' : 'nearest'} {stations.length})</>}
              {min != null && max - min >= 0.01 && <> · spread <b>₹{(max - min).toFixed(2)}</b>/{fuelMeta.unit}</>}
            </>
          )}
        </div>

        <ul className="station-list">
          {stations.map((s) => (
            <li key={s.id}><StationCard s={s} fuel={fuel} meta={meta} cheapest={s.prices[fuel]?.price === min} onOpen={() => openStation(s.id)} /></li>
          ))}
          {data && stations.length === 0 && (
            <li className="empty">No {fuelMeta.label} pumps here yet. Try a bigger radius — or add one by reporting a price.</li>
          )}
        </ul>
      </section>

      <section className="map-wrap">
        <StationMap center={place} stations={stations} fuel={fuel} min={min} onOpen={openStation} radius={radius} />
      </section>
    </div>
  );
}
