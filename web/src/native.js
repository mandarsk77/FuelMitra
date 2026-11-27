// Thin wrappers so the same code works on the website and inside the Android/iOS apps.
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Share } from '@capacitor/share';

export const isNative = Capacitor.isNativePlatform();

/** Resolves to { lat, lng }; rejects if permission is denied or no fix arrives. */
export async function getPosition() {
  if (isNative) {
    const perm = await Geolocation.requestPermissions({ permissions: ['location'] });
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') throw new Error('denied');
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  }
  if (!navigator.geolocation) throw new Error('unsupported');
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
    reject,
    { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 },
  ));
}

/** Returns 'shared', 'copied' or 'cancelled'. */
export async function shareText(text, url) {
  try {
    if (isNative) { await Share.share({ text, url }); return 'shared'; }
    if (navigator.share) { await navigator.share({ text, url }); return 'shared'; }
  } catch { return 'cancelled'; }
  await navigator.clipboard?.writeText(url ? `${text} ${url}` : text);
  return 'copied';
}
