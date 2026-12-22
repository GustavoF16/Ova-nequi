// Genera src/environments/supabase-env.ts con la base de datos Supabase del ambiente
// y la identidad del ambiente para el almacenamiento local (APP_ENV).
// Se ejecuta automáticamente antes de build, test, lint y start (npm pre*).
//
// Fuentes, en orden de prioridad:
//   1. Variables de entorno SUPABASE_URL y SUPABASE_ANON_KEY (las dos juntas).
//   2. Entrada de supabase/environments.json para el ambiente de OVA_ENVIRONMENT.
//   3. Entrada de main si el ambiente no está configurado todavía (con aviso).
//
// La clave anon/publishable es pública por diseño: viaja en el bundle que recibe
// el navegador y RLS protege las tablas. La clave secreta (service_role/secret) y
// la contraseña de la base no deben guardarse nunca en este repositorio.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = join(root, 'supabase', 'environments.json');

const normalizeName = name => {
  const raw = (name || '').trim().toLowerCase();
  if (raw === 'integration') return 'Integration';
  if (raw === 'laboratory') return 'Laboratory';
  return 'main';
};

const isConfigured = entry =>
  Boolean(entry) &&
  typeof entry.url === 'string' && entry.url.startsWith('https://') &&
  typeof entry.anonKey === 'string' && entry.anonKey.length > 0;

const config = JSON.parse(readFileSync(configPath, 'utf8'));
const requested = normalizeName(process.env.OVA_ENVIRONMENT || 'main');

let environment = requested;
let entry = config[requested];
if (!isConfigured(entry)) {
  if (requested !== 'main') {
    console.warn(`supabase-env: ${requested} todavía no está configurado en supabase/environments.json; se usa main (producción).`);
  }
  environment = 'main';
  entry = config.main;
}

const hasUrlOverride = Boolean(process.env.SUPABASE_URL);
const hasKeyOverride = Boolean(process.env.SUPABASE_ANON_KEY);
if (hasUrlOverride !== hasKeyOverride) {
  throw new Error('supabase-env: SUPABASE_URL y SUPABASE_ANON_KEY deben definirse juntas.');
}

const url = (process.env.SUPABASE_URL || entry.url || '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/rest\/v1$/, '');
const anonKey = (process.env.SUPABASE_ANON_KEY || entry.anonKey || '').trim();

if (!url.startsWith('https://')) {
  throw new Error(`supabase-env: URL de Supabase inválida para ${environment}: "${url}".`);
}
if (!anonKey) {
  throw new Error(`supabase-env: falta la clave anon/publishable de ${environment}.`);
}

// Namespace del almacenamiento local (SQLite, SecureStorage, localStorage e
// IndexedDB): cada ambiente tiene el suyo para que sus datos no se mezclen.
const namespace = String(entry.namespace || environment.toLowerCase()).trim().toLowerCase();
if (!/^[a-z0-9-]+$/.test(namespace)) {
  throw new Error(`supabase-env: namespace inválido para ${environment}: "${namespace}".`);
}
const keyPrefix = `ova-nequi:${namespace}:`;
const databaseName = `ova_nequi_db_${namespace}`;

const maskedKey = `${anonKey.slice(0, 16)}…${anonKey.slice(-4)}`;
const content = [
  '// Archivo generado por scripts/generate-supabase-env.mjs. No editar a mano.',
  'export const SUPABASE_ENV = {',
  `  apiUrl: ${JSON.stringify(`${url}/rest/v1`)},`,
  `  apiKey: ${JSON.stringify(anonKey)}`,
  '} as const;',
  '',
  '// Identidad del ambiente para separar el almacenamiento local.',
  'export const APP_ENV = {',
  `  name: ${JSON.stringify(environment)},`,
  `  keyPrefix: ${JSON.stringify(keyPrefix)},`,
  `  databaseName: ${JSON.stringify(databaseName)}`,
  '} as const;',
  ''
].join('\n');

mkdirSync(join(root, 'src', 'environments'), { recursive: true });
writeFileSync(join(root, 'src', 'environments', 'supabase-env.ts'), content);
console.log(`supabase-env: entorno ${environment} → ${url} (clave ${maskedKey}, prefijo local ${keyPrefix})`);
