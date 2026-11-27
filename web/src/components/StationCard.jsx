import { rupee, timeAgo, QUEUE_LABEL, STATUS_LABEL } from '../api.js';

export function BrandBadge({ brand, meta }) {
  const b = meta.brands.find((x) => x.id === brand);
  return <span className="brand-badge" style={{ '--c': b?.color }} title={b?.name}>{b?.id === 'cgd' ? 'CNG' : b?.id === 'other' ? '⛽' : (b?.name || brand).split(/[\s-]+/).filter((w) => /^\p{L}/u.test(w)).map((w) => w[0]).join('').slice(0, 3)}</span>;
}

// Imported pumps without OSM address tags get a placeholder like "New Delhi area"; don't repeat it.
const hasStreetAddress = (s) => s.address && s.address.includes(',') && !/ area$/.test(s.address) && !s.name.includes(s.address.split(',')[0]);

export default function StationCard({ s, fuel, meta, cheapest, onOpen }) {
  const p = s.prices[fuel];
  const down = s.status && s.status.value !== 'open';
  return (
    <button className={`station-card ${down ? 'down' : ''}`} onClick={onOpen}>
      <BrandBadge brand={s.brand} meta={meta} />
      <div className="info">
        <div className="name">{s.name}</div>
        {hasStreetAddress(s) && <div className="addr">{s.address}</div>}
        <div className="sub">
          {s.distanceKm != null && <span>{s.distanceKm.toFixed(1)} km</span>}
          {s.amenities.includes('upi') && <span className="chip">UPI</span>}
          {s.amenities.includes('open24') && <span className="chip">24×7</span>}
          {fuel === 'cng' && s.queue && <span className={`chip q-${s.queue.value}`}>{QUEUE_LABEL[s.queue.value].split(' (')[0]}</span>}
          {down && <span className="chip warn">{STATUS_LABEL[s.status.value]}</span>}
          {s.complaints > 0 && <span className="chip warn" title="Recent quality complaints">⚠ {s.complaints}</span>}
        </div>
      </div>
      <div className="price">
        <div className={`amount ${cheapest ? 'best' : ''}`}>{rupee(p?.price)}</div>
        <div className="when">{!p ? 'report price' : p.confirmedAt ? `✓ ${timeAgo(p.confirmedAt)}` : 'official'}</div>
      </div>
    </button>
  );
}
