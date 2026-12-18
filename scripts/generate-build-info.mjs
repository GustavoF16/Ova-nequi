// Genera src/environments/build-info.ts con la versión y el commit del build.
// Se ejecuta automáticamente antes de build, test, lint y start (npm pre*).
//
// Fuentes, en orden de prioridad para el commit:
//   1. Variables del CI (GIT_COMMIT de Jenkins, GITHUB_SHA de GitHub Actions).
//   2. git rev-parse en el checkout local.
//   3. 'desconocido' si no hay repositorio disponible (por ejemplo, dentro de Docker).

import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const git = args => {
  try {
    return execSync(`git ${args}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

const env = process.env;
const commit = (env.GIT_COMMIT || env.GITHUB_SHA || git('rev-parse HEAD') || 'desconocido').slice(0, 40);
const branch = env.GIT_BRANCH || env.GITHUB_REF_NAME || git('rev-parse --abbrev-ref HEAD') || 'desconocida';

const content = [
  '// Archivo generado por scripts/generate-build-info.mjs. No editar a mano.',
  'export const BUILD_INFO = {',
  `  appVersion: '${pkg.version}',`,
  `  gitCommit: '${commit}',`,
  `  gitBranch: '${branch}',`,
  `  buildDate: '${new Date().toISOString()}'`,
  '} as const;',
  ''
].join('\n');

mkdirSync(join(root, 'src', 'environments'), { recursive: true });
writeFileSync(join(root, 'src', 'environments', 'build-info.ts'), content);
console.log(`build-info: version ${pkg.version}, commit ${commit.slice(0, 7)}, rama ${branch}`);
