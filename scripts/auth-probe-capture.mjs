// Captura sanitizada de respuestas reales de Supabase Auth (C1, 5.7, P1) en
// DOS ETAPAS independientes.
//
// Uso:
//   node scripts/auth-probe-capture.mjs --project Integration --etapa A          # plan Etapa A
//   node scripts/auth-probe-capture.mjs --project Integration --etapa A --run    # REGISTRO
//   node scripts/auth-probe-capture.mjs --project Integration --etapa B --run    # AUTENTICACION
// Con --run exige OVA_E2E_PASSWORD_<PROYECTO> en el entorno (contraseña
// vigente; solo se nombra la variable, nunca se imprime su valor).
//
// RESTRICCIÓN: ejecución EXCLUSIVAMENTE en Integration
// (veuiarvqulhtufdedbay.supabase.co). `--project Integration` y `--etapa A|B`
// son obligatorios; Laboratory y main se rechazan. Usa la cuenta Gmail E2E de
// Integration (CUENTAS_E2E en auth-probe-guards.mjs; --email solo se acepta si
// coincide).
//
// ETAPA A — REGISTRO:
//   · registra la cuenta en evidencias/e2e-auth-users-pending-cleanup.json ANTES
//     del signUp; ejecuta solo el signUp inicial (los signUp repetidos
//     signup-existente/idempotencia-signup solo si la cuenta nueva quedó
//     utilizable: con Confirm email ON se omiten); guarda la evidencia
//     sanitizada y se detiene para confirmar el correo desde Gmail.
//
// ETAPA B — AUTENTICACIÓN (NO repite signUp):
//   · signin-correcto comprueba la precondición (correo confirmado + contraseña
//     válida = sesión disponible); si no hay sesión se detiene con evidencia.
//     Si la cuenta quedó en la temporal de una corrida interrumpida, la
//     restaura antes de medir (auto-recuperación).
//   · si hay sesión: signin-incorrecto, signin-inexistente, updateUser con
//     sesión (y restauración INMEDIATA de la contraseña vigente), updateUser
//     sin sesión y rate-limit (2.º intento solo si el 1.º no indicó límite).
//
// CONTRASEÑAS: la vigente se lee SOLO de la variable de entorno
// OVA_E2E_PASSWORD_<PROYECTO> (nunca del repo ni de constantes); la temporal
// y la errónea se derivan de ella con PBKDF2 (lib/e2e-accounts.mjs). Ninguna
// se imprime ni se escribe en evidencias.
//
// El catálogo conserva los 10 escenarios del diseño v10; en cada etapa la
// evidencia incluye los 10 (los no ejecutados quedan como `omitido`).
// Salida (sanitizada, P1–P8): evidencias/auth-responses-integration-etapa-<a|b>.json +
// evidencias/auth-error-codes-etapa-<a|b>.md (+ registro de limpieza en Etapa A).
// La clave anon completa y TODAS las contraseñas NUNCA se escriben.
//
// El flujo vivido en scripts/lib/auth-probe-flow.mjs para poder simularlo
// localmente sin red (scripts/simulate-auth-probe.mjs).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { TIPO_SECRETO } from './lib/auth-sanitize.mjs';
import {
  resolverProyectoCaptura,
  validarProyectoRef,
  resolverEmailCaptura,
  resolverEtapaCaptura
} from './lib/auth-probe-guards.mjs';
import { resolverPasswordE2E, derivarContrasenasCaptura } from './lib/e2e-accounts.mjs';
import {
  CASOS_C1,
  ETAPAS_C1,
  crearGuardadorRegistroLimpieza,
  ejecutarCapturaC1
} from './lib/auth-probe-flow.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environments = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));

const args = process.argv.slice(2);
const run = args.includes('--run');
const emailArg = args.includes('--email') ? args[args.indexOf('--email') + 1] : null;

