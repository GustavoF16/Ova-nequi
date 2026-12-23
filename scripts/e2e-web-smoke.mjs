// Prueba E2E completa del curso con navegador visible.
// Uso: node scripts/e2e-web-smoke.mjs
// Variables opcionales: E2E_BASE_URL, E2E_STORAGE_PREFIX, E2E_SUPABASE_HOST.
//
// Recorrido: carga, guards, registro, login, los cinco módulos obligatorios
// (enviar dinero, recibir pagos, pagar servicios, simulación y encuesta),
// verificación del progreso local, generación del certificado (escritura en
// Supabase + PDF) y revisión de logs internos. Cada paso se ejecuta lento y se
// registra; guarda capturas y un resumen JSON en la carpeta de evidencias.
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
let appLogEntries = [];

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
    const host = new URL(request.url()).hostname;
    if (host.endsWith('supabase.co')) supabaseHosts.add(host);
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
  await openPage(`${baseUrl}/simulaciones`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-simulaciones');
  await scope.locator('#numero').fill('3001234567');
  await scope.locator('#monto').fill('50000');
  await scope.getByRole('button', { name: 'Enviar simulación de dinero' }).click();
  await scope.getByText('Dinero enviado correctamente').waitFor();
  await page.screenshot({ path: join(evidenceDir, '08-simulacion.png') });
  return 'simulación enviada';
});

await check('Módulo encuesta: respuestas enviadas', async () => {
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
  await page.screenshot({ path: join(evidenceDir, '09-encuesta-enviada.png') });
  return text;
});

await check('Progreso local del curso al 100 % en los 5 módulos', async () => {
  const progress = JSON.parse(await readLocal(`${expectedPrefix}progress:${testEmail}`) || '{}');
  const required = ['sendMoney', 'receivePayments', 'payServices', 'simulation', 'survey'];
  const detail = required.map(key => `${key}=${progress[key] ?? 0}`).join(', ');
  const missing = required.filter(key => (progress[key] ?? 0) < 1);
  assert(missing.length === 0, `módulos incompletos: ${missing.join(', ')} (${detail})`);
  return detail;
});

await check('Modo sin conexión: tres acciones en cola y sincronizadas al reconectar', async () => {
  await openPage(`${baseUrl}/encuestas`);
  const encuestas = page.locator('app-encuestas');
  await encuestas.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();

  const postsBefore = {
    surveys: apiWrites.filter(item => item.table === 'surveys').length,
    simulations: apiWrites.filter(item => item.table === 'simulations').length,
    certificates: apiWrites.filter(item => item.table === 'certificates').length
  };
  const queueBefore = JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
  assert(queueBefore.length === 0, `la cola debía estar vacía antes: ${queueBefore.length}`);

  await context.setOffline(true);
  try {
    // 1) Encuesta: se guarda localmente y se encola.
    await encuestas.getByText('No hay conexión').waitFor();
    await pickRadio(encuestas, 'pregunta1', 'no');
    await pickRadio(encuestas, 'pregunta2', 'no');
    await encuestas.getByRole('button', { name: 'Enviar encuesta' }).click();
    await encuestas.getByText('guardada localmente').waitFor();

    // 2) Simulación: se guarda localmente y se encola.
    await openPage(`${baseUrl}/simulaciones`);
    const simulaciones = page.locator('app-simulaciones');
    await simulaciones.locator('#numero').fill('3001234567');
    await simulaciones.locator('#monto').fill('25000');
    await simulaciones.getByRole('button', { name: 'Enviar simulación de dinero' }).click();
    await simulaciones.getByText('Dinero enviado correctamente').waitFor();

    // 3) Certificado: se guarda localmente y se encola.
    await openPage(`${baseUrl}/certificados`);
    const certificados = page.locator('app-certificados');
    await certificados.getByRole('button', { name: 'Guardar certificado' }).click();
    await certificados.getByText('Certificado generado correctamente').waitFor();

    const queue = JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
    const types = queue.map(item => item.type);
    assert(queue.length >= 3, `la cola debería tener al menos 3 elementos: ${queue.length}`);
    for (const type of ['survey', 'simulation', 'certificate']) {
      assert(types.includes(type), `falta ${type} en la cola (${types.join(', ')})`);
    }
    assert(apiWrites.filter(item => item.table === 'surveys').length === postsBefore.surveys, 'se envió la encuesta a Supabase estando sin conexión');
    assert(apiWrites.filter(item => item.table === 'simulations').length === postsBefore.simulations, 'se envió la simulación a Supabase estando sin conexión');
    assert(apiWrites.filter(item => item.table === 'certificates').length === postsBefore.certificates, 'se envió el certificado a Supabase estando sin conexión');
  } finally {
    await context.setOffline(false);
  }

  await waitForCondition('sincronización de la cola pendiente', async () => {
    const queue = JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
    return queue.length === 0;
  }, 60000);
  for (const table of ['surveys', 'simulations', 'certificates']) {
    const synced = apiWrites.filter(item => item.table === table && item.status >= 200 && item.status < 300).length;
    assert(synced > postsBefore[table], `no se sincronizó ${table} al reconectar`);
  }
  await page.screenshot({ path: join(evidenceDir, '10-offline-sincronizado.png') });
  return 'encuesta, simulación y certificado guardados sin conexión y sincronizados al reconectar';
});

await check('Certificado: escritura en Supabase', async () => {
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-certificados');
  await scope.getByRole('button', { name: 'Guardar certificado' }).click();
  await scope.getByText('Certificado generado correctamente').waitFor();
  assert(writeCount('certificates') > 0, 'no se observó POST /certificates exitoso');
  await page.screenshot({ path: join(evidenceDir, '11-certificado-guardado.png') });
  return apiWrites.filter(item => item.table === 'certificates').map(item => `HTTP ${item.status}`).join(', ');
});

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
await context.close();
await browser.close();

const summary = {
  baseUrl,
  expectedPrefix,
  testEmail,
  evidenceDir,
  memory: { atStart: memoryAtStart, atEnd: memorySample() },
  results,
  supabaseHosts: [...supabaseHosts],
  apiWrites,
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
const transientNet = /net::ERR_CONNECTION_RESET|net::ERR_CONNECTION_REFUSED|net::ERR_EMPTY_RESPONSE/;
const environmentNetIssues = failedRequests.filter(entry => transientNet.test(entry));
const transientConsole = consoleErrors.filter(entry => /Failed to load resource: net::ERR_CONNECTION_RESET/.test(entry));
const unexpectedFailed = failedRequests.filter(entry => !entry.includes('net::ERR_ABORTED') && !transientNet.test(entry));
// El sondeo de conectividad usa la raíz de Supabase, que responde 401/504 según el gateway.
const probeConsole = consoleErrors.filter(entry => /Failed to load resource: the server responded with a status of (401|504)/.test(entry));
const unexpectedConsole = consoleErrors.filter(entry =>
  !/Failed to load resource: the server responded with a status of (401|504)/.test(entry) &&
  !/Failed to load resource: net::ERR_CONNECTION_RESET/.test(entry)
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
