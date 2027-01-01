// E2E web — escenarios offline / pre-vinculación de A1 (diseño v10):
//   W1  Registro SIN RED → perfil local y encuesta en cola con su dueño original.
//   W2  Login offline → sesión local sin vínculo remoto (PENDIENTE, sin sesión Supabase).
//   W13 Logout sin red → limpia la sesión local sin romper la app.
//   W3  Login CON RED → VINCULADA (signIn) y vaciado automático de la cola (R2).
//   W4  Los elementos encolados antes de vincular se asocian al UUID al autenticar
//       la misma cuenta (R4): POST con JWT propio y user_id = sub = auth.uid().
//   W18 (parcial) F5 tras el estado decisorio: la vinculación persiste tras recargar.
//   W13b Logout con red → cierra la sesión remota (sin sb-*-auth-token).
//
// Uso:
//   $env:E2E_ENVIRONMENT = 'Integration'
//   $env:OVA_E2E_PASSWORD_INTEGRATION = '<contraseña vigente>'
//   node scripts/e2e-auth-offline.mjs
//
// Requiere la app desplegada en el ambiente (p. ej. http://integration.localhost:8082)
// y la cuenta Gmail E2E confirmada del ambiente (scripts/lib/e2e-accounts.mjs).
// Usa un contexto de navegador limpio y escribe evidencias en %TEMP%.
import { lanzarNavegador } from './lib/e2e-browser.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CUENTAS_E2E, resolverPasswordE2E } from './lib/e2e-accounts.mjs';
import { resumirAutorizacion } from './lib/e2e-auth-request.mjs';
import { verificarEvidencias, TIPO_SECRETO } from './lib/auth-sanitize.mjs';

// Configuración por ambiente desde el repo (fuente única).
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
const environmentName = expectedPrefix.split(':')[1] || environmentEntry.namespace;
const testEmail = CUENTAS_E2E[ambiente];
if (!testEmail) {
  console.error(`No hay cuenta E2E configurada para el ambiente ${ambiente}`);
  process.exit(1);
}

