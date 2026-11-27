import { useState } from 'react';
import { rupee } from '../api.js';

export default function Sparkline({ points }) {
  const [hover, setHover] = useState(null);
  const W = 320; const H = 80; const P = 6;
  const vals = points.map((p) => p.price);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(points.length - 1, 1);
  const y = (v) => H - P - ((v - lo) / span) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ');
  const cur = hover ?? points.length - 1;
  const first = vals[0]; const last = vals[vals.length - 1];
  const delta = last - first;

  return (
    <div className="spark">
      <div className="spark-head">
        <span>{points[cur].day}: <b>{rupee(points[cur].price)}</b></span>
        <span className={delta > 0 ? 'up' : delta < 0 ? 'down' : ''}>{delta === 0 ? 'No change' : `${delta > 0 ? '▲' : '▼'} ₹${Math.abs(delta).toFixed(2)} in 30 days`}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Price trend"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
          setHover(Math.min(points.length - 1, Math.max(0, i)));
        }}>
        <path d={`${d} L${x(points.length - 1)},${H} L${x(0)},${H} Z`} className="area" />
        <path d={d} className="line" />
        <circle cx={x(cur)} cy={y(points[cur].price)} r="3.5" className="dot" />
      </svg>
    </div>
  );
}