let project;
try {
  project = resolverProyectoCaptura(args);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

if (!environments[project]) {
  console.error(`Proyecto no configurado en supabase/environments.json: ${project}`);
  process.exit(1);
}

const env = environments[project];
try {
  // No basta el nombre: la URL debe ser exactamente veuiarvqulhtufdedbay.supabase.co
  validarProyectoRef(project, env.url);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

let testEmail;
try {
  testEmail = resolverEmailCaptura(project, emailArg);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

let etapa;
try {
  etapa = resolverEtapaCaptura(args);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

console.log(`Proyecto: ${project} (${env.url})`);
console.log(`Email de prueba: ${testEmail}`);
console.log(`Etapa: ${etapa} (${ETAPAS_C1[etapa]})`);
console.log(`Catálogo C1 (${CASOS_C1.length} escenarios del diseño v10):`);
for (const caso of CASOS_C1) {
  console.log(`  - ${caso.id} [Etapa ${caso.etapa}]: ${caso.descripcion}`);
}

if (!run) {
  console.log('\nModo plan (sin ejecutar). Añade --run para ejecutar la etapa.');
  if (etapa === 'A') {
    console.log('Etapa A: registra la identidad y ejecuta solo el signUp inicial');
    console.log('(+ signup-existente/idempotencia-signup SOLO si la cuenta nueva quedó utilizable).');
    console.log(`ADVERTENCIA: --run usa la cuenta E2E de ${project} (${testEmail}) en Supabase Auth`);
    console.log('(limpieza manual = hallazgo F; la cuenta se registra en evidencias/e2e-auth-users-pending-cleanup.json).');
  } else {
    console.log('Etapa B: NO repite el signUp; verifica con signin-correcto que la cuenta tenga sesión');
    console.log('(correo confirmado + contraseña válida) antes de ejecutar los demás casos de autenticación.');
  }
  process.exit(0);
}

// Contraseñas de la corrida: la vigente SOLO desde el entorno (fuera del repo)
// y las auxiliares derivadas de ella con PBKDF2. No se imprimen.
let contrasenas;
try {
  const actual = resolverPasswordE2E(project);
  contrasenas = { actual, ...derivarContrasenasCaptura(actual) };
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// TODOS los secretos del caso, con su TIPO explícito (no se clasifica por prefijo):
// ambas contraseñas erróneas, la contraseña nueva y la clave anon (publishable o JWT).
const secretos = [
  { valor: contrasenas.actual, tipo: TIPO_SECRETO.PASSWORD },
  { valor: contrasenas.incorrecta, tipo: TIPO_SECRETO.PASSWORD },
  { valor: contrasenas.nueva, tipo: TIPO_SECRETO.PASSWORD },
  { valor: env.anonKey, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];

async function main() {
  const client = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const evidenciasDir = join(repoRoot, 'evidencias');
  mkdirSync(evidenciasDir, { recursive: true });
  const jsonPath = join(evidenciasDir, `auth-responses-${project.toLowerCase()}-etapa-${etapa.toLowerCase()}.json`);
  const mdPath = join(evidenciasDir, `auth-error-codes-etapa-${etapa.toLowerCase()}.md`);
  const limpiezaPath = join(evidenciasDir, 'e2e-auth-users-pending-cleanup.json');
  const guardarRegistroLimpieza = crearGuardadorRegistroLimpieza({ ruta: limpiezaPath, secretos });

  // Los 10 casos viven en auth-probe-flow.mjs (mismo flujo que la simulación local).
  const { payload, serializado, md } = await ejecutarCapturaC1({
    etapa,
    auth: client.auth,
    crearClienteAuth: () =>
      createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } }).auth,
    proyecto: project,
    email: testEmail,
    contrasenas,
    secretos,
    guardarRegistroLimpieza: etapa === 'A' ? guardarRegistroLimpieza : null,
    onLog: (mensaje) => console.log(mensaje)
  });

  writeFileSync(jsonPath, serializado);
  writeFileSync(mdPath, md);

  console.log(`\nEvidencia JSON: ${jsonPath}`);
  console.log(`Evidencia MD:   ${mdPath}`);
  if (etapa === 'A') {
    console.log(`Limpieza pendiente: ${limpiezaPath} (${testEmail})`);
  }
  console.log(`Casos en la evidencia: ${payload.casos.length} (catálogo completo; los no ejecutados en la Etapa ${etapa} quedan como omitidos)`);
}

main().catch((error) => {
  console.error(error?.message ?? error);
  process.exit(error?.exitCode ?? 1);
});
