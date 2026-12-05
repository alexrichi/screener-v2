import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

// electron-builder's dir target clears its own output directory (and fails when
// an Explorer/terminal handle keeps that directory busy). Build into a staging
// directory, then replace only the contents of release/win-unpacked. The
// directory itself is never removed, so a handle on it cannot block the pack.
const root = process.cwd();
const staging = path.join(root, 'release', '.staging');
const target = path.join(root, 'release', 'win-unpacked');

rmSync(staging, { recursive: true, force: true });
execSync(
  'npx electron-builder --win dir --config.directories.output=release/.staging',
  { cwd: root, stdio: 'inherit' },
);

mkdirSync(target, { recursive: true });
for (const entry of readdirSync(target)) {
  rmSync(path.join(target, entry), { recursive: true, force: true });
}
cpSync(path.join(staging, 'win-unpacked'), target, { recursive: true });
rmSync(staging, { recursive: true, force: true });
