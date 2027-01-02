// E2E web — cambio de contraseña y persistencia C2 (diseño A1 v10):
//   Precio: registro local de la cuenta E2E existente → RESTRINGIDO (W11/W12 base)
//            y login con la contraseña vigente → VINCULADA.
//   W8  timeout en updateUser → DESCONOCIDO con el hash local intacto.
//   W10 DESCONOCIDO + probe() → reconciliacion-verificada → IDLE.
//   W7  cambio normal P → P2 (remoto primero + hash local) y login con P2.
//   W7b restauración P2 → P (deja la cuenta con la contraseña original).
//   W9  LOCAL_PENDIENTE + PERSISTIDO + F5 → reintento automático → IDLE.
//   W18 estados C2 tras F5: EN_MEMORIA→PERDIDO; LOCAL_PENDIENTE+PERDIDO persiste;
//        REQUIERE_PROMPT persiste; DESCONOCIDO persiste.
//   W11 RESTRINGIDO sin sobrescribir (email remoto existente + contraseña local
//        errónea): no obtiene sesión remota.
//
// Uso:
//   $env:E2E_ENVIRONMENT = 'Integration'
//   $env:OVA_E2E_PASSWORD_INTEGRATION = '<contraseña vigente>'
//   node scripts/e2e-auth-password.mjs
//
// La contraseña temporal se deriva de la vigente (no está en Git) y se restaura
// al final. Requiere que el perfil local exista en este contexto nuevo (se crea
// registrando la cuenta E2E, cuya cuenta remota ya existe).
import { lanzarNavegador } from './lib/e2e-browser.mjs';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  CUENTAS_E2E,
  resolverPasswordE2E,
  vinculacionCompletaEnPerfil
} from './lib/e2e-accounts.mjs';
import { verificarEvidencias, TIPO_SECRETO } from './lib/auth-sanitize.mjs';
import { clasificarConsolaAbortos } from './lib/e2e-abort-console.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environmentsConfig = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));
const portsConfig = {};
for (const match of readFileSync(join(repoRoot, 'scripts', 'environment-ports.ps1'), 'utf8')
  .matchAll(/(main|Integration|Laboratory)\s*=\s*(\d+)/g)) {
  portsConfig[match[1]] = Number(match[2]);
}

const ambiente = process.env.E2E_ENVIRONMENT;
if (!ambiente || !environmentsConfig[ambiente]) {
  console.error('Indica el ambiente explícitamente: E2E_ENVIRONMENT=Integration|Laboratory|main');
  process.exit(1);
}

const environmentEntry = environmentsConfig[ambiente];
const baseUrl = process.env.E2E_BASE_URL || `http://${ambiente.toLowerCase()}.localhost:${portsConfig[ambiente]}`;
const expectedPrefix = process.env.E2E_STORAGE_PREFIX || `ova-nequi:${environmentEntry.namespace}:`;

const testEmail = CUENTAS_E2E[ambiente];
if (!testEmail) {
  console.error(`No hay cuenta E2E configurada para ${ambiente}`);
  process.exit(1);
}