let testPassword;
try {
  testPassword = resolverPasswordE2E(ambiente);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const stamp = Date.now();
const testCedula = String(10000000 + (stamp % 89999999));

const secretosE2E = [
  { valor: testPassword, tipo: TIPO_SECRETO.PASSWORD },
  { valor: environmentEntry.anonKey, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];

const headless = process.env.E2E_HEADLESS === '1';
const slowMo = Number(process.env.E2E_SLOWMO ?? (headless ? 0
  : (String(process.env.E2E_BROWSER).toLowerCase() === 'firefox' ? 800 : 250)));
const iso = () => new Date().toISOString();
const evidenceDir = join(tmpdir(), `ova-nequi-e2e-offline-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(evidenceDir, { recursive: true });

const results = [];
const consoleErrors = [];
const consoleWarnings = [];
const pageErrors = [];
const failedRequests = [];
const httpErrors = [];
const apiWrites = [];
const apiRequests = [];
// Marca las respuestas HTTP capturadas mientras se simula "sin conexión":
// son esperadas (la app debe caer al comportamiento offline/cola).
let faseOffline = false;
const MARCA_OFFLINE = '[esperado: offline simulado]';

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const { browser } = await lanzarNavegador({ headless, slowMo });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(20000);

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

const readLocal = key => page.evaluate(k => localStorage.getItem(k), key);
const readJsonLocal = async key => {
  const raw = await readLocal(key);
  return raw ? JSON.parse(raw) : null;
};
const readQueue = async () => JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
const readAppLogs = async () => {
  const raw = await readLocal(`${expectedPrefix}ova-nequi-diagnostic-logs`);
  return raw ? JSON.parse(raw) : [];
};
const writeCount = table => apiWrites.filter(item => item.table === table && item.status >= 200 && item.status < 300).length;
const postAttempts = table => apiRequests.filter(item => item.table === table).length;

const waitForCondition = async (description, fn, timeout = 30000, interval = 250) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await page.waitForTimeout(interval);
  }
  throw new Error(`Timeout esperando: ${description}`);
};

const pickRadio = async (scope, name, value) => {
  const radio = scope.locator(`input[name="${name}"][value="${value}"]`);
  try {
    await radio.check();
  } catch {
    await radio.check({ force: true });
  }
};

// Navega dentro de la SPA sin pedir recursos por red (válido en modo offline).
const navigateInApp = async path => {
  await page.evaluate(target => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
};

const supabaseSessionKey = `sb-${new URL(environmentEntry.url).hostname.split('.')[0]}-auth-token`;
const readSupabaseSessionUserId = async () => {
  const raw = await page.evaluate(k => localStorage.getItem(k), supabaseSessionKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.user?.id ?? null;
  } catch {
    return null;
  }
};

// Espera a que el Service Worker controle la página y termine de precachear los
// assets (incluidos los chunks diferidos), para poder navegar dentro de la SPA
// sin red. El SW se registra al estabilizarse la app y precachea `/*.js`: se
// espera a tener al menos las URLs del grupo `app` publicadas en `ngsw.json`.
const waitForServiceWorkerCache = async (timeout = 90000) => {
  const esperadas = await page.evaluate(async () => {
    const response = await fetch('/ngsw.json', { cache: 'no-store' });
    if (!response.ok) return 0;
    const ngsw = await response.json();
    return ngsw?.assetGroups?.find(g => g.name === 'app')?.urls?.length ?? 0;
  });
  if (esperadas === 0) {
    throw new Error('ngsw.json no publica el grupo de assets app; no se puede validar el precacheado');
  }

  await page.waitForFunction(
    () => Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
    null,
    { timeout }
  );

  const deadline = Date.now() + timeout;
  let total = 0;

  while (Date.now() < deadline) {
    total = await page.evaluate(async () => {
      let count = 0;
      for (const key of await caches.keys()) {
        if (!key.includes(':assets:app:cache')) continue;
        const cache = await caches.open(key);
        count += (await cache.keys()).length;
      }
      return count;
    });

    if (total >= esperadas) {
      return { total, esperadas };
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`Timeout esperando el precacheado del Service Worker: ${total}/${esperadas}`);
};

page.on('console', message => {
  const type = message.type();
  const text = message.text();
  if (type === 'error') consoleErrors.push(`${text} @ ${iso()}`);
  if (type === 'warning') consoleWarnings.push(`${text} @ ${iso()}`);
  const preview = text.length > 180 ? `${text.slice(0, 180)}…` : text;
  console.log(`  [consola:${type}] ${preview}`);
});
page.on('pageerror', error => pageErrors.push(`${error.message} @ ${iso()}`));
page.on('requestfailed', request =>
  failedRequests.push(`${request.method()} ${request.url()} :: ${request.failure()?.errorText} @ ${iso()}`)
);
page.on('response', response => {
  const request = response.request();
  if (request.method() === 'POST' && /\/rest\/v1\/(surveys|simulations|certificates)/.test(response.url())) {
    apiWrites.push({ table: response.url().split('/').pop(), status: response.status() });
    console.log(`  >> POST /${response.url().split('/').pop()} respondió HTTP ${response.status()}`);
  }
  if (response.status() >= 400) {
    const entrada = `${response.status()} ${request.method()} ${response.url()} @ ${iso()}`;
    httpErrors.push(faseOffline ? `${entrada} ${MARCA_OFFLINE}` : entrada);
  }
});
page.on('request', request => {
  try {
    const url = new URL(request.url());
    if (request.method() === 'POST' && /^\/rest\/v1\/(surveys|simulations|certificates)$/.test(url.pathname)) {
      let body = null;
      try {
        body = request.postDataJSON();
      } catch {
        body = null;
      }
      const authorization = request.headers()['authorization'] || '';
      const firma = resumirAutorizacion({ authorization, body, anonKey: environmentEntry.anonKey });
      apiRequests.push({
        table: url.pathname.split('/').pop(),
        at: iso(),
        ...firma,
        bodyUserEmail: body?.user_email ?? null
      });
    }
  } catch {
    // URL no parseable: no es relevante.
  }
});

console.log(`Ambiente en prueba: ${environmentName} (${baseUrl})`);
console.log(`Usuario de prueba: ${testEmail}`);
console.log(`Evidencias: ${evidenceDir}`);

// ---------------------------------------------------------------------------
// W1 / W2
// ---------------------------------------------------------------------------
await check('W1/W2: registro y login SIN RED → perfil local, sin vínculo remoto y encuesta en cola', async () => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  // Espera a que el Service Worker precachee los chunks diferidos: después se
  // navega dentro de la SPA sin red (pushState).
  const cacheados = await waitForServiceWorkerCache();
  faseOffline = true;
  await context.setOffline(true);

  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(testCedula);
  await register.locator('#email').fill(testEmail);
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  await register.getByRole('button', { name: 'Crear cuenta' }).click();

  const note = register.locator('.status-note');
  await note.waitFor();
  const text = (await note.textContent())?.trim() || '';
  assert(text.includes('Cuenta creada'), `aviso inesperado: ${text}`);
  await page.waitForURL('**/login', { timeout: 15000 });
  await page.locator('app-register').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => undefined);

  // W2: login offline → sesión local sin vínculo remoto
  const login = page.locator('app-login');
  await login.locator('#email').fill(testEmail);
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });

  const perfil = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  assert(perfil?.vinculacion === 'PENDIENTE', `vinculación esperada PENDIENTE sin red: ${perfil?.vinculacion}`);
  assert(!perfil?.remoteUserId, 'no debería haber remoteUserId sin vínculo remoto');
  assert(!(await readSupabaseSessionUserId()), 'no debería haber sesión de Supabase sin red');

  // W1: encuesta offline → cola con dueño original y sin intento de POST
  await navigateInApp('/encuestas');
  const encuestas = page.locator('app-encuestas');
  await encuestas.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  await pickRadio(encuestas, 'pregunta1', 'si');
  await pickRadio(encuestas, 'pregunta2', 'si');
  await encuestas.getByRole('button', { name: 'Enviar encuesta' }).click();
  await encuestas.getByText('guardada localmente').waitFor();
  await waitForCondition('encuesta en cola local', async () => (await readQueue()).length === 1, 15000);

  const queue = await readQueue();
  assert(queue[0].type === 'survey', `tipo en cola inesperado: ${queue[0].type}`);
  assert(queue[0].userEmail === testEmail, `dueño de la cola: ${queue[0].userEmail}`);
  assert(postAttempts('surveys') === 0, 'no debería intentar POST sin red');

  return `${cacheados.total}/${cacheados.esperadas} assets precacheados por el SW; perfil PENDIENTE sin remoteUserId; cola local con 1 encuesta de ${testEmail}; 0 intentos de POST`;
});

