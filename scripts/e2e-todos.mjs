#!/usr/bin/env node
// Orquestador de la batería E2E completa.
//
// Corre, en este orden y de forma secuencial (nunca en paralelo, comparten
// cuenta E2E):
//   - por cada navegador (chrome, edge, firefox):
//       e2e-web-smoke.mjs, e2e-auth-offline.mjs, e2e-auth-password.mjs
//   - e2e-apk-smoke.mjs en el emulador (si hay dispositivo)
//
// Guarda el log de CADA corrida (éxito o fallo) y un resumen.json en
// /tmp/ova-nequi-e2e-todos-<fecha>/, y termina con RESULTADO: OK o FALLOS (n).
//
// Uso (igual que los suites: las credenciales se cargan antes):
//   set -a; source ~/.config/ova-e2e-credentials.env; set +a
//   E2E_ENVIRONMENT=Integration node scripts/e2e-todos.mjs
//   node scripts/e2e-todos.mjs --sin-apk
//   node scripts/e2e-todos.mjs --navegadores chrome,firefox
//
// Por defecto los navegadores se ven en pantalla; E2E_HEADLESS=1 los oculta.

import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NAVEGADORES_E2E, traerEmuladorAlFrente } from './lib/e2e-browser.mjs';

const argv = process.argv.slice(2);
const valorDe = (nombre) => {
  const i = argv.indexOf(`--${nombre}`);
  return i === -1 ? undefined : argv[i + 1];
};
const sinApk = argv.includes('--sin-apk');
const navegadores = (valorDe('navegadores') ?? NAVEGADORES_E2E.join(','))
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean);
for (const navegador of navegadores) {
  if (!NAVEGADORES_E2E.includes(navegador)) {
    console.error(`Navegador no soportado: ${navegador} (usa ${NAVEGADORES_E2E.join(', ')})`);
    process.exit(1);
  }
}

const carpeta = join(tmpdir(), `ova-nequi-e2e-todos-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(carpeta, { recursive: true });

const corridas = [];
const correr = (etiqueta, script, extraEnv = {}) => {
  const archivo = join(carpeta, `${etiqueta}.log`);
  const inicio = Date.now();
  console.log(`\n▶ ${etiqueta}  (log: ${archivo})`);
  // La salida va directo al archivo (los logs de la APK superan 1 MB y el
  // buffer en memoria de spawnSync mataría el proceso).
  const fd = openSync(archivo, 'w');
  let resultado;
  try {
    resultado = spawnSync(process.execPath, [script], {
      stdio: ['ignore', fd, fd],
      env: { ...process.env, ...extraEnv },
      timeout: 60 * 60 * 1000
    });
  } finally {
    closeSync(fd);
  }
  const ok = resultado.status === 0;
  const salida = readFileSync(archivo, 'utf8');
  const ultima = (salida.match(/RESULTADO: .*/g) ?? []).at(-1) ?? `(sin RESULTADO, exit ${resultado.status})`;
  corridas.push({ etiqueta, ok, exit: resultado.status, ms: Date.now() - inicio, log: archivo, resultado: ultima });
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${etiqueta} → ${ultima}  (${Math.round((Date.now() - inicio) / 1000)} s)`);
};

const SUITES_WEB = [
  ['web-smoke', 'scripts/e2e-web-smoke.mjs'],
  ['auth-offline', 'scripts/e2e-auth-offline.mjs'],
  ['auth-password', 'scripts/e2e-auth-password.mjs']
];

for (const navegador of navegadores) {
  for (const [nombre, script] of SUITES_WEB) {
    correr(`${nombre}-${navegador}`, script, { E2E_BROWSER: navegador });
  }
}

if (!sinApk) {
  traerEmuladorAlFrente();
  correr('apk-emulador', 'scripts/e2e-apk-smoke.mjs');
}

writeFileSync(join(carpeta, 'resumen.json'), JSON.stringify({ fecha: new Date().toISOString(), corridas }, null, 2));
const fallos = corridas.filter((c) => !c.ok);

console.log('\n══════ RESUMEN ══════');
for (const c of corridas) {
  console.log(`${c.ok ? 'OK   ' : 'FALLO'} ${c.etiqueta.padEnd(26)} ${c.resultado}  [${c.log}]`);
}
console.log(`\nResumen JSON: ${join(carpeta, 'resumen.json')}`);
console.log(fallos.length === 0 ? 'RESULTADO: OK' : `RESULTADO: FALLOS (${fallos.length})`);
process.exitCode = fallos.length === 0 ? 0 : 1;
