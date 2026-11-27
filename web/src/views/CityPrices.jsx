import { useEffect, useState } from 'react';
import { api, rupee } from '../api.js';

export default function CityPrices({ meta, fuel, nearestCity, setToast }) {
  const [cities, setCities] = useState(null);
  const [litres, setLitres] = useState(40);
  useEffect(() => { api.cities().then((d) => setCities(d.cities)).catch((e) => setToast({ type: 'error', text: e.message })); }, [setToast]);

  const f = meta.fuels.find((x) => x.id === fuel);
  if (!cities) return <p className="pad muted">Loading city prices…</p>;
  const rows = cities.filter((c) => c.fuels[fuel]).sort((a, b) => a.fuels[fuel].avg - b.fuels[fuel].avg);
  const lo = rows[0]?.fuels[fuel].avg; const hi = rows[rows.length - 1]?.fuels[fuel].avg;
  const mine = rows.find((c) => c.id === nearestCity?.id);
  const cheaperNeighbours = mine ? rows.filter((c) => c.fuels[fuel].avg < mine.fuels[fuel].avg && c.id !== mine.id) : [];

  return (
    <div className="page">
      <h1>{f.label} prices across India</h1>
      <p className="lede">Prices at pumps in the same city are almost identical. The big differences come from <b>state VAT</b>, so filling up before you cross a state border can save real money on a road trip.</p>

      {mine && cheaperNeighbours.length > 0 && (
        <div className="callout">
          Filling <input type="number" min="1" max="500" value={litres} onChange={(e) => setLitres(Math.max(1, Number(e.target.value) || 1))} aria-label="Litres" /> {f.unit} in
          {' '}<b>{cheaperNeighbours[0].name}</b> instead of <b>{mine.name}</b> saves
          {' '}<b className="save">₹{((mine.fuels[fuel].avg - cheaperNeighbours[0].fuels[fuel].avg) * litres).toFixed(0)}</b>.
        </div>
      )}

      <div className="bars">
        {rows.map((c) => {
          const v = c.fuels[fuel];
          const pct = hi === lo ? 100 : 30 + ((v.avg - lo) / (hi - lo)) * 70;
          return (
            <div key={c.id} className={`bar-row ${c.id === nearestCity?.id ? 'me' : ''}`}>
              <div className="bar-label"><b>{c.name}</b><span>{c.state}</span></div>
              <div className="bar-track"><div className="bar" style={{ width: `${pct}%` }} /></div>
              <div className="bar-value">{rupee(v.avg)}<small>/{f.unit}</small></div>
            </div>
          );
        })}
      </div>
      <p className="fine">Averages of the latest price at every pump we track in each city. Demo data — not official prices.</p>
    </div>
  );
}