let testPassword;
try {
  testPassword = resolverPasswordE2E(ambiente);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

// Contraseñas derivadas de la vigente (nunca escritas en Git ni en evidencias).
const testPasswordNueva = `${testPassword}X9`;
const testPasswordInvalida = `${testPassword}Z7`;

const secretosE2E = [
  { valor: testPassword, tipo: TIPO_SECRETO.PASSWORD },
  { valor: testPasswordNueva, tipo: TIPO_SECRETO.PASSWORD },
  { valor: testPasswordInvalida, tipo: TIPO_SECRETO.PASSWORD },
  { valor: environmentEntry.anonKey, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];

const headless = process.env.E2E_HEADLESS === '1';
const slowMo = Number(process.env.E2E_SLOWMO ?? (headless ? 0
  : (String(process.env.E2E_BROWSER).toLowerCase() === 'firefox' ? 800 : 250)));
const iso = () => new Date().toISOString();
const evidenceDir = join(tmpdir(), `ova-nequi-e2e-password-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(evidenceDir, { recursive: true });

const results = [];
let consoleErrors = [];
const consoleErrorEvents = [];
const pageErrors = [];
const failedRequests = [];
const httpErrors = [];
// Ruido esperado de esta corrida: SW bloqueado a propósito para permitir
// interceptar la petición de updateUser en W8.
const expectedConsole = [];
const expectedFailedRequests = [];
const requestsAbortadas = new Set();
const abortosUpdateUser = [];

const esRuidoSwBloqueado = text =>
  /Service Worker registration blocked by Playwright|No se pudo registrar el Service Worker|NG05604/.test(text);

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const { browser } = await lanzarNavegador({ headless, slowMo });
// serviceWorkers: 'block' permite interceptar la petición updateUser de W8 con
// page.route (con el SW de Angular activo, Playwright no la intercepta). Este
// script no prueba offline, por lo que no necesita el Service Worker.
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(20000);

page.on('console', message => {
  const type = message.type();
  const text = message.text();
  if (type === 'error') {
    if (esRuidoSwBloqueado(text)) {
      expectedConsole.push(`${text} @ ${iso()}`);
    } else {
      consoleErrorEvents.push({ text, url: message.location().url, at: Date.now() });
    }
  }
  const preview = text.length > 180 ? `${text.slice(0, 180)}…` : text;
  console.log(`  [consola:${type}] ${preview}`);
});
page.on('pageerror', error => pageErrors.push(`${error.message} @ ${iso()}`));
page.on('requestfailed', request => {
  const entrada = `${request.method()} ${request.url()} :: ${request.failure()?.errorText} @ ${iso()}`;
  if (requestsAbortadas.has(request)) {
    expectedFailedRequests.push(entrada);
  } else {
    failedRequests.push(entrada);
  }
});
page.on('response', response => {
  if (response.status() >= 400) {
    httpErrors.push(`${response.status()} ${response.request().method()} ${response.url()} @ ${iso()}`);
  }
});

const check = async (name, fn, pauseMs = 500) => {
  console.log(`\n▶ PASO: ${name}`);
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`  OK ${name}${detail ? ` :: ${detail}` : ''}`);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log(`  FAIL ${name} :: ${error.message}`);
  }
  try {
    if (page && !page.isClosed()) await page.waitForTimeout(pauseMs);
  } catch {
    // La página se cerró: no es relevante.
  }
};

const supabaseSessionKey = `sb-${new URL(environmentEntry.url).hostname.split('.')[0]}-auth-token`;
const claveEstado = `${expectedPrefix}passwordRemoteState:${testEmail}`;
const claveMaterial = `${expectedPrefix}passwordMaterial:${testEmail}`;
const clavePendiente = `${expectedPrefix}passwordPending:${testEmail}`;
const clavePerfil = `${expectedPrefix}user:${testEmail}`;

const readLocal = key => page.evaluate(k => localStorage.getItem(k), key);
const readJsonLocal = async key => {
  const raw = await readLocal(key);
  return raw ? JSON.parse(raw) : null;
};
const writeLocalStorage = (key, value) => page.evaluate(([k, v]) => {
  if (v === null || v === undefined) {
    localStorage.removeItem(k);
  } else {
    localStorage.setItem(k, v);
  }
}, [key, value]);

const readSupabaseSessionUserId = async () => {
  const raw = await readLocal(supabaseSessionKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.user?.id ?? null;
  } catch {
    return null;
  }
};

const waitForCondition = async (description, fn, timeout = 30000, interval = 250) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await page.waitForTimeout(interval);
  }
  throw new Error(`Timeout esperando: ${description}`);
};

const openPage = async (url, options = {}) => {
  const opts = { waitUntil: 'domcontentloaded', ...options };
  try {
    return await page.goto(url, opts);
  } catch (error) {
    if (!/ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE/.test(error.message)) {
      throw error;
    }
    console.log(`  [reintento] ${url}: ${error.message.split('\n')[0]}`);
    await page.waitForTimeout(2000);
    return page.goto(url, opts);
  }
};

const esperarVinculacion = async (email, timeout = 30000) => {
  await waitForCondition(`vinculación remota de ${email}`, async () => {
    const perfil = await readJsonLocal(`${expectedPrefix}user:${email}`);
    const sesionUid = await readSupabaseSessionUserId();
    return vinculacionCompletaEnPerfil(perfil, sesionUid);
  }, timeout);
};

const loginUi = async (email, password) => {
  const login = page.locator('app-login');
  await login.locator('#email').fill(email);
  await login.locator('#password').fill(password);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });
};

const logoutUi = async () => {
  await page.locator('ion-button.logout-button').click();
  const alert = page.locator('ion-alert');
  await alert.getByRole('button', { name: 'Salir' }).click();
  await page.waitForURL('**/login', { timeout: 15000 });
};

const irAConfiguracion = async () => {
  await openPage(`${baseUrl}/configuracion`);
  await page.locator('.password-panel').waitFor();
};

const enviarCambioPassword = async (actual, nueva, confirmar) => {
  const panel = page.locator('.password-panel');
  await panel.locator('#currentPassword').fill(actual);
  await panel.locator('#newPassword').fill(nueva);
  await panel.locator('#confirmNewPassword').fill(confirmar);
  await panel.getByRole('button', { name: 'Cambiar contraseña' }).click();
};

const esperarMensajeContrasena = async (texto) => {
  await page.locator('.password-panel .status-note').filter({ hasText: texto }).waitFor({ timeout: 20000 });
};

console.log(`Ambiente en prueba: ${ambiente} (${baseUrl})`);
console.log(`Usuario de prueba: ${testEmail}`);
console.log(`Evidencias: ${evidenceDir}`);

// ---------------------------------------------------------------------------
// Registro local (cuenta remota ya existente) → RESTRINGIDO; login → VINCULADA
// ---------------------------------------------------------------------------
await check('Registro local de la cuenta E2E existente → RESTRINGIDO; login con la contraseña vigente → VINCULADA (W11/W12 base)', async () => {
  await openPage(`${baseUrl}/register`);
  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(String(10000000 + (Date.now() % 89999999)));
  await register.locator('#email').fill(testEmail);
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  await register.getByRole('button', { name: 'Crear cuenta' }).click();

  const note = register.locator('.status-note');
  await note.waitFor();
  const text = (await note.textContent())?.trim() || '';
  assert(text.includes('Cuenta creada'), `aviso inesperado: ${text}`);
  await page.waitForURL('**/login', { timeout: 15000 });

  // altaCuenta: signUp sobre email remoto existente + Confirm email ON → usuario
  // ofuscado → gateway lo clasifica como user_already_exists → RESTRINGIDO.
  await waitForCondition('perfil local RESTRINGIDO tras altaCuenta', async () =>
    (await readJsonLocal(clavePerfil))?.vinculacion === 'RESTRINGIDO', 10000);
  const perfilRegistro = await readJsonLocal(clavePerfil);
  assert(!perfilRegistro?.remoteUserId, 'RESTRINGIDO no debe guardar remoteUserId');

  // Login con la contraseña vigente → signIn real → VINCULADA con UUID real.
  await loginUi(testEmail, testPassword);
  await esperarVinculacion(testEmail);
  const perfil = await readJsonLocal(clavePerfil);
  const sesionUid = await readSupabaseSessionUserId();
  assert(perfil?.vinculacion === 'VINCULADA', `vinculación esperada VINCULADA: ${perfil?.vinculacion}`);
  assert(sesionUid && perfil?.remoteUserId === sesionUid, `remoteUserId (${perfil?.remoteUserId}) ≠ sesión (${sesionUid})`);

  return `altaCuenta → RESTRINGIDO; login → VINCULADA (${sesionUid})`;
}, 1500);

// ---------------------------------------------------------------------------
// W8: timeout remoto → DESCONOCIDO
// ---------------------------------------------------------------------------
await check('W8: timeout en updateUser → DESCONOCIDO con el hash local intacto', async () => {
  const perfilAntes = await readJsonLocal(clavePerfil);
  await irAConfiguracion();

  const patron = '**/auth/v1/user**';
  await page.route(patron, route => {
    const request = route.request();
    if (request.method() !== 'PUT' || new URL(request.url()).origin !== new URL(environmentEntry.url).origin) {
      return route.continue();
    }
    requestsAbortadas.add(request);
    abortosUpdateUser.push({ url: request.url(), at: Date.now() });
    return route.abort('failed');
  });
  try {
    await enviarCambioPassword(testPassword, testPasswordNueva, testPasswordNueva);
    await esperarMensajeContrasena('No se pudo confirmar el cambio en la nube');
  } finally {
    await page.unroute(patron);
  }

  assert(abortosUpdateUser.length === 1, `se esperaba abortar un PUT updateUser: ${abortosUpdateUser.length}`);
  assert((await readLocal(claveEstado)) === 'DESCONOCIDO', `estado esperado DESCONOCIDO: ${await readLocal(claveEstado)}`);
  assert((await readLocal(claveMaterial)) === null, 'no debe haber material tras un timeout remoto');
  const perfilDespues = await readJsonLocal(clavePerfil);
  assert(perfilDespues?.passwordHash === perfilAntes?.passwordHash && perfilDespues?.salt === perfilAntes?.salt,
    'el hash local no debería cambiar tras un timeout remoto');

  return 'DESCONOCIDO; hash y salt locales intactos';
}, 1500);

// ---------------------------------------------------------------------------
// W10: DESCONOCIDO + probe() → reconciliación verificada → IDLE
// ---------------------------------------------------------------------------
await check('W10: DESCONOCIDO + probe() → reconciliación verificada y vuelve a IDLE', async () => {
  const perfilAntes = await readJsonLocal(clavePerfil);

  await enviarCambioPassword(testPassword, testPasswordNueva, testPasswordNueva);
  await esperarMensajeContrasena('Verificación completada');

  assert((await readLocal(claveEstado)) === 'IDLE', `estado esperado IDLE: ${await readLocal(claveEstado)}`);
  const perfilDespues = await readJsonLocal(clavePerfil);
  assert(perfilDespues?.passwordHash === perfilAntes?.passwordHash, 'el hash local no debería cambiar en la reconciliación');

  return 'probe() aceptó la contraseña vigente; estado IDLE; hash local intacto';
}, 1500);

// ---------------------------------------------------------------------------
// W7: cambio normal P → P2 (remoto primero + hash local) y login con P2
// ---------------------------------------------------------------------------
await check('W7: cambio normal P → P2 (remoto primero + hash local) y login con la nueva contraseña', async () => {
  await enviarCambioPassword(testPassword, testPasswordNueva, testPasswordNueva);
  await esperarMensajeContrasena('Contraseña actualizada correctamente');

  assert((await readLocal(claveEstado)) === 'IDLE', `estado esperado IDLE: ${await readLocal(claveEstado)}`);
  assert((await readLocal(claveMaterial)) === null, 'el material pendiente debe quedar limpio');
  assert((await readLocal(clavePendiente)) === null, 'el hash pendiente debe quedar limpio');

  await logoutUi();
  await loginUi(testEmail, testPasswordNueva);
  await esperarVinculacion(testEmail);
  const sesionUid = await readSupabaseSessionUserId();
  const perfil = await readJsonLocal(clavePerfil);
  assert(sesionUid && perfil?.remoteUserId === sesionUid, 'la sesión remota no corresponde tras el cambio');

  return `P2 aceptada localmente y por Supabase (sesión ${sesionUid})`;
}, 1500);

// ---------------------------------------------------------------------------
// W7b: restauración P2 → P
// ---------------------------------------------------------------------------
await check('W7b: restauración P2 → P para dejar la cuenta con la contraseña original', async () => {
  await irAConfiguracion();
  await enviarCambioPassword(testPasswordNueva, testPassword, testPassword);
  await esperarMensajeContrasena('Contraseña actualizada correctamente');

  await logoutUi();
  await loginUi(testEmail, testPassword);
  await esperarVinculacion(testEmail);
  const sesionUid = await readSupabaseSessionUserId();
  assert(sesionUid, 'no se pudo iniciar sesión con la contraseña restaurada');

  return `contraseña original restaurada; login verificado (${sesionUid})`;
}, 1500);

// ---------------------------------------------------------------------------
// W9 / W18: estados C2 tras F5
// ---------------------------------------------------------------------------
await check('W9/W18: estados C2 tras F5 (EN_MEMORIA→PERDIDO, PERDIDO persiste, PERSISTIDO→IDLE, REQUIERE_PROMPT y DESCONOCIDO persisten)', async () => {
  const fijar = async ({ estado, material, pendiente = null }) => {
    await writeLocalStorage(claveEstado, estado);
    await writeLocalStorage(claveMaterial, material);
    await writeLocalStorage(clavePendiente, pendiente);
  };
  const recargar = async () => {
    await openPage(`${baseUrl}/home`);
    await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();
  };

  // 1) EN_MEMORIA → PERDIDO; LOCAL_PENDIENTE se conserva
  await fijar({ estado: 'LOCAL_PENDIENTE', material: 'EN_MEMORIA' });
  await recargar();
  await waitForCondition('material EN_MEMORIA → PERDIDO', async () => (await readLocal(claveMaterial)) === 'PERDIDO', 15000);
  assert((await readLocal(claveEstado)) === 'LOCAL_PENDIENTE', `estado esperado LOCAL_PENDIENTE: ${await readLocal(claveEstado)}`);

  // 2) LOCAL_PENDIENTE + PERDIDO persiste tras F5 (no se reintenta)
  await recargar();
  await page.waitForTimeout(800);
  assert((await readLocal(claveMaterial)) === 'PERDIDO', 'el material PERDIDO debe persistir');
  assert((await readLocal(claveEstado)) === 'LOCAL_PENDIENTE', 'el estado LOCAL_PENDIENTE debe persistir');

  // 3) LOCAL_PENDIENTE + PERSISTIDO → reintento automático → IDLE
  const salt = randomBytes(16).toString('base64');
  const hash = pbkdf2Sync(testPassword, Buffer.from(salt, 'base64'), 100000, 32, 'sha256').toString('base64');
  await fijar({ estado: 'LOCAL_PENDIENTE', material: 'PERSISTIDO', pendiente: JSON.stringify({ salt, hash }) });
  await recargar();
  await waitForCondition('reintento del material PERSISTIDO al reiniciar → IDLE', async () => (await readLocal(claveEstado)) === 'IDLE', 20000);
  assert((await readLocal(clavePendiente)) === null, 'el hash pendiente debe eliminarse tras el reintento');
  assert((await readLocal(claveMaterial)) === null, 'el material debe limpiarse tras el reintento');
  const perfil = await readJsonLocal(clavePerfil);
  assert(perfil?.salt === salt && perfil?.passwordHash === hash, 'el hash pendiente no se aplicó al perfil');

  // 4) REQUIERE_PROMPT persiste tras F5
  await fijar({ estado: 'REQUIERE_PROMPT', material: null });
  await recargar();
  await page.waitForTimeout(800);
  assert((await readLocal(claveEstado)) === 'REQUIERE_PROMPT', 'REQUIERE_PROMPT debe persistir tras F5');

  // 5) DESCONOCIDO persiste tras F5
  await fijar({ estado: 'DESCONOCIDO', material: null });
  await recargar();
  await page.waitForTimeout(800);
  assert((await readLocal(claveEstado)) === 'DESCONOCIDO', 'DESCONOCIDO debe persistir tras F5');

  // Limpieza del estado inyectado
  await fijar({ estado: 'IDLE', material: null });
  await recargar();

  return 'EN_MEMORIA→PERDIDO; PERDIDO persiste; PERSISTIDO→IDLE con hash aplicado; REQUIERE_PROMPT y DESCONOCIDO persisten';
}, 1500);

// ---------------------------------------------------------------------------
// W11: RESTRINGIDO sin sobrescribir ni obtener sesión remota
// ---------------------------------------------------------------------------
await check('W11: RESTRINGIDO sin sesión remota al intentar entrar con contraseña incorrecta (no sobrescribe)', async () => {
  const context2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page2 = await context2.newPage();
  page2.setDefaultTimeout(20000);

  try {
    await page2.goto(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
    const register = page2.locator('app-register');
    await register.locator('#nombre').fill('Usuario');
    await register.locator('#apellido').fill('E2E');
    await register.locator('#cedula').fill(String(20000000 + (Date.now() % 79999999)));
    await register.locator('#email').fill(testEmail);
    await register.locator('#password').fill(testPasswordInvalida);
    await register.locator('#confirmPassword').fill(testPasswordInvalida);
    await register.getByRole('button', { name: 'Crear cuenta' }).click();

    const note = register.locator('.status-note');
    await note.waitFor();
    const text = (await note.textContent())?.trim() || '';
    assert(text.includes('Cuenta creada'), `aviso inesperado: ${text}`);
    await page2.waitForURL('**/login', { timeout: 15000 });

    const perfil = JSON.parse(await page2.evaluate(k => localStorage.getItem(k), clavePerfil) || 'null');
    assert(perfil?.vinculacion === 'RESTRINGIDO', `vinculación esperada RESTRINGIDO: ${perfil?.vinculacion}`);
    assert(!perfil?.remoteUserId, 'RESTRINGIDO no debe guardar remoteUserId');

    await page2.locator('app-login #email').fill(testEmail);
    await page2.locator('app-login #password').fill(testPasswordInvalida);
    await page2.locator('app-login').getByRole('button', { name: 'Iniciar sesión' }).click();
    await page2.waitForURL('**/home', { timeout: 20000 });

    // Tras el login fallido remotamente, el perfil queda RESTRINGIDO y sin sesión
    // de Supabase (no se obtiene JWT).
    await page2.waitForTimeout(1500);
    const perfilTrasLogin = JSON.parse(await page2.evaluate(k => localStorage.getItem(k), clavePerfil) || 'null');
    assert(perfilTrasLogin?.vinculacion === 'RESTRINGIDO', `tras login: ${perfilTrasLogin?.vinculacion}`);

    const sesionRemota = await page2.evaluate(k => localStorage.getItem(k), supabaseSessionKey);
    assert(!sesionRemota, 'no debe haber sesión de Supabase tras RESTRINGIDO');

    const logs = JSON.parse(await page2.evaluate(k => localStorage.getItem(k), `${expectedPrefix}ova-nequi-diagnostic-logs`) || '[]');
    const restringido = logs.some(entry =>
      entry.source === 'login' && entry.message === 'Vinculación remota intentada' && entry.details?.estado === 'RESTRINGIDO'
    );
    assert(restringido, 'no se registró estado RESTRINGIDO en el log del login');

    return 'registro y login con contraseña incorrecta → RESTRINGIDO, sin remoteUserId y sin sesión remota';
  } finally {
    await context2.close();
  }
}, 1500);

// ---------------------------------------------------------------------------
// Evidencia y resultado
// ---------------------------------------------------------------------------
const clasificacionConsola = clasificarConsolaAbortos(consoleErrorEvents, abortosUpdateUser);
const formatearConsola = entry => `${entry.text} @ ${new Date(entry.at).toISOString()}`;
expectedConsole.push(...clasificacionConsola.esperados.map(formatearConsola));
consoleErrors = clasificacionConsola.inesperados.map(formatearConsola);
const logs = JSON.parse(await readLocal(`${expectedPrefix}ova-nequi-diagnostic-logs`) || '[]');
const summary = {
  ambiente,
  baseUrl,
  expectedPrefix,
  testEmail,
  evidenceDir,
  results,
  consoleErrors,
  pageErrors,
  failedRequests,
  httpErrors,
  expectedConsole,
  expectedFailedRequests,
  logs
};
const resumenJson = JSON.stringify(summary, null, 2);
const logsJson = JSON.stringify(logs, null, 2);

// P1–P8 antes de escribir: sin contraseñas, clave publishable, JWT ni tokens.
const p8 = verificarEvidencias({ resumen: resumenJson, logs: logsJson }, secretosE2E);
if (!p8.ok) {
  console.error('P8 FALLÓ — no se escriben las evidencias del E2E de contraseña:', p8.hallazgos.join('; '));
  process.exit(2);
}

writeFileSync(join(evidenceDir, 'resumen.json'), resumenJson);
writeFileSync(join(evidenceDir, 'logs-aplicacion.json'), logsJson);

await context.close();
await browser.close();

console.log('\n===== RESUMEN =====');
console.log(`Ambiente: ${ambiente} (${baseUrl})`);
console.log(`Usuario de prueba: ${testEmail}`);
console.log(`Evidencias: ${evidenceDir}`);
for (const result of results) {
  console.log(`${result.ok ? 'OK  ' : 'FAIL'} ${result.name}${result.detail ? ` :: ${result.detail}` : ''}`);
}
console.log(`Error de consola: ${consoleErrors.length} · Errores de página: ${pageErrors.length} · HTTP >= 400: ${httpErrors.length}`);

const expectedHttp = entry => /^\d{3} .*\/(?:rest\/v1\/|storage\/v1\/version)\?probe=/.test(entry);
const unexpectedHttp = httpErrors.filter(entry => !expectedHttp(entry));
const transientNet = /net::ERR_CONNECTION_RESET|net::ERR_CONNECTION_REFUSED|net::ERR_EMPTY_RESPONSE|net::ERR_INTERNET_DISCONNECTED|net::ERR_SOCKET_NOT_CONNECTED/;
const transientConsole = consoleErrors.filter(entry => transientNet.test(entry));
const unexpectedFailed = failedRequests.filter(entry => !/ERR_ABORTED|NS_BINDING_ABORTED/.test(entry) && !transientNet.test(entry));
const unexpectedConsole = consoleErrors.filter(entry =>
  !/Failed to load resource: the server responded with a status of (401|504)/.test(entry) &&
  !transientNet.test(entry)
);

const failures =
  results.filter(result => !result.ok).length +
  pageErrors.length +
  unexpectedFailed.length +
  unexpectedHttp.length +
  unexpectedConsole.length;

if (unexpectedFailed.length || unexpectedHttp.length || unexpectedConsole.length) {
  console.log(`Incidencias no esperadas: failed=${JSON.stringify(unexpectedFailed)} http=${JSON.stringify(unexpectedHttp)} console=${JSON.stringify(unexpectedConsole)}`);
}
console.log(failures === 0 ? '\nRESULTADO: OK' : `\nRESULTADO: FALLOS (${failures})`);
process.exit(failures === 0 ? 0 : 1);
