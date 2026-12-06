import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

// Build the installer in a staging output, then copy the release artifacts into
// release/ without deleting its win-unpacked folder. electron-builder's own
// cleanup fails when a handle keeps that folder busy.
const root = process.cwd();
const staging = path.join(root, 'release', '.staging-dist');
const target = path.join(root, 'release');

rmSync(staging, { recursive: true, force: true });
execSync(
  'npx electron-builder --win nsis --publish never --config.directories.output=release/.staging-dist',
  { cwd: root, stdio: 'inherit' },
);

mkdirSync(target, { recursive: true });
for (const entry of readdirSync(staging)) {
  if (!entry.endsWith('.exe') && !entry.endsWith('.blockmap') && entry !== 'latest.yml') {
    continue;
  }
  const destination = path.join(target, entry);
  rmSync(destination, { recursive: true, force: true });
  copyFileSync(path.join(staging, entry), destination);
}
rmSync(staging, { recursive: true, force: true });
