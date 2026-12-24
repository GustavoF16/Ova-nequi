// Prueba E2E completa del curso con navegador visible.
// Uso: node scripts/e2e-web-smoke.mjs
// Variables opcionales: E2E_BASE_URL, E2E_STORAGE_PREFIX, E2E_SUPABASE_HOST.
//
// Recorrido: carga, guards, registro, login, los cinco módulos obligatorios
// (enviar dinero, recibir pagos, pagar servicios, simulación y encuesta),
// verificación del progreso local, generación del certificado (escritura en
// Supabase + PDF), intentos de duplicados para validar la idempotencia de
// sincronización (con y sin conexión, en cola y tras recargar) y revisión de
// logs internos. Cada paso se ejecuta lento y se registra; guarda capturas y
// un resumen JSON en la carpeta de evidencias.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { freemem, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';

// Configuración por ambiente desde el repo (fuente única): Supabase en
// supabase/environments.json y puertos en scripts/environment-ports.ps1.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environmentsConfig = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));
const portsConfig = {};
for (const match of readFileSync(join(repoRoot, 'scripts', 'environment-ports.ps1'), 'utf8')
  .matchAll(/(main|Integration|Laboratory)\s*=\s*(\d+)/g)) {
  portsConfig[match[1]] = Number(match[2]);
}

const normalizeEnvironment = value => {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'integration') return 'Integration';
  if (raw === 'laboratory') return 'Laboratory';
  return 'main';
};

const probeEnvironment = async port => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const response = await fetch(`http://127.0.0.1:${port}/login`, { signal: controller.signal });
    clearTimeout(timer);
    return response.ok;
  } catch {
    return false;
  }
};

// El ambiente se puede forzar (E2E_ENVIRONMENT), deducir de E2E_BASE_URL o
// detectar automáticamente: solo hay un ambiente encendido a la vez.
let environmentKey = process.env.E2E_ENVIRONMENT
  ? normalizeEnvironment(process.env.E2E_ENVIRONMENT)
  : undefined;
if (!environmentKey && process.env.E2E_BASE_URL) {
  const port = Number(new URL(process.env.E2E_BASE_URL).port || 80);
  environmentKey = Object.keys(portsConfig).find(name => portsConfig[name] === port);
}
if (!environmentKey) {
  for (const [name, port] of Object.entries(portsConfig)) {
    if (await probeEnvironment(port)) {
      environmentKey = name;
      break;
    }
  }
}
if (!environmentKey || !environmentsConfig[environmentKey]) {
  throw new Error('No hay ningún ambiente respondiendo en 8080/8082/8083. Enciende uno o define E2E_ENVIRONMENT/E2E_BASE_URL.');
}

const environmentEntry = environmentsConfig[environmentKey];
const baseUrl = process.env.E2E_BASE_URL || `http://${environmentKey.toLowerCase()}.localhost:${portsConfig[environmentKey]}`;
const expectedPrefix = process.env.E2E_STORAGE_PREFIX || `ova-nequi:${environmentEntry.namespace}:`;
const expectedSupabaseHost = process.env.E2E_SUPABASE_HOST || new URL(environmentEntry.url).hostname;
// El nombre que se muestra en los títulos es el namespace (integration, laboratory, main).
const environmentName = expectedPrefix.split(':')[1] || environmentEntry.namespace;

if (process.env.E2E_RESOLVE_ONLY === '1') {
  console.log(JSON.stringify({ environment: environmentKey, baseUrl, expectedPrefix, expectedSupabaseHost }, null, 2));
  process.exit(0);
}
const headless = process.env.E2E_HEADLESS === '1';
const slowMo = Number(process.env.E2E_SLOWMO ?? (headless ? 0 : 350));
// Cuántas entradas finales del log de la app se imprimen; 0 = todas.
const logTail = Number(process.env.E2E_LOG_TAIL ?? 100);

const stamp = Date.now();
const testEmail = `e2e.${stamp}@example.com`;
const testPassword = 'Clave1234';
const testCedula = String(10000000 + (stamp % 89999999));
// Segundo usuario de prueba: mismo contenido que el primero, otro correo.
const testEmailB = `e2e.${stamp}.b@example.com`;
const testCedulaB = String(20000000 + (stamp % 79999999));

