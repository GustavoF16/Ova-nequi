// Captura sanitizada de respuestas reales de Supabase Auth (C1, 5.7, P1).
//
// Uso:
//   node scripts/auth-probe-capture.mjs --project Integration            # solo muestra el plan
//   node scripts/auth-probe-capture.mjs --project Integration --run      # ejecuta los casos
//
// Casos: signUp nuevo/existente, signIn correcto/incorrecto/inexistente,
// updateUser con/sin sesión, idempotencia, 1–2 intentos de rate-limit.
// Salida (sanitizada, P1–P8): evidencias/auth-responses-<env>.json +
// evidencias/auth-error-codes.md. La clave anon completa y las contraseñas
// NUNCA se escriben.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { sanitizarObjeto, camposPermitidos, verificarSinSecretos, construirCapturaSanitizada } from './lib/auth-sanitize.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environments = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));

const args = process.argv.slice(2);
const project = args.includes('--project') ? args[args.indexOf('--project') + 1] : 'Integration';
const run = args.includes('--run');
const emailArg = args.includes('--email') ? args[args.indexOf('--email') + 1] : null;

if (!environments[project]) {
  console.error(`Proyecto desconocido: ${project}. Disponibles: ${Object.keys(environments).join(', ')}`);
  process.exit(1);
}

const env = environments[project];
const stamp = Date.now();
const testEmail = emailArg || `e2e.${stamp}@example.com`;
const testPassword = 'Clave1234';
const testPasswordWrong = 'ClaveIncorrecta9';

const casos = [
  { id: 'signup-nuevo', descripcion: 'signUp con email nuevo' },
  { id: 'signup-existente', descripcion: 'signUp con email ya registrado (idempotencia)' },
  { id: 'signin-correcto', descripcion: 'signIn con contraseña correcta' },
  { id: 'signin-incorrecto', descripcion: 'signIn con contraseña incorrecta' },
  { id: 'signin-inexistente', descripcion: 'signIn con email inexistente' },
  { id: 'updateUser-con-sesion', descripcion: 'updateUser con sesión activa' },
  { id: 'updateUser-sin-sesion', descripcion: 'updateUser sin sesión' },
  { id: 'idempotencia-signup', descripcion: 'signUp repetido (no debe duplicar)' },
  { id: 'rate-limit-1', descripcion: 'intento adicional (rate-limit)' },
  { id: 'rate-limit-2', descripcion: 'intento adicional (rate-limit)' }
];

console.log(`Proyecto: ${project} (${env.url})`);
console.log(`Email de prueba: ${testEmail}`);
console.log(`Casos: ${casos.length}`);
console.log('\nPlan:');
for (const c of casos) console.log(`  - ${c.id}: ${c.descripcion}`);

if (!run) {
  console.log('\nModo plan (sin ejecutar). Añade --run para ejecutar los casos controlados.');
  console.log('ADVERTENCIA: --run crea usuarios e2e.*@example.com en el proyecto (limpieza manual = hallazgo F).');
  process.exit(0);
}

const secretos = [testPassword, testPasswordWrong, env.anonKey];

async function capturar(casoId, fn) {
  const inicio = Date.now();
  let observado;
  try {
    observado = await fn();
  } catch (error) {
    observado = { status: null, error: { message: error?.message ?? String(error) } };
  }
  const duracion = Date.now() - inicio;
  return {
    caso: casoId,
    duracionMs: duracion,
    observado: sanitizarObjeto(observado, secretos),
    campos: camposPermitidos(observado ?? {})
  };
}