// ---------------------------------------------------------------------------
// W13 (parte 1): logout sin red
// ---------------------------------------------------------------------------
await check('W13: logout SIN RED limpia la sesión local sin romper la app', async () => {
  await navigateInApp('/home');
  await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();

  await page.locator('ion-button.logout-button').click();
  const alert = page.locator('ion-alert');
  await alert.getByRole('button', { name: 'Salir' }).click();
  await page.waitForURL('**/login', { timeout: 15000 });

  const loginAfter = await readLocal(`${expectedPrefix}login`);
  assert(!loginAfter || loginAfter === '' || loginAfter === '""', `la clave login debería quedar vacía: ${loginAfter}`);
  const toastMessage = await page.locator('ion-toast').first().evaluate(el => el.message ?? '').catch(() => '');
  assert(toastMessage.includes('Sesión cerrada'), `toast inesperado: ${toastMessage}`);
  assert(pageErrors.length === 0, `errores de página: ${pageErrors.join(' | ')}`);

  return 'login vacío, redirección a /login y sin errores de página (signOut best-effort sin red)';
});

// ---------------------------------------------------------------------------
// W3 / W4
// ---------------------------------------------------------------------------
await check('W3/W4: login CON RED → VINCULADA y vaciado de la cola con JWT propio (user_id = sub)', async () => {
  await context.setOffline(false);
  faseOffline = false;
  await page.waitForTimeout(500);

  const login = page.locator('app-login');
  await login.locator('#email').fill(testEmail);
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });

  await waitForCondition('vaciado de la cola pendiente al vincular (R2)', async () => (await readQueue()).length === 0, 30000);
  await waitForCondition('POST de la encuesta con JWT', () => writeCount('surveys') >= 1, 30000);

  const perfil = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  const sesionUid = await readSupabaseSessionUserId();
  assert(sesionUid, 'no hay sesión de Supabase tras el login online');
  assert(perfil?.vinculacion === 'VINCULADA', `vinculación esperada VINCULADA: ${perfil?.vinculacion}`);
  assert(perfil?.remoteUserId === sesionUid, `remoteUserId (${perfil?.remoteUserId}) ≠ sesión (${sesionUid})`);

  const escritura = apiRequests.find(item => item.table === 'surveys' && item.esJwt);
  assert(escritura, 'no se observó POST /surveys firmado con JWT');
  assert(escritura.bearer, 'el POST no llevó Bearer');
  assert(!escritura.esClaveAnon, 'el POST se firmó con la clave anon');
  assert(escritura.jwtSub === sesionUid, `sub del JWT (${escritura.jwtSub}) ≠ sesión (${sesionUid})`);
  assert(escritura.bodyUserId === sesionUid, `user_id del body (${escritura.bodyUserId}) ≠ auth.uid() (${sesionUid})`);
  assert(escritura.bodyUserEmail === testEmail, `user_email del body (${escritura.bodyUserEmail}) ≠ ${testEmail}`);

  return `VINCULADA (${sesionUid}); POST /surveys con Bearer JWT y user_id = sub = auth.uid(); cola vacía`;
});

