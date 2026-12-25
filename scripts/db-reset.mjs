import { existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

if (existsSync(path.join(rootDir, '.env'))) {
  process.loadEnvFile(path.join(rootDir, '.env'));
}

for (const file of [
  'dev.db',
  'dev.db-journal',
  'dev.db-wal',
  'dev.db-shm',
]) {
  rmSync(path.join(rootDir, 'prisma', file), { force: true });
}

const prismaCli = path.join(rootDir, 'node_modules', 'prisma', 'build', 'index.js');

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run(process.execPath, [prismaCli, 'db', 'push', '--skip-generate']);
run(process.execPath, [
  '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
  path.join(rootDir, 'prisma', 'seed.ts'),
]);
