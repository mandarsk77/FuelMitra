import { useEffect, useState } from 'react';
import { api } from '../api.js';

const PRESETS = [
  { label: 'Scooter', fuel: 'petrol', mileage: 45 },
  { label: 'Hatchback', fuel: 'petrol', mileage: 18 },
  { label: 'CNG car', fuel: 'cng', mileage: 25 },
  { label: 'Diesel SUV', fuel: 'diesel', mileage: 14 },
  { label: 'EV car', fuel: 'ev', mileage: 7 },
];

export default function TripCalc({ meta, fuel, setFuel, nearestCity }) {
  const [distance, setDistance] = useState(250);
  const [mileage, setMileage] = useState(18);
  const [price, setPrice] = useState('');
  const [people, setPeople] = useState(1);
  const [round, setRound] = useState(true);
  const [tolls, setTolls] = useState(0);

  useEffect(() => {
    api.cities().then((d) => {
      const c = d.cities.find((x) => x.id === nearestCity?.id) || d.cities[0];
      const avg = c?.fuels[fuel]?.avg;
      if (avg) setPrice(avg.toFixed(2));
    }).catch(() => {});
  }, [fuel, nearestCity]);

  const f = meta.fuels.find((x) => x.id === fuel);
  const km = distance * (round ? 2 : 1);
  const units = mileage > 0 ? km / mileage : 0;
  const fuelCost = units * (Number(price) || 0);
  const total = fuelCost + Number(tolls || 0) * (round ? 2 : 1);

  return (
    <div className="page narrow">
      <h1>Trip cost calculator</h1>
      <p className="lede">Plan a road trip or split a cab — uses today's average {f.label.toLowerCase()} price in {nearestCity?.name}.</p>
      <div className="chips-row">
        {PRESETS.map((p) => (
          <button key={p.label} className={`chip-btn ${fuel === p.fuel && mileage === p.mileage ? 'sel' : ''}`} onClick={() => { setFuel(p.fuel); setMileage(p.mileage); }}>{p.label}</button>
        ))}
      </div>
      <div className="form-grid">
        <label>One-way distance (km)<input type="number" min="1" value={distance} onChange={(e) => setDistance(Number(e.target.value))} /></label>
        <label>Mileage (km per {f.unit})<input type="number" min="1" step="0.5" value={mileage} onChange={(e) => setMileage(Number(e.target.value))} /></label>
        <label>{f.label} price (₹/{f.unit})<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} /></label>
        <label>Tolls one way (₹)<input type="number" min="0" value={tolls} onChange={(e) => setTolls(Number(e.target.value))} /></label>
        <label>Travellers<input type="number" min="1" max="20" value={people} onChange={(e) => setPeople(Math.max(1, Number(e.target.value)))} /></label>
        <label className="check"><input type="checkbox" checked={round} onChange={(e) => setRound(e.target.checked)} /> Round trip</label>
      </div>
      <div className="result">
        <div><span>Total cost</span><b>₹{total.toFixed(0)}</b></div>
        <div><span>{f.label} needed</span><b>{units.toFixed(1)} {f.unit}</b></div>
        <div><span>Per person</span><b>₹{(total / people).toFixed(0)}</b></div>
        <div><span>Per km</span><b>₹{km ? (total / km).toFixed(2) : '0'}</b></div>
      </div>
    </div>
  );
}
