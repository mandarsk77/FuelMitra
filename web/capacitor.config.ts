import type { CapacitorConfig } from '@capacitor/cli';
import { existsSync, readFileSync } from 'node:fs';

// The native app loads the built site from the phone itself, so API calls need a full
// server address. It's set in web/.env.app (VITE_API_URL), which `npm run build:app`
// bakes into the build; see README → Mobile apps.
// A plain-http address (a dev server on your Wi-Fi) needs cleartext traffic allowed;
// release builds must use https, which keeps cleartext off.
function readEnvApp(): Record<string, string> {
  if (!existsSync('.env.app')) return {};
  return Object.fromEntries(readFileSync('.env.app', 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
    .map((m) => [m![1], m![2].replace(/^["']|["']$/g, '')]));
}
const api = process.env.VITE_API_URL || readEnvApp().VITE_API_URL || '';
const devHttp = api.startsWith('http://');

const config: CapacitorConfig = {
  // The store ID is permanent once published: change it to a domain you own first.
  appId: 'com.fuelmitra.app',
  appName: 'FuelMitra',
  webDir: 'dist',
  server: devHttp ? { androidScheme: 'http', cleartext: true } : { androidScheme: 'https' },
  plugins: {
    SplashScreen: { launchShowDuration: 0 },
  },
};

export default config;
