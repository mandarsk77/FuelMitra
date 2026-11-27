// Starts the API and the web dev server together, on any OS (Windows included).
// The API seeds demo data only when no database exists yet, so imported
// OpenStreetMap pumps survive restarts. Use `npm run seed` to reset to demo data.
import { spawn } from 'node:child_process';

const win = process.platform === 'win32';
const npm = win ? 'npm.cmd' : 'npm';
const procs = [
  ['api', ['run', 'dev', '-w', 'server']],
  ['web', ['run', 'dev', '-w', 'web']],
].map(([name, args]) => {
  // Own process group (POSIX) so stopping also stops the servers npm launched.
  const p = spawn(npm, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: win, detached: !win });
  const tag = (stream, out) => stream.on('data', (d) => {
    for (const line of d.toString().split(/\r?\n/)) if (line.trim()) out.write(`[${name}] ${line}\n`);
  });
  tag(p.stdout, process.stdout);
  tag(p.stderr, process.stderr);
  p.on('exit', (code) => {
    console.log(`[${name}] exited${code ? ` with code ${code}` : ''}; stopping`);
    shutdown(code || 0);
  });
  return p;
});

let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  for (const p of procs) {
    if (p.exitCode !== null) continue;
    try {
      if (win) spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-p.pid, 'SIGTERM');
    } catch { /* already gone */ }
  }
  setTimeout(() => process.exit(code), 300);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
