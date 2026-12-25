import { existsSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const envPath = path.join(rootDir, '.env');
if (!existsSync(envPath) && existsSync(path.join(rootDir, '.env.example'))) {
  copyFileSync(path.join(rootDir, '.env.example'), envPath);
}
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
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

run(process.execPath, [prismaCli, 'generate']);
run(process.execPath, [prismaCli, 'db', 'push', '--skip-generate']);
run(process.execPath, [
  '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
  path.join(rootDir, 'prisma', 'seed.ts'),
]);