const evidenceDir = join(tmpdir(), `ova-nequi-e2e-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(evidenceDir, { recursive: true });

const iso = () => new Date().toISOString();
const memorySample = () => ({
  totalMb: Math.round(totalmem() / 1048576),
  freeMb: Math.round(freemem() / 1048576)
});
const memoryAtStart = memorySample();

const results = [];
const consoleErrors = [];
const consoleWarnings = [];
const pageErrors = [];
const failedRequests = [];
const httpErrors = [];
const supabaseHosts = new Set();
const apiWrites = [];
// Intentos de POST a las tablas de escritura (respondan o no): sirven para
// demostrar que un duplicado omitido no sale ni siquiera como petición.
const apiRequests = [];
let appLogEntries = [];
// Operaciones de la primera encuesta en línea, usadas por los escenarios de duplicados.
let firstSurveyId = '';
let firstSurveyFingerprint = '';

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const check = async (name, fn, pauseMs = 900) => {
  console.log(`\n▶ PASO: ${name}`);
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail });
    console.log(`  OK ${name}${detail ? ` :: ${detail}` : ''}`);
  } catch (error) {
    results.push({ name, ok: false, detail: error.message });
    console.log(`  FAIL ${name} :: ${error.message}`);
  }
  await page.waitForTimeout(pauseMs);
};

const browser = await chromium.launch({ channel: 'chrome', headless, slowMo });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(20000);

// Reintenta una navegación si el contenedor reinició o la red tuvo un corte.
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
    const table = response.url().split('/').pop();
    apiWrites.push({ table, status: response.status() });
    console.log(`  >> POST /${table} respondió HTTP ${response.status()}`);
  }
  if (response.status() >= 400) {
    httpErrors.push(`${response.status()} ${request.method()} ${response.url()} @ ${iso()}`);
  }
});
page.on('request', request => {
  try {
    const url = new URL(request.url());
    if (url.hostname.endsWith('supabase.co')) supabaseHosts.add(url.hostname);
    if (request.method() === 'POST' && /^\/rest\/v1\/(surveys|simulations|certificates)$/.test(url.pathname)) {
      apiRequests.push({ table: url.pathname.split('/').pop(), at: iso() });
    }
  } catch {
    // URL no parseable: no es relevante.
  }
});

const pickRadio = async (scope, name, value) => {
  const radio = scope.locator(`input[name="${name}"][value="${value}"]`);
  try {
    await radio.check();
  } catch {
    await radio.check({ force: true });
  }
};

const readLocal = key => page.evaluate(k => localStorage.getItem(k), key);
const writeCount = table => apiWrites.filter(item => item.table === table && item.status >= 200 && item.status < 300).length;
const postAttempts = table => apiRequests.filter(item => item.table === table).length;
const snapshotWrites = () => ({
  surveys: writeCount('surveys'),
  simulations: writeCount('simulations'),
  certificates: writeCount('certificates')
});
const snapshotAttempts = () => ({
  surveys: postAttempts('surveys'),
  simulations: postAttempts('simulations'),
  certificates: postAttempts('certificates')
});
const readQueue = async () => JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
const readSyncedOps = async () => JSON.parse(await readLocal(`${expectedPrefix}syncedOps`) || '[]');
const readAppLogs = async () => {
  const raw = await readLocal(`${expectedPrefix}ova-nequi-diagnostic-logs`);
  return raw ? JSON.parse(raw) : [];
};
const skippedSyncLogs = async () => (await readAppLogs())
  .filter(entry => entry.source === 'sync' && entry.message === 'Envío omitido, ya sincronizado');
const waitForCondition = async (description, fn, timeout = 30000, interval = 500) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await page.waitForTimeout(interval);
  }
  throw new Error(`Timeout esperando: ${description}`);
};

console.log(`Ambiente en prueba: ${environmentName} (${baseUrl})`);
console.log(`Modo: ${headless ? 'headless' : 'navegador visible'} (slowMo ${slowMo} ms)`);
console.log(`Usuario de prueba: ${testEmail}`);

await check('Carga inicial y redirección al login', async () => {
  const waitForLogin = async () => {
    await page.waitForURL('**/login', { timeout: 20000 });
    await page.getByRole('heading', { name: 'Bienvenidos' }).waitFor({ timeout: 15000 });
  };

  // La primera carga puede tardar (arranque del navegador o despliegue reciente):
  // se tolera un timeout de goto y, si el login no renderiza, se recarga una vez.
  await openPage(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => undefined);
  try {
    await waitForLogin();
  } catch {
    console.log('  [reintento] el login no renderizó a tiempo; recargando la página');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLogin();
  }
  return page.url();
});
await page.screenshot({ path: join(evidenceDir, '01-login.png') });

await check(`Claves locales con el namespace de ${environmentName}`, async () => {
  const keys = await page.evaluate(() => Object.keys(localStorage));
  const appKeys = keys.filter(key => key.startsWith('ova-nequi'));
  assert(appKeys.length > 0, 'no hay claves ova-nequi en localStorage');
  const wrong = appKeys.filter(key => !key.startsWith(expectedPrefix));
  assert(wrong.length === 0, `claves sin el prefijo ${expectedPrefix}: ${wrong.join(', ')}`);
  return appKeys.join(', ');
});

await check(`Supabase apunta solo a ${environmentName}`, async () => {
  await page.waitForTimeout(1500);
  const hosts = [...supabaseHosts];
  assert(hosts.includes(expectedSupabaseHost), `no se observó ${expectedSupabaseHost}; hosts: ${hosts.join(', ') || 'ninguno'}`);
  const others = hosts.filter(host => host !== expectedSupabaseHost);
  assert(others.length === 0, `hosts inesperados: ${others.join(', ')}`);
  return hosts.join(', ');
});

await check('El guard protege /home sin sesión', async () => {
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => undefined);
  await page.waitForURL('**/login', { timeout: 20000 });
  return page.url();
});

await check('El guard protege /certificados sin sesión', async () => {
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => undefined);
  await page.waitForURL('**/login', { timeout: 20000 });
  return page.url();
});

await check('Registro de una cuenta de prueba', async () => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(testCedula);
  await register.locator('#email').fill(testEmail);
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  await page.screenshot({ path: join(evidenceDir, '02-registro-formulario.png') });

  await register.getByRole('button', { name: 'Crear cuenta' }).click();
  const note = register.locator('.status-note');
  await note.waitFor();
  const text = (await note.textContent())?.trim() || '';
  assert(text.includes('Cuenta creada'), `aviso inesperado: ${text}`);
  await page.screenshot({ path: join(evidenceDir, '03-registro-exitoso.png') });
  await page.waitForURL('**/login', { timeout: 15000 });
  // Ionic mantiene la página de registro en el DOM hasta terminar la transición.
  await page.locator('app-register').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => undefined);
  return `${text} → ${page.url()}`;
}, 1500);

await check('Inicio de sesión con la cuenta creada', async () => {
  // Ionic mantiene la página anterior en el DOM: se busca dentro de app-login.
  const login = page.locator('app-login');
  await login.locator('#email').fill(testEmail);
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });
  await page.screenshot({ path: join(evidenceDir, '04-home.png') });
  return page.url();
}, 1500);

await check(`Claves del usuario en el namespace de ${environmentName}`, async () => {
  const keys = await page.evaluate(() => Object.keys(localStorage));
  const appKeys = keys.filter(key => key.startsWith('ova-nequi'));
  const wrong = appKeys.filter(key => !key.startsWith(expectedPrefix));
  assert(wrong.length === 0, `claves sin el prefijo ${expectedPrefix}: ${wrong.join(', ')}`);
  const hasLogin = appKeys.some(key => key.endsWith(':login'));
  const hasUser = appKeys.some(key => key.includes(':user:'));
  assert(hasLogin, 'no se guardó la sesión (login)');
  assert(hasUser, 'no se guardó el perfil del usuario');
  return appKeys.join(', ');
});

await check('Módulo enviar dinero: 3 respuestas correctas', async () => {
  await openPage(`${baseUrl}/enviar-dinero`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-enviar-dinero');
  const clickOption = async text => {
    await scope.locator('label.option-card', { hasText: text }).click();
  };
  await clickOption('Revisar el número del destinatario antes de continuar');
  await clickOption('Confirmar el monto antes de tocar enviar');
  await clickOption('Guardar el comprobante y verificar el estado de la operación');
  await scope.getByRole('button', { name: 'Calificar respuestas' }).click();
  const message = scope.getByText(/Respuestas correctas|dominas/);
  await message.waitFor();
  await page.screenshot({ path: join(evidenceDir, '05-enviar-dinero.png') });
  return (await message.textContent())?.trim() || '';
});

await check('Módulo recibir pagos: opción correcta validada', async () => {
  await openPage(`${baseUrl}/recibir-pagos`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-recibir-pagos');
  await scope.getByRole('button', { name: /Verificar nombre y referencia del remitente/ }).click();
  await scope.getByRole('button', { name: 'Validar respuesta' }).click();
  const correct = scope.locator('.feedback-message').filter({ hasText: 'Correcto' });
  await correct.waitFor();
  await page.screenshot({ path: join(evidenceDir, '06-recibir-pagos.png') });
  return (await correct.textContent())?.trim() || '';
});

await check('Módulo pagar servicios: crucigrama y sopa de letras', async () => {
  await openPage(`${baseUrl}/pagar-servicios`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-pagar-servicios');
  const crosswordInputs = scope.locator('.crossword-native-input');
  for (const [index, word] of ['FACTURA', 'CODIGO', 'SALDO', 'PAGO'].entries()) {
    await crosswordInputs.nth(index).fill(word);
  }
  await scope.getByRole('button', { name: 'Validar crucigrama' }).click();
  await scope.getByText('Puntaje del crucigrama: 100%').waitFor();

  for (const word of ['SERVICIO', 'RECARGA', 'FACTURA', 'SALDO']) {
    await scope.locator('button.word-chip', { hasText: word }).first().click();
  }
  await scope.getByRole('button', { name: 'Confirmar sopa de letras' }).click();
  await scope.getByText(/Encontraste todas las palabras/).waitFor();
  await page.screenshot({ path: join(evidenceDir, '07-pagar-servicios.png') });
  return 'crucigrama 100 % y sopa de letras completa';
});

await check('Módulo simulación: envío guardado', async () => {
  const before = snapshotWrites();
  await openPage(`${baseUrl}/simulaciones`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-simulaciones');
  await scope.locator('#numero').fill('3001234567');
  await scope.locator('#monto').fill('50000');
  await scope.getByRole('button', { name: 'Enviar simulación de dinero' }).click();
  await scope.getByText('Dinero enviado correctamente').waitFor();
  await waitForCondition('POST de la simulación', () => writeCount('simulations') === before.simulations + 1, 15000);
  await page.screenshot({ path: join(evidenceDir, '08-simulacion.png') });
  return `simulación enviada (simulations: ${before.simulations} → ${writeCount('simulations')})`;
});

await check('Módulo encuesta: respuestas enviadas', async () => {
  const opsBefore = await readSyncedOps();
  const before = snapshotWrites();
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-encuestas');
  await scope.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  await pickRadio(scope, 'pregunta1', 'si');
  await pickRadio(scope, 'pregunta2', 'si');
  await scope.getByRole('button', { name: 'Enviar encuesta' }).click();
  const note = scope.locator('.status-note.survey-message');
  await note.waitFor();
  const text = (await note.textContent())?.trim() || '';
  assert(text.includes('Encuesta enviada'), `aviso inesperado: ${text}`);
  await waitForCondition('POST de la encuesta', () => writeCount('surveys') === before.surveys + 1, 15000);
  // Se guardan el ID y la huella de esta encuesta para los escenarios de duplicados.
  const newOps = (await readSyncedOps()).filter(op => !opsBefore.includes(op));
  firstSurveyId = (newOps.find(op => op.startsWith('id:')) || '').slice(3);
  firstSurveyFingerprint = newOps.find(op => op.startsWith('fp:survey:')) || '';
  assert(firstSurveyId, `no se registró el id de la encuesta en syncedOps: ${newOps.join(', ')}`);
  assert(firstSurveyFingerprint, `no se registró la huella de la encuesta en syncedOps: ${newOps.join(', ')}`);
  await page.screenshot({ path: join(evidenceDir, '09-encuesta-enviada.png') });
  return `${text} (surveys: ${before.surveys} → ${writeCount('surveys')})`;
});

await check('Encuesta duplicada con red: no se inserta de nuevo', async () => {
  const before = snapshotWrites();
  const attemptsBefore = postAttempts('surveys');
  const skippedBefore = (await skippedSyncLogs()).length;
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-encuestas');
  await scope.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  await pickRadio(scope, 'pregunta1', 'si');
  await pickRadio(scope, 'pregunta2', 'si');
  await scope.getByRole('button', { name: 'Enviar encuesta' }).click();
  const note = scope.locator('.status-note.survey-message');
  await note.waitFor();
  await page.waitForTimeout(1500);
  assert(writeCount('surveys') === before.surveys, `se reenvió la encuesta duplicada: surveys ${before.surveys} → ${writeCount('surveys')}`);
  assert(postAttempts('surveys') === attemptsBefore, `hubo un intento de POST duplicado: ${attemptsBefore} → ${postAttempts('surveys')}`);
  const ops = await readSyncedOps();
  assert(ops.includes(firstSurveyFingerprint), `falta la huella ${firstSurveyFingerprint} en syncedOps`);
  const skipped = await skippedSyncLogs();
  assert(skipped.length === skippedBefore + 1, `se esperaba 1 omisión registrada, hubo ${skipped.length - skippedBefore}`);
  const last = skipped[skipped.length - 1];
  assert(last.details?.tipo === 'survey', `la omisión no corresponde a la encuesta: ${JSON.stringify(last.details)}`);
  await page.screenshot({ path: join(evidenceDir, '09b-encuesta-duplicada-omitida.png') });
  return `sin POST nuevo (surveys=${writeCount('surveys')}); log: ${last.message}`;
}, 1500);

await check('Simulación duplicada con red: se guarda como historial', async () => {
  const before = snapshotWrites();
  await openPage(`${baseUrl}/simulaciones`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-simulaciones');
  await scope.locator('#numero').fill('3001234567');
  await scope.locator('#monto').fill('50000');
  await scope.getByRole('button', { name: 'Enviar simulación de dinero' }).click();
  await scope.getByText('Dinero enviado correctamente').waitFor();
  await waitForCondition('POST de la simulación repetida', () => writeCount('simulations') === before.simulations + 1, 15000);
  const ops = await readSyncedOps();
  const simulationFingerprints = ops.filter(op => op.startsWith('fp:simulation:'));
  assert(simulationFingerprints.length === 0, `las simulaciones no deben guardar huella de contenido: ${simulationFingerprints.join(', ')}`);
  await page.screenshot({ path: join(evidenceDir, '09c-simulacion-duplicada-historial.png') });
  return `simulations: ${before.simulations} → ${writeCount('simulations')} (mismo contenido, nueva fila a propósito)`;
});

await check('Progreso local del curso al 100 % en los 5 módulos', async () => {
  const progress = JSON.parse(await readLocal(`${expectedPrefix}progress:${testEmail}`) || '{}');
  const required = ['sendMoney', 'receivePayments', 'payServices', 'simulation', 'survey'];
  const detail = required.map(key => `${key}=${progress[key] ?? 0}`).join(', ');
  const missing = required.filter(key => (progress[key] ?? 0) < 1);
  assert(missing.length === 0, `módulos incompletos: ${missing.join(', ')} (${detail})`);
  return detail;
});

await check('Modo sin conexión: acciones duplicadas en cola y sincronizadas al reconectar', async () => {
  await openPage(`${baseUrl}/encuestas`);
  const encuestas = page.locator('app-encuestas');
  await encuestas.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();

  const postsBefore = snapshotWrites();
  const attemptsBefore = snapshotAttempts();
  const skippedBefore = (await skippedSyncLogs()).length;
  const queueBefore = await readQueue();
  assert(queueBefore.length === 0, `la cola debía estar vacía antes: ${queueBefore.length}`);

  await context.setOffline(true);
  try {
    // 1) Encuesta dos veces: dos elementos con el mismo contenido y distinto
    //    ID; al reconectar solo debe insertarse uno.
    await encuestas.getByText('No hay conexión').waitFor();
    await pickRadio(encuestas, 'pregunta1', 'no');
    await pickRadio(encuestas, 'pregunta2', 'no');
    for (const expected of [1, 2]) {
      await encuestas.getByRole('button', { name: 'Enviar encuesta' }).click();
      await encuestas.getByText('guardada localmente').waitFor();
      await waitForCondition(`cola con ${expected} encuesta(s)`, async () => (await readQueue()).length === expected, 15000);
    }

    // 2) Simulación dos veces: son historial; se encolan y se envían ambas.
    await openPage(`${baseUrl}/simulaciones`);
    const simulaciones = page.locator('app-simulaciones');
    await simulaciones.locator('#numero').fill('3001234567');
    await simulaciones.locator('#monto').fill('25000');
    for (const expected of [3, 4]) {
      await simulaciones.getByRole('button', { name: 'Enviar simulación de dinero' }).click();
      await simulaciones.getByText('Dinero enviado correctamente').waitFor();
      await waitForCondition(`cola con ${expected} elemento(s)`, async () => (await readQueue()).length === expected, 15000);
    }

    // 3) Certificado dos veces: dos elementos con el mismo contenido y
    //    distinto ID; al reconectar solo debe insertarse uno.
    await openPage(`${baseUrl}/certificados`);
    const certificados = page.locator('app-certificados');
    for (const expected of [5, 6]) {
      await certificados.getByRole('button', { name: 'Guardar certificado' }).click();
      await certificados.getByText('Certificado generado correctamente').waitFor();
      await waitForCondition(`cola con ${expected} elemento(s)`, async () => (await readQueue()).length === expected, 15000);
    }

    const queue = await readQueue();
    assert(queue.length === 6, `la cola debería tener 6 elementos: ${queue.length}`);
    const countBy = type => queue.filter(item => item.type === type).length;
    assert(countBy('survey') === 2, `se esperaban 2 encuestas en cola: ${countBy('survey')}`);
    assert(countBy('simulation') === 2, `se esperaban 2 simulaciones en cola: ${countBy('simulation')}`);
    assert(countBy('certificate') === 2, `se esperaban 2 certificados en cola: ${countBy('certificate')}`);
    assert(queue.every(item => item.userEmail === testEmail), 'hay elementos en cola de otro usuario');
    const queueSurveys = queue.filter(item => item.type === 'survey');
    assert(
      JSON.stringify(queueSurveys[0].data) === JSON.stringify(queueSurveys[1].data) && queueSurveys[0].id !== queueSurveys[1].id,
      'las dos encuestas en cola deben tener el mismo contenido y distinto ID'
    );
    const queueCertificates = queue.filter(item => item.type === 'certificate');
    assert(
      JSON.stringify(queueCertificates[0].data) === JSON.stringify(queueCertificates[1].data) && queueCertificates[0].id !== queueCertificates[1].id,
      'los dos certificados en cola deben tener el mismo contenido y distinto ID'
    );

    assert(postAttempts('surveys') === attemptsBefore.surveys, 'se intentó enviar la encuesta a Supabase estando sin conexión');
    assert(postAttempts('simulations') === attemptsBefore.simulations, 'se intentó enviar la simulación a Supabase estando sin conexión');
    assert(postAttempts('certificates') === attemptsBefore.certificates, 'se intentó enviar el certificado a Supabase estando sin conexión');
    assert(
      JSON.stringify(snapshotWrites()) === JSON.stringify(postsBefore),
      'se registraron escrituras en Supabase estando sin conexión'
    );
    await page.screenshot({ path: join(evidenceDir, '10a-offline-encolado.png') });
  } finally {
    await context.setOffline(false);
  }

  await waitForCondition('sincronización de la cola pendiente', async () => (await readQueue()).length === 0, 60000);
  const after = snapshotWrites();
  assert(after.surveys === postsBefore.surveys + 1, `se esperaba 1 POST de encuesta al reconectar: ${postsBefore.surveys} → ${after.surveys}`);
  assert(after.simulations === postsBefore.simulations + 2, `se esperaban 2 POST de simulación al reconectar: ${postsBefore.simulations} → ${after.simulations}`);
  assert(after.certificates === postsBefore.certificates + 1, `se esperaba 1 POST de certificado al reconectar: ${postsBefore.certificates} → ${after.certificates}`);
  const skipped = (await skippedSyncLogs()).slice(skippedBefore);
  const skippedTypes = skipped.map(entry => entry.details?.tipo).sort().join(',');
  assert(
    skipped.length === 2 && skippedTypes === 'certificate,survey',
    `se esperaban 2 omisiones al reconectar (encuesta y certificado), hubo ${skipped.length}: ${skippedTypes}`
  );
  await page.screenshot({ path: join(evidenceDir, '10-offline-sincronizado.png') });
  return `cola de 6 → insertados: encuesta=${after.surveys - postsBefore.surveys}, simulaciones=${after.simulations - postsBefore.simulations}, certificado=${after.certificates - postsBefore.certificates}; 2 duplicados omitidos`;
});

await check('Certificado duplicado con red: no se inserta de nuevo, incluso tras recargar', async () => {
  const before = snapshotWrites();
  const attemptsBefore = snapshotAttempts();
  const skippedBefore = (await skippedSyncLogs()).length;
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-certificados');
  await scope.getByRole('button', { name: 'Guardar certificado' }).click();
  await scope.getByText('Certificado generado correctamente').waitFor();
  await page.waitForTimeout(1500);
  assert(writeCount('certificates') > 0, 'no se observó POST /certificates exitoso en la fase sin conexión');
  assert(before.certificates === writeCount('certificates'), `se reenvió el certificado duplicado: certificates ${before.certificates} → ${writeCount('certificates')}`);
  assert(attemptsBefore.certificates === postAttempts('certificates'), `hubo un intento de POST duplicado de certificado: ${attemptsBefore.certificates} → ${postAttempts('certificates')}`);
  const skipped = await skippedSyncLogs();
  assert(skipped.length === skippedBefore + 1, `se esperaba 1 omisión de certificado, hubo ${skipped.length - skippedBefore}`);
  const last = skipped[skipped.length - 1];
  assert(last.details?.tipo === 'certificate', `la omisión no corresponde al certificado: ${JSON.stringify(last.details)}`);
  await page.screenshot({ path: join(evidenceDir, '11-certificado-guardado.png') });
  const statuses = apiWrites.filter(item => item.table === 'certificates').map(item => `HTTP ${item.status}`).join(', ');
  return `sin POST nuevo; certificates total=${writeCount('certificates')} (${statuses}); log: ${last.message}`;
}, 1500);

await check('Certificado: descarga del PDF', async () => {
  const scope = page.locator('app-certificados');
  // Se captura el error de la espera para no dejar una promesa rechazada sin
  // manejar si el clic falla antes de esperar la descarga.
  const downloadPromise = page
    .waitForEvent('download', { timeout: 60000 })
    .catch(error => ({ error }));
  await scope.getByRole('button', { name: 'Descargar certificado en PDF' }).click();
  const download = await downloadPromise;
  assert(!('error' in download), `no se produjo la descarga: ${download.error?.message}`);
  const pdfPath = join(evidenceDir, download.suggestedFilename());
  await download.saveAs(pdfPath);
  await scope.getByText('PDF descargado correctamente').waitFor();
  await page.screenshot({ path: join(evidenceDir, '12-certificado-pdf.png') });
  return `PDF guardado en ${pdfPath}`;
});

await check('Reintento de un ID ya sincronizado: se omite sin duplicar', async () => {
  const before = snapshotWrites();
  const attemptsBefore = snapshotAttempts();
  const skippedBefore = (await skippedSyncLogs()).length;
  const queue = await readQueue();
  // Reproduce un corte entre el HTTP 201 y el vaciado de la cola: el mismo
  // elemento (mismo ID) vuelve a quedar pendiente y se reintenta al recargar.
  const replayed = {
    id: firstSurveyId,
    userEmail: testEmail,
    type: 'survey',
    data: { respuesta1: 'si', respuesta2: 'si' },
    timestamp: Date.now()
  };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    `${expectedPrefix}pendingSyncQueue`,
    JSON.stringify([...queue, replayed])
  ]);
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
  await waitForCondition('vaciado de la cola con el elemento ya sincronizado', async () => (await readQueue()).length === 0, 60000);
  assert(writeCount('surveys') === before.surveys, `se insertó de nuevo la encuesta ya sincronizada: surveys ${before.surveys} → ${writeCount('surveys')}`);
  assert(postAttempts('surveys') === attemptsBefore.surveys, `hubo un intento de POST para el ID ya sincronizado: ${attemptsBefore.surveys} → ${postAttempts('surveys')}`);
  const skipped = await skippedSyncLogs();
  assert(skipped.length === skippedBefore + 1, `se esperaba 1 omisión por ID, hubo ${skipped.length - skippedBefore}`);
  const last = skipped[skipped.length - 1];
  assert(last.details?.id === firstSurveyId, `la omisión no corresponde al ID reintroducido: ${JSON.stringify(last.details)}`);
  await page.screenshot({ path: join(evidenceDir, '12b-reintento-mismo-id.png') });
  return `elemento ${firstSurveyId.slice(0, 8)}… reintroducido en la cola: sin POST nuevo y cola vacía`;
}, 1500);

await check('Otro usuario con el mismo contenido sí se envía (huella por usuario)', async () => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(testCedulaB);
  await register.locator('#email').fill(testEmailB);
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  await register.getByRole('button', { name: 'Crear cuenta' }).click();
  const note = register.locator('.status-note');
  await note.waitFor();
  const registerText = (await note.textContent())?.trim() || '';
  assert(registerText.includes('Cuenta creada'), `aviso inesperado: ${registerText}`);
  await page.waitForURL('**/login', { timeout: 15000 });
  await page.locator('app-register').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => undefined);
  // La página de login precarga el correo de la sesión anterior: se espera y luego se reemplaza.
  await page.waitForTimeout(1000);

  const login = page.locator('app-login');
  await login.locator('#email').fill(testEmailB);
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });

  const before = snapshotWrites();
  const attemptsBefore = postAttempts('surveys');
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-encuestas');
  await scope.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  await pickRadio(scope, 'pregunta1', 'si');
  await pickRadio(scope, 'pregunta2', 'si');
  await scope.getByRole('button', { name: 'Enviar encuesta' }).click();
  const surveyNote = scope.locator('.status-note.survey-message');
  await surveyNote.waitFor();
  const surveyText = (await surveyNote.textContent())?.trim() || '';
  assert(surveyText.includes('Encuesta enviada'), `aviso inesperado: ${surveyText}`);
  await waitForCondition('POST de la encuesta del segundo usuario', () => writeCount('surveys') === before.surveys + 1, 15000);
  assert(postAttempts('surveys') === attemptsBefore + 1, `se esperaba 1 intento de POST: ${attemptsBefore} → ${postAttempts('surveys')}`);
  const ops = await readSyncedOps();
  const surveyFingerprints = ops.filter(op => op.startsWith('fp:survey:'));
  assert(surveyFingerprints.includes(firstSurveyFingerprint), 'falta la huella del primer usuario');
  assert(surveyFingerprints.length >= 2, `debe haber huellas de encuesta de dos usuarios: ${surveyFingerprints.join(', ')}`);
  await page.screenshot({ path: join(evidenceDir, '12c-segundo-usuario.png') });
  return `mismo contenido con ${testEmailB}: surveys ${before.surveys} → ${writeCount('surveys')}; huellas fp:survey=${surveyFingerprints.length}`;
}, 1500);

await check('Monitoreo de 22 s sin errores de página', async () => {
  await page.waitForTimeout(22000);
  assert(pageErrors.length === 0, `errores de página: ${pageErrors.join(' | ')}`);
  return 'ciclo del sondeo periódico completado';
});

await check('Logs internos sin errores', async () => {
  const raw = await readLocal(`${expectedPrefix}ova-nequi-diagnostic-logs`);
  const entries = raw ? JSON.parse(raw) : [];
  appLogEntries = entries;
  const byLevel = entries.reduce((acc, entry) => {
    acc[entry.level] = (acc[entry.level] || 0) + 1;
    return acc;
  }, {});
  const errorEntries = entries.filter(entry => entry.level === 'error');
  assert(errorEntries.length === 0, `errores en el log: ${errorEntries.map(entry => entry.message).join(' | ')}`);
  return `entradas: ${entries.length} (${Object.entries(byLevel).map(([level, count]) => `${level}=${count}`).join(', ') || 'sin entradas'})`;
});

await page.screenshot({ path: join(evidenceDir, '13-final.png') });
const syncedOpsAtEnd = await readSyncedOps();
const skippedSyncAtEnd = (await skippedSyncLogs()).map(entry => ({
  id: entry.details?.id,
  tipo: entry.details?.tipo,
  usuario: entry.details?.usuario,
  timestamp: entry.timestamp
}));
await context.close();
await browser.close();

const summary = {
  baseUrl,
  expectedPrefix,
  testEmail,
  testEmailB,
  evidenceDir,
  memory: { atStart: memoryAtStart, atEnd: memorySample() },
  results,
  supabaseHosts: [...supabaseHosts],
  apiWrites,
  apiRequests,
  syncedOps: syncedOpsAtEnd,
  skippedSyncLogs: skippedSyncAtEnd,
  consoleErrors,
  consoleWarnings,
  pageErrors,
  failedRequests,
  httpErrors
};
writeFileSync(join(evidenceDir, 'resumen.json'), JSON.stringify(summary, null, 2));
writeFileSync(join(evidenceDir, 'logs-aplicacion.json'), JSON.stringify(appLogEntries, null, 2));

console.log('\n===== RESUMEN =====');
console.log(`URL: ${baseUrl}`);
console.log(`Usuario de prueba: ${testEmail}`);
console.log(`Segundo usuario de prueba: ${testEmailB}`);
console.log(`Evidencias: ${evidenceDir}`);
console.log(`Memoria: total ${summary.memory.atEnd.totalMb} MB, libre al inicio ${summary.memory.atStart.freeMb} MB, libre al final ${summary.memory.atEnd.freeMb} MB`);
for (const result of results) {
  console.log(`${result.ok ? 'OK  ' : 'FAIL'} ${result.name}${result.detail ? ` :: ${result.detail}` : ''}`);
}
const tail = logTail > 0 ? appLogEntries.slice(-logTail) : appLogEntries;
console.log(`\nLogs de la aplicación (${tail.length} de ${appLogEntries.length}; E2E_LOG_TAIL=0 para todos):`);
for (const entry of tail) {
  console.log(`  [${entry.level}] ${entry.source}: ${entry.message}`);
}
console.log(`Supabase observado: ${[...supabaseHosts].join(', ') || 'ninguno'}`);
console.log(`Escrituras API: ${apiWrites.map(item => `${item.table}=${item.status}`).join(', ') || 'ninguna'}`);
console.log(`Intentos POST API: ${apiRequests.map(item => item.table).join(', ') || 'ninguno'}`);
console.log(`Envíos omitidos por idempotencia: ${skippedSyncAtEnd.length}`);
skippedSyncAtEnd.forEach(entry => console.log(`  omitido: ${entry.tipo} ${String(entry.id).slice(0, 8)}… (${entry.usuario})`));
console.log(`syncedOps: ${syncedOpsAtEnd.length} entradas`);
console.log(`Errores de consola: ${consoleErrors.length}`);
consoleErrors.forEach(entry => console.log(`  consola: ${entry}`));
console.log(`Errores de página: ${pageErrors.length}`);
pageErrors.forEach(entry => console.log(`  página: ${entry}`));
console.log(`Peticiones fallidas: ${failedRequests.length}`);
failedRequests.forEach(entry => console.log(`  fallida: ${entry}`));
console.log(`Respuestas HTTP >= 400: ${httpErrors.length}`);
httpErrors.forEach(entry => console.log(`  http: ${entry}`));

const expectedHttp = entry => /^\d{3} .*\/rest\/v1\/\?probe=/.test(entry);
const unexpectedHttp = httpErrors.filter(entry => !expectedHttp(entry));
// ERR_INTERNET_DISCONNECTED es esperado mientras la prueba se pone en modo sin conexión.
const transientNet = /net::ERR_CONNECTION_RESET|net::ERR_CONNECTION_REFUSED|net::ERR_EMPTY_RESPONSE|net::ERR_INTERNET_DISCONNECTED/;
const environmentNetIssues = failedRequests.filter(entry => transientNet.test(entry));
const transientConsole = consoleErrors.filter(entry => /Failed to load resource: net::ERR_CONNECTION_RESET|Failed to load resource: net::ERR_INTERNET_DISCONNECTED/.test(entry));
const unexpectedFailed = failedRequests.filter(entry => !entry.includes('net::ERR_ABORTED') && !transientNet.test(entry));
// El sondeo de conectividad usa la raíz de Supabase, que responde 401/504 según el gateway.
const probeConsole = consoleErrors.filter(entry => /Failed to load resource: the server responded with a status of (401|504)/.test(entry));
const unexpectedConsole = consoleErrors.filter(entry =>
  !/Failed to load resource: the server responded with a status of (401|504)/.test(entry) &&
  !/Failed to load resource: net::ERR_CONNECTION_RESET/.test(entry) &&
  !/Failed to load resource: net::ERR_INTERNET_DISCONNECTED/.test(entry)
);

console.log(`\nIncidencias de red transitorias (no cuentan como fallo): ${environmentNetIssues.length + transientConsole.length}.`);
console.log(`Mensajes de consola del sondeo de conectividad (esperados): ${probeConsole.length}.`);

const failures =
  results.filter(result => !result.ok).length +
  pageErrors.length +
  unexpectedFailed.length +
  unexpectedHttp.length +
  unexpectedConsole.length;
console.log(failures === 0 ? '\nRESULTADO: OK' : `\nRESULTADO: FALLOS (${failures})`);
process.exit(failures === 0 ? 0 : 1);
