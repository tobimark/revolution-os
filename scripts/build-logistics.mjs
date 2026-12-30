import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
// Keep esbuild's temporary files in the workspace. Some Windows installations
// deny removal in the user's system Temp directory, even when compilation works.
const temporary = join(root, '.build-tmp', 'logistics');
mkdirSync(temporary, { recursive: true });
const env = { ...process.env, TEMP: temporary, TMP: temporary, TMPDIR: temporary };
for (const args of [
  ['node_modules/typescript/bin/tsc', '--noEmit', '-p', 'tsconfig.json'],
  ['node_modules/vite/bin/vite.js', 'build', '--config', process.argv.includes('--legacy') ? 'vite.logistics.config.ts' : 'vite.config.ts'],
]) {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
  if (result.error) { console.error(result.error.message); process.exit(1); }
  if (result.status !== 0) process.exit(result.status ?? 1);
}
