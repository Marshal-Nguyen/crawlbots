import { spawn } from 'node:child_process';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const targetUrl = process.env.CRH_TUNNEL_TARGET || 'http://127.0.0.1:3333';
const markerPath = resolve(process.cwd(), '.crh/tunnel-origin');

mkdirSync(resolve(process.cwd(), '.crh'), { recursive: true, mode: 0o700 });

const child = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', targetUrl], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let recorded = false;
const handleChunk = (chunk) => {
  const text = chunk.toString('utf8');
  process.stderr.write(text);
  if (!recorded) {
    const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    if (match) {
      recorded = true;
      writeFileSync(markerPath, `${match[0]}\n`, { mode: 0o600 });
      console.log(`\n[CRH Tunnel Ready] Public HTTPS URL: ${match[0]}`);
      console.log(`[CRH Tunnel Ready] Allowed origin written to ${markerPath}\n`);
    }
  }
};

child.stdout.on('data', handleChunk);
child.stderr.on('data', handleChunk);

const cleanup = () => {
  try {
    unlinkSync(markerPath);
  } catch {
    // Ignore if already removed
  }
  child.kill('SIGTERM');
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
child.on('exit', (code) => {
  try {
    unlinkSync(markerPath);
  } catch {
    // Ignore
  }
  process.exit(code ?? 0);
});
