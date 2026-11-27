import { useEffect, useRef, useState } from 'react';
import { api, rupee, timeAgo, QUEUE_LABEL, STATUS_LABEL, QUALITY_LABEL } from '../api.js';
import { BrandBadge } from './StationCard.jsx';
import Sparkline from './Sparkline.jsx';

export default function StationDetail({ id, meta, fuel, nickname, setNickname, setToast, onClose, onChanged }) {
  const [s, setS] = useState(null);
  const [reportFuel, setReportFuel] = useState(fuel);
  const [price, setPrice] = useState('');
  const [nick, setNick] = useState(nickname);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(null);

  const load = () => api.station(id).then((d) => {
    setS(d);
    if (!d.fuels.includes(reportFuel)) setReportFuel(d.fuels[0]);
  }).catch((e) => { setToast({ type: 'error', text: e.message }); onClose(); });

  useEffect(() => { load(); closeRef.current?.focus(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const who = () => {
    const n = (nickname || nick).trim();
    if (!n) { setToast({ type: 'error', text: 'Add a nickname first so you can earn points' }); return null; }
    if (!nickname) setNickname(n);
    return n;
  };

  async function submit(fn, okText) {
    const reporter = who();
    if (!reporter) return;
    setBusy(true);
    try {
      const r = await fn(reporter);
      setToast({ type: 'ok', text: `${okText} · +${r.pointsEarned} points (total ${r.points})` });
      setPrice('');
      await load();
      onChanged();
    } catch (e) {
      setToast({ type: 'error', text: e.message });
    } finally { setBusy(false); }
  }

  const fuelLabel = (f) => meta.fuels.find((x) => x.id === f);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <aside className="sheet" role="dialog" aria-modal="true" aria-label={s?.name || 'Station'} onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="close" onClick={onClose} aria-label="Close">×</button>
        {!s ? <p className="muted">Loading…</p> : (
          <>
            <header className="sheet-head">
              <BrandBadge brand={s.brand} meta={meta} />
              <div>
                <h2>{s.name}</h2>
                <p className="muted">{s.address}, {s.state}</p>
              </div>
            </header>
            <div className="actions">
              <a className="btn primary" target="_blank" rel="noreferrer"
                href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`}>Directions</a>
              <button className="btn ghost" onClick={() => {
                const text = `${s.name}: ${s.fuels.map((f) => `${fuelLabel(f).label} ${rupee(s.prices[f]?.price)}`).join(', ')} — via FuelMitra`;
                if (navigator.share) navigator.share({ text, url: location.href }).catch(() => {});
                else navigator.clipboard?.writeText(text).then(() => setToast({ type: 'ok', text: 'Copied — paste it on WhatsApp' }));
              }}>Share</button>
            </div>

            {s.status && s.status.value !== 'open' && (
              <div className="alert">⚠ Reported <b>{STATUS_LABEL[s.status.value]}</b> {timeAgo(s.status.reported_at)} by {s.status.reporter}</div>
            )}

            <h3>Prices</h3>
            <div className="price-grid">
              {s.fuels.map((f) => {
                const p = s.prices[f];
                return (
                  <div key={f} className={`price-tile ${f === fuel ? 'focus' : ''}`}>
                    <span className="label">{fuelLabel(f).label}</span>
                    <span className="value">{rupee(p?.price)}<small>/{fuelLabel(f).unit}</small></span>
                    <span className="when">{!p ? 'No price yet. Be the first to report it' : p.confirmedAt ? `Confirmed ${timeAgo(p.confirmedAt)}` : `Official · ${timeAgo(p.at)}`}</span>
                  </div>
                );
              })}
            </div>

            {s.history[fuel]?.length > 1 && (
              <>
                <h3>{fuelLabel(fuel).label} · last 30 days</h3>
                <Sparkline points={s.history[fuel]} />
              </>
            )}

            <h3>Report the price you see</h3>
            {!nickname && (
              <input className="nick" placeholder="Your nickname (shown on the leaderboard)" value={nick} maxLength={32} onChange={(e) => setNick(e.target.value)} />
            )}
            <form className="report-price" onSubmit={(e) => { e.preventDefault(); submit((r) => api.reportPrice(s.id, { fuel: reportFuel, price: Number(price), reporter: r }), 'Price reported'); }}>
              <select value={reportFuel} onChange={(e) => setReportFuel(e.target.value)} aria-label="Fuel">
                {s.fuels.map((f) => <option key={f} value={f}>{fuelLabel(f).label}</option>)}
              </select>
              <div className="rupee-input"><span>₹</span>
                <input inputMode="decimal" required placeholder={s.prices[reportFuel]?.price?.toFixed(2)} value={price}
                  onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} aria-label="Price" />
              </div>
              <button className="btn primary" disabled={busy || !price}>Submit</button>
            </form>
            {s.prices[reportFuel] && (
              <button className="link" disabled={busy} onClick={() => submit((r) => api.reportPrice(s.id, { fuel: reportFuel, price: s.prices[reportFuel].price, reporter: r }), 'Price confirmed')}>
                ✓ Confirm {rupee(s.prices[reportFuel].price)} is still correct
              </button>
            )}

            {s.fuels.includes('cng') && (
              <>
                <h3>CNG queue right now {s.queue && <small className="muted">· {QUEUE_LABEL[s.queue.value]}, {timeAgo(s.queue.reported_at)}</small>}</h3>
                <div className="chips-row">
                  {meta.reportValues.queue.map((v) => (
                    <button key={v} className={`chip-btn q-${v}`} disabled={busy} onClick={() => submit((r) => api.report(s.id, { kind: 'queue', value: v, reporter: r }), 'Queue reported')}>{QUEUE_LABEL[v]}</button>
                  ))}
                </div>
              </>
            )}

            <h3>Is the pump working?</h3>
            <div className="chips-row">
              {meta.reportValues.status.map((v) => (
                <button key={v} className="chip-btn" disabled={busy} onClick={() => submit((r) => api.report(s.id, { kind: 'status', value: v, reporter: r }), 'Thanks for the update')}>{STATUS_LABEL[v]}</button>
              ))}
            </div>

            <h3>Fuel quality &amp; quantity {s.complaints > 0 && <small className="warn-text">· {s.complaints} complaint{s.complaints > 1 ? 's' : ''} in 30 days</small>}</h3>
            <div className="chips-row">
              {meta.reportValues.quality.map((v) => (
                <button key={v} className={`chip-btn ${v === 'good' ? '' : 'warnish'}`} disabled={busy} onClick={() => submit((r) => api.report(s.id, { kind: 'quality', value: v, reporter: r }), 'Report recorded')}>{QUALITY_LABEL[v]}</button>
              ))}
            </div>
            <p className="tip">Tip: always check the dispenser shows <b>0.00</b> before filling. For serious complaints, contact the oil company's customer care.</p>

            <h3>Amenities</h3>
            <div className="chips-row">
              {meta.amenities.filter((a) => s.amenities.includes(a.id)).map((a) => (
                <span key={a.id} className="chip yes">✓ {a.label}</span>
              ))}
              {s.amenities.length === 0 && <span className="muted">Nobody has listed amenities here yet.</span>}
            </div>

            {s.osmId && (
              <p className="fine">
                Location © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>.
                {' '}Wrong name or spot? <a href={`https://www.openstreetmap.org/${s.osmId}`} target="_blank" rel="noreferrer">Fix it on OpenStreetMap</a>.
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