async function main() {
  const client = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const capturas = [];

  // 1. signUp nuevo
  capturas.push(await capturar('signup-nuevo', async () => {
    const { data, error } = await client.auth.signUp({ email: testEmail, password: testPassword });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 2. signUp existente
  capturas.push(await capturar('signup-existente', async () => {
    const { data, error } = await client.auth.signUp({ email: testEmail, password: testPassword });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 3. signIn correcto
  let sessionActiva = null;
  capturas.push(await capturar('signin-correcto', async () => {
    const { data, error } = await client.auth.signInWithPassword({ email: testEmail, password: testPassword });
    if (!error && data?.session) sessionActiva = data.session;
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 4. signIn incorrecto
  capturas.push(await capturar('signin-incorrecto', async () => {
    const { data, error } = await client.auth.signInWithPassword({ email: testEmail, password: testPasswordWrong });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 5. signIn inexistente
  capturas.push(await capturar('signin-inexistente', async () => {
    const { data, error } = await client.auth.signInWithPassword({ email: `noexiste.${stamp}@example.com`, password: testPassword });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 6. updateUser con sesión
  capturas.push(await capturar('updateUser-con-sesion', async () => {
    if (!sessionActiva) return { status: 400, error_code: 'no-session', message: 'sin sesión previa', category: 'precondicion' };
    const c2 = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    await c2.auth.setSession({ access_token: sessionActiva.access_token, refresh_token: sessionActiva.refresh_token });
    const { data, error } = await c2.auth.updateUser({ password: 'NuevaClave9' });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 7. updateUser sin sesión
  capturas.push(await capturar('updateUser-sin-sesion', async () => {
    const c2 = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await c2.auth.updateUser({ password: 'NuevaClave9' });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 8. idempotencia signUp repetido
  capturas.push(await capturar('idempotencia-signup', async () => {
    const { data, error } = await client.auth.signUp({ email: testEmail, password: testPassword });
    return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
  }));

  // 9–10. rate-limit attempts
  for (const id of ['rate-limit-1', 'rate-limit-2']) {
    capturas.push(await capturar(id, async () => {
      const { data, error } = await client.auth.signInWithPassword({ email: testEmail, password: testPasswordWrong });
      return { status: error ? 400 : 200, error_code: error?.code ?? null, message: error?.message ?? null, user_id: data?.user?.id ?? null, category: error ? 'error' : 'ok' };
    }));
  }

  // Sanitizar cada captura (defensa en profundidad) y verificar P8.
  const sanitizadas = capturas.map((c) => {
    const captura = construirCapturaSanitizada({
      caso: c.caso,
      esperado: 'ver C1',
      observado: c,
      secretos
    });
    return captura;
  });

  const evidenciasDir = join(repoRoot, 'evidencias');
  mkdirSync(evidenciasDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonPath = join(evidenciasDir, `auth-responses-${project.toLowerCase()}.json`);
  const mdPath = join(evidenciasDir, 'auth-error-codes.md');

  const payload = { proyecto: project, fecha: new Date().toISOString(), emailPrueba: testEmail, casos: sanitizadas };
  const serializado = JSON.stringify(payload, null, 2);
  const verificacion = verificarSinSecretos(serializado, { password: testPassword, anonKey: env.anonKey });
  if (!verificacion.ok) {
    console.error('P8 FALLÓ — no se escribe evidencia:', verificacion.hallazgos);
    process.exit(2);
  }

  writeFileSync(jsonPath, serializado);
  // Markdown resumen (solo códigos/categorías, sin secretos).
  const md = [
    `# Códigos de error observados — ${project}`,
    '',
    `Fecha: ${new Date().toISOString()}`,
    `Email de prueba: ${testEmail}`,
    '',
    '| Caso | Status | error_code | Categoría |',
    '|---|---|---|---|',
    ...sanitizadas.map((c) => `| ${c.caso} | ${c.observado?.status ?? ''} | ${c.observado?.error_code ?? ''} | ${c.observado?.category ?? ''} |`),
    '',
    '> Evidencia sanitizada (P1–P8). La contraseña y la clave anon completa no se registran.'
  ].join('\n');
  writeFileSync(mdPath, md);

  console.log(`\nEvidencia JSON: ${jsonPath}`);
  console.log(`Evidencia MD:   ${mdPath}`);
  console.log('Casos capturados:', sanitizadas.length);
}

main().catch((error) => {
  console.error('Error fatal:', error?.message ?? error);
  process.exit(1);
});