// ---------------------------------------------------------------------------
// W18 (parcial): F5 tras estado decisorio
// ---------------------------------------------------------------------------
await check('W18 (parcial): la vinculación persiste tras recargar la página (F5)', async () => {
  const antes = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);

  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/home', { timeout: 20000 });
  await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();

  const despues = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  const sesionUid = await readSupabaseSessionUserId();
  assert(despues?.vinculacion === 'VINCULADA', `tras F5 la vinculación debería ser VINCULADA: ${despues?.vinculacion}`);
  assert(despues?.remoteUserId === antes?.remoteUserId, `remoteUserId cambió tras F5: ${antes?.remoteUserId} → ${despues?.remoteUserId}`);
  assert(sesionUid === despues?.remoteUserId, `la sesión de Supabase no coincide tras F5: ${sesionUid}`);

  return `tras F5: VINCULADA y remoteUserId=${sesionUid} persistido`;
});

// ---------------------------------------------------------------------------
// W13b: logout con red → cierra la sesión remota
// ---------------------------------------------------------------------------
await check('W13b: logout CON RED cierra la sesión remota (sin sb-*-auth-token)', async () => {
  await page.locator('ion-button.logout-button').click();
  const alert = page.locator('ion-alert');
  await alert.getByRole('button', { name: 'Salir' }).click();
  await page.waitForURL('**/login', { timeout: 15000 });

  await waitForCondition('sesión de Supabase eliminada tras logout', async () => (await readSupabaseSessionUserId()) === null, 15000);
  const restantes = await page.evaluate(() =>
    Object.keys(localStorage).filter(key => /^sb-.*-auth-token(\.\d+)?$/.test(key))
  );
  assert(restantes.length === 0, `quedan claves sb-*-auth-token: ${restantes.join(', ')}`);

  return 'sin claves sb-*-auth-token; sesión remota cerrada';
});

// ---------------------------------------------------------------------------
// Evidencia y resultado
// ---------------------------------------------------------------------------
const appLogEntries = await readAppLogs();
const summary = {
  ambiente,
  baseUrl,
  expectedPrefix,
  testEmail,
  evidenceDir,
  results,
  apiWrites,
  apiRequests,
  consoleErrors,
  consoleWarnings,
  pageErrors,
  failedRequests,
  httpErrors
};
const resumenJson = JSON.stringify(summary, null, 2);
const logsJson = JSON.stringify(appLogEntries, null, 2);

// P1–P8 antes de escribir: sin contraseña, clave publishable, JWT ni tokens.
const p8 = verificarEvidencias({ resumen: resumenJson, logs: logsJson }, secretosE2E);
if (!p8.ok) {
  console.error('P8 FALLÓ — no se escriben las evidencias del E2E offline:', p8.hallazgos.join('; '));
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
console.log(`Escrituras API: ${apiWrites.map(item => `${item.table}=${item.status}`).join(', ') || 'ninguna'}`);
console.log(`Error de consola: ${consoleErrors.length} · Errores de página: ${pageErrors.length} · HTTP >= 400: ${httpErrors.length}`);

// Misma clasificación de incidencias de entorno que el E2E web principal.
const expectedHttp = entry => entry.includes(MARCA_OFFLINE) ||
  /^\d{3} .*\/(?:rest\/v1\/|storage\/v1\/version)\?probe=/.test(entry);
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

if (transientConsole.length > 0 || unexpectedFailed.length > 0 || unexpectedHttp.length > 0 || unexpectedConsole.length > 0) {
  console.log(`Incidencias no esperadas: failed=${JSON.stringify(unexpectedFailed)} http=${JSON.stringify(unexpectedHttp)} console=${JSON.stringify(unexpectedConsole)}`);
}
console.log(failures === 0 ? '\nRESULTADO: OK' : `\nRESULTADO: FALLOS (${failures})`);
process.exit(failures === 0 ? 0 : 1);
