import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';

function Recenter({ center, radius }) {
  const map = useMap();
  useEffect(() => {
    const zoom = radius <= 3 ? 14 : radius <= 5 ? 13 : radius <= 8 ? 12 : radius <= 15 ? 11 : 10;
    map.setView([center.lat, center.lng], zoom);
  }, [center.lat, center.lng, radius, map]);
  return null;
}

// Prices within an Indian city differ by paise, not rupees, so colour by absolute
// gap from the cheapest pump rather than by position in the (tiny) range.
function tier(price, min) {
  if (price == null || min == null) return 'na';
  const gap = price - min;
  return gap <= 0.05 ? 'low' : gap < 1 ? 'mid' : 'high';
}

const PINNED = 15;

export default function StationMap({ center, stations, fuel, min, onOpen, radius }) {
  const you = useMemo(() => L.divIcon({ className: 'you-pin', html: '<span></span>', iconSize: [18, 18] }), []);
  // Whatever the list order, always pin the cheapest pumps.
  const topIds = useMemo(() => new Set([...stations].filter((s) => s.prices[fuel])
    .sort((a, b) => a.prices[fuel].price - b.prices[fuel].price).slice(0, PINNED).map((s) => s.id)), [stations, fuel]);
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={12} className="map" scrollWheelZoom>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Recenter center={center} radius={radius} />
      <Circle center={[center.lat, center.lng]} radius={radius * 1000} pathOptions={{ color: '#0f6e62', weight: 1, fillOpacity: 0.04 }} />
      <Marker position={[center.lat, center.lng]} icon={you} />
      {stations.map((s, i) => {
        const price = s.prices[fuel]?.price;
        const label = `${s.name}${price != null ? ` · ₹${price.toFixed(2)}` : ''}`;
        // Full price pins only for the cheapest few; the rest are dots so dense areas stay readable.
        const pinned = topIds.has(s.id) || (topIds.size === 0 && i < PINNED);
        const icon = pinned
          ? L.divIcon({ className: 'price-pin', html: `<span class="pin t-${tier(price, min)}">${price != null ? `₹${price.toFixed(2)}` : '—'}</span>`, iconSize: [70, 26], iconAnchor: [35, 26] })
          : L.divIcon({ className: 'dot-pin', html: `<span class="dot t-${tier(price, min)}"></span>`, iconSize: [12, 12], iconAnchor: [6, 6] });
        return <Marker key={s.id} position={[s.lat, s.lng]} icon={icon} title={label} zIndexOffset={pinned ? 1000 - i : 0} eventHandlers={{ click: () => onOpen(s.id) }} />;
      })}
    </MapContainer>
  );
}
