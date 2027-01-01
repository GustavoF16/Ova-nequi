// Prueba E2E completa del curso sobre la APK Android (emulador o teléfono
// físico conectado por adb).
// Uso: npm run test:e2e:apk  (o node scripts/e2e-apk-smoke.mjs).
// Con guardián de avance y aviso periódico:
//   powershell -ExecutionPolicy Bypass -File scripts/run-e2e-apk.ps1
// Requisitos: adb, la APK debug instalada (p. ej. app-integration-debug.apk)
// y la depuración de WebView habilitada (la APK debug la habilita sola).
// Variable OBLIGATORIA: OVA_E2E_PASSWORD_<AMBIENTE> (p. ej.
// OVA_E2E_PASSWORD_INTEGRATION) con la contraseña vigente de la cuenta Gmail E2E
// del ambiente (scripts/lib/e2e-accounts.mjs). Nunca se guarda en el repo ni en
// evidencias.
// Variables opcionales: E2E_APK_PACKAGE, E2E_APK_SERIAL, E2E_APK_PATH,
// E2E_APK_KEEP_DATA, E2E_CDP_PORT, E2E_KEEP_FORWARD, E2E_LOG_TAIL,
// E2E_PAGE_TIMEOUT, ADB_PATH, E2E_BASE_URL, E2E_STORAGE_PREFIX,
// E2E_SUPABASE_HOST, E2E_RESOLVE_ONLY.
// Documentación: docs/35-e2e-apk-smoke.md
//
// La WebView de la APK se controla por CDP
// (`adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` +
// `chromium.connectOverCDP`). En la APK los datos de la app viven en SQLite
// (tabla storage) y SecureStorage (login, user:*); solo los logs de diagnóstico
// usan localStorage. Se recorre el curso completo, se intentan duplicados para
// validar la idempotencia (con y sin conexión), se prueban el PDF y la
// exportación de logs nativos y se guardan capturas y un resumen JSON.
import { chromium } from 'playwright';
import { traerEmuladorAlFrente } from './lib/e2e-browser.mjs';
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { freemem, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  CUENTAS_E2E,
  aliasE2E,
  aliasSegundoUsuario,
  resolverPasswordE2E,
  vinculacionCompletaEnPerfil
} from './lib/e2e-accounts.mjs';
import { resumirAutorizacion } from './lib/e2e-auth-request.mjs';
import { ejecutarNegativasRls, ejecutarLecturaPropia, resumirEscriturasA1 } from './e2e-auth-steps.mjs';
import { verificarEvidencias, TIPO_SECRETO } from './lib/auth-sanitize.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environmentsConfig = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// --- ADB --------------------------------------------------------------------
const defaultAdb = process.env.ADB_PATH
  || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe');
const adbPath = existsSync(defaultAdb) ? defaultAdb : 'adb';

const adbRun = (args, options = {}) => {
  try {
    return execFileSync(adbPath, args, {
      encoding: 'utf8',
      input: options.input,
      timeout: options.timeout ?? 120000,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (error) {
    if (options.allowFail) {
      return `${error.stdout || ''}${error.stderr || ''}`;
    }
    const detail = `${error.stdout || ''}${error.stderr || ''}`.trim() || error.message;
    throw new Error(`adb ${args.join(' ')} falló: ${detail}`);
  }
};

const deviceLines = adbRun(['devices', '-l'])
  .split(/\r?\n/)
  .slice(1)
  .map(line => line.trim())
  .filter(Boolean);
const connectedDevices = deviceLines
  .map(line => {
    const [serial, state] = line.split(/\s+/);
    return { serial, state, line };
  })
  .filter(item => item.state === 'device');

if (!connectedDevices.length) {
  throw new Error(
    'No hay ningún dispositivo Android conectado. Conecta el teléfono con la depuración USB autorizada o arranca el emulador (ver docs/33). Visto: '
    + (deviceLines.map(item => item.line).join(' | ') || 'ninguno')
  );
}

let selectedDevice;
if (process.env.E2E_APK_SERIAL) {
  selectedDevice = connectedDevices.find(item => item.serial === process.env.E2E_APK_SERIAL);
  if (!selectedDevice) {
    throw new Error(`El dispositivo ${process.env.E2E_APK_SERIAL} no está conectado (disponibles: ${connectedDevices.map(item => item.serial).join(', ')})`);
  }
} else if (connectedDevices.length === 1) {
  selectedDevice = connectedDevices[0];
} else {
  throw new Error(`Hay varios dispositivos conectados; define E2E_APK_SERIAL con uno de: ${connectedDevices.map(item => item.serial).join(', ')}`);
}

const serial = selectedDevice.serial;
const isEmulator = /^emulator-/.test(serial);
// Si es el emulador, trae su ventana al frente para que la corrida se vea.
if (isEmulator) traerEmuladorAlFrente();
const adb = (args, options = {}) => adbRun(['-s', serial, ...args], options);
const adbShell = (command, options = {}) => adb(['shell', command], options);

// --- Paquete de la APK y ambiente ------------------------------------------
const packageCandidates = [
  'io.github.gustavof16.ovanequi.integration',
  'io.github.gustavof16.ovanequi.laboratory',
  'io.github.gustavof16.ovanequi'
];
const PAQUETES_POR_AMBIENTE = {
  Integration: 'io.github.gustavof16.ovanequi.integration',
  Laboratory: 'io.github.gustavof16.ovanequi.laboratory',
  main: 'io.github.gustavof16.ovanequi'
};

// applicationId del .apk indicado (aapt de build-tools), para no instalar y
// probar por error una APK de otro ambiente.
function paqueteDelApk(ruta) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  const buildTools = sdk ? join(sdk, 'build-tools') : '';
  const aapt = existsSync(buildTools)
    ? readdirSync(buildTools).sort().reverse().map(v => join(buildTools, v, 'aapt')).find(existsSync)
    : undefined;
  if (!aapt) return undefined;
  const badging = execFileSync(aapt, ['dump', 'badging', ruta], { encoding: 'utf8' });
  return /package: name='([^']+)'/.exec(badging)?.[1];
}

if (process.env.E2E_APK_PATH) {
  const ambienteDelArchivo = process.env.E2E_ENVIRONMENT
    ? Object.keys(PAQUETES_POR_AMBIENTE).find(n => n.toLowerCase() === process.env.E2E_ENVIRONMENT.toLowerCase())
    : undefined;
  const esperado = ambienteDelArchivo ? PAQUETES_POR_AMBIENTE[ambienteDelArchivo] : undefined;
  const delArchivo = paqueteDelApk(process.env.E2E_APK_PATH);
  if (esperado && delArchivo && delArchivo !== esperado) {
    throw new Error(
      `E2E_APK_PATH es de ${delArchivo}, pero el ambiente ${ambienteDelArchivo} usa ${esperado}.`
    );
  }
  console.log(`Instalando APK: ${process.env.E2E_APK_PATH}${delArchivo ? ` (${delArchivo})` : ''}`);
  console.log(adb(['install', '-r', process.env.E2E_APK_PATH], { timeout: 300000 }).trim());
}

const installedPackages = adbShell('pm list packages io.github.gustavof16.ovanequi')
  .split(/\r?\n/)
  .map(line => line.replace(/^package:/, '').trim())
  .filter(Boolean);

const installedCandidates = packageCandidates.filter(candidate => installedPackages.includes(candidate));
const requestedPackage = process.env.E2E_APK_PACKAGE;
const ambienteSolicitado = process.env.E2E_ENVIRONMENT
  ? Object.keys(PAQUETES_POR_AMBIENTE).find(nombre => nombre.toLowerCase() === process.env.E2E_ENVIRONMENT.toLowerCase())
  : undefined;
if (process.env.E2E_ENVIRONMENT && !ambienteSolicitado) {
  throw new Error(`E2E_ENVIRONMENT no soportado: ${process.env.E2E_ENVIRONMENT} (usa Integration, Laboratory o main).`);
}
const pkgDelAmbiente = ambienteSolicitado ? PAQUETES_POR_AMBIENTE[ambienteSolicitado] : undefined;
if (requestedPackage && pkgDelAmbiente && requestedPackage !== pkgDelAmbiente) {
  throw new Error(
    `E2E_APK_PACKAGE (${requestedPackage}) no corresponde al ambiente ${ambienteSolicitado} (${pkgDelAmbiente}).`
  );
}
if (pkgDelAmbiente && !installedPackages.includes(pkgDelAmbiente)) {
  throw new Error(
    `La APK del ambiente ${ambienteSolicitado} (${pkgDelAmbiente}) no está instalada (instaladas: ${installedPackages.join(', ') || 'ninguna'}).`
  );
}
if (!requestedPackage && !pkgDelAmbiente && installedCandidates.length > 1) {
  throw new Error(
    `Hay varias APK de OVA Nequi instaladas (${installedCandidates.join(', ')}). Define E2E_APK_PACKAGE o E2E_ENVIRONMENT.`
  );
}

const pkg = requestedPackage || pkgDelAmbiente || installedCandidates[0];
if (!pkg || !installedPackages.includes(pkg)) {
  throw new Error(
    requestedPackage
      ? `La APK ${requestedPackage} no está instalada (instaladas: ${installedPackages.join(', ') || 'ninguna'}).`
      : `No está instalada ninguna APK de OVA Nequi (instaladas: ${installedPackages.join(', ') || 'ninguna'}). Instálala con "adb install -r <apk>" o define E2E_APK_PATH.`
  );
}

const environmentKey = pkg.endsWith('.integration')
  ? 'Integration'
  : pkg.endsWith('.laboratory')
    ? 'Laboratory'
    : 'main';
const environmentEntry = environmentsConfig[environmentKey];
if (!environmentEntry) {
  throw new Error(`Ambiente no configurado en supabase/environments.json: ${environmentKey}`);
}

// Capacitor Android sirve la app en https://localhost mediante su servidor local.
const baseUrl = process.env.E2E_BASE_URL || 'https://localhost';
const expectedPrefix = process.env.E2E_STORAGE_PREFIX || `ova-nequi:${environmentEntry.namespace}:`;
const expectedSupabaseHost = process.env.E2E_SUPABASE_HOST || new URL(environmentEntry.url).hostname;
// El nombre que se muestra en los títulos es el namespace (integration, laboratory, main).
const environmentName = expectedPrefix.split(':')[1] || environmentEntry.namespace;
const dbName = `ova_nequi_db_${environmentEntry.namespace}`;
const cdpPort = Number(process.env.E2E_CDP_PORT || 9222);
const keepData = process.env.E2E_APK_KEEP_DATA === '1';
const keepForward = process.env.E2E_KEEP_FORWARD === '1';
const pageTimeout = Number(process.env.E2E_PAGE_TIMEOUT || 45000);

// Al terminar (también si la prueba falla) se retira el reenvío local del puerto
// CDP que haya creado esta corrida. Con E2E_KEEP_FORWARD=1 se conserva para
// inspeccionar la WebView después. Se registra solo cuando se crea el reenvío,
// para no tocar un forward ajeno en una ejecución que no llega a usarlo (por
// ejemplo E2E_RESOLVE_ONLY=1).
let forwardCleanupRegistered = false;
const registerForwardCleanup = () => {
  if (keepForward || forwardCleanupRegistered) return;
  forwardCleanupRegistered = true;
  process.once('exit', () => {
    adb(['forward', '--remove', `tcp:${cdpPort}`], { allowFail: true, timeout: 15000 });
  });
};

const deviceInfo = {
  serial,
  kind: isEmulator ? 'emulator' : 'physical',
  manufacturer: adbShell('getprop ro.product.manufacturer', { allowFail: true }).trim(),
  model: adbShell('getprop ro.product.model', { allowFail: true }).trim(),
  android: adbShell('getprop ro.build.version.release', { allowFail: true }).trim(),
  sdk: adbShell('getprop ro.build.version.sdk', { allowFail: true }).trim(),
  package: pkg,
  environment: environmentKey
};

if (process.env.E2E_RESOLVE_ONLY === '1') {
  console.log(JSON.stringify({
    device: deviceInfo,
    baseUrl,
    expectedPrefix,
    expectedSupabaseHost,
    dbName
  }, null, 2));
  process.exit(0);
}

// Cuántas entradas finales del log de la app se imprimen; 0 = todas.
const logTail = Number(process.env.E2E_LOG_TAIL ?? 100);

const stamp = Date.now();
// Identidad E2E del ambiente (scripts/lib/e2e-accounts.mjs): una cuenta Gmail
// por ambiente. La contraseña vigente se suministra por la variable de entorno
// OVA_E2E_PASSWORD_<AMBIENTE> y nunca se escribe en el repo ni en evidencias.
const testEmail = CUENTAS_E2E[environmentKey];
if (!testEmail) {
  throw new Error(`No hay cuenta E2E configurada para el ambiente ${environmentKey} (scripts/lib/e2e-accounts.mjs).`);
}
let testPassword;
try {
  testPassword = resolverPasswordE2E(environmentKey);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const testCedula = String(10000000 + (stamp % 89999999));
// Segundo usuario de prueba: alias +usuario2 de la misma cuenta Gmail (identidad
// distinta en Supabase, mismo buzón; hay que confirmar su correo una vez).
const testEmailB = aliasSegundoUsuario(testEmail);
const testCedulaB = String(20000000 + (stamp % 79999999));
// Contraseña incorrecta DISTINTA de la real (para el caso de login fallido).
const wrongTestPassword = testPassword === 'Clave9999' ? 'Clave8888' : 'Clave9999';
// Tokens/secretos que nunca deben aparecer en la evidencia
const secretosE2E = [
  { valor: testPassword, tipo: TIPO_SECRETO.PASSWORD },
  { valor: environmentEntry.anonKey, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];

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
// Último access token observado en una escritura legítima (solo en memoria para
// las pruebas negativas de RLS; NUNCA se imprime ni se escribe en la evidencia).
let ultimoAccessToken = '';
// Tokens por uid SOLO en memoria (para la comprobación T16 de lectura propia);
// nunca se escriben en el resumen ni en la evidencia.
const tokensPorUid = new Map();
let appLogEntries = [];
// Operaciones de la primera encuesta en línea, usadas por los escenarios de duplicados.
let firstSurveyId = '';
let firstSurveyFingerprint = '';
// Descargas iniciadas por la página (PDF del certificado, exportación de logs).
let downloadsCount = 0;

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
  try {
    if (page && !page.isClosed()) await page.waitForTimeout(pauseMs);
  } catch {
    // Si la WebView cambió de target, el siguiente paso reconecta.
  }
};

// --- Arranque de la APK y conexión CDP a la WebView -----------------------
if (!keepData) {
  const cleared = adbShell(`pm clear ${pkg}`);
  console.log(`Datos de la app limpiados (pm clear ${pkg}): ${cleared.trim()}`);
}
adbShell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`, { allowFail: true, timeout: 60000 });

let browser = null;
let context = null;
let page = null;
const attachedPages = new WeakSet();

const attachPageListeners = targetPage => {
  if (attachedPages.has(targetPage)) return;
  attachedPages.add(targetPage);

  targetPage.on('console', message => {
    const type = message.type();
    const text = message.text();
    // Se guarda también la URL del mensaje: permite atribuir los avisos de la WebView
    // (p. ej. la portada por defecto de los <video>) al recurso que los origina.
    const locationUrl = message.location?.()?.url || '';
    if (type === 'error') consoleErrors.push(`${text}${locationUrl ? ` :: ${locationUrl}` : ''} @ ${iso()}`);
    if (type === 'warning') consoleWarnings.push(`${text} @ ${iso()}`);
    const preview = text.length > 180 ? `${text.slice(0, 180)}…` : text;
    console.log(`  [consola:${type}] ${preview}`);
  });
  targetPage.on('pageerror', error => pageErrors.push(`${error.message} @ ${iso()}`));
  targetPage.on('download', () => {
    downloadsCount += 1;
  });
  targetPage.on('requestfailed', request =>
    failedRequests.push(`${request.method()} ${request.url()} :: ${request.failure()?.errorText} @ ${iso()}`)
  );
  targetPage.on('response', response => {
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
  targetPage.on('request', request => {
    try {
      const url = new URL(request.url());
      if (url.hostname.endsWith('supabase.co')) supabaseHosts.add(url.hostname);
      if (request.method() === 'POST' && /^\/rest\/v1\/(surveys|simulations|certificates)$/.test(url.pathname)) {
        let body = null;
        try {
          body = request.postDataJSON();
        } catch {
          body = null;
        }
        const authorization = request.headers()['authorization'] || '';
        // Solo se guarda la clasificación (¿Bearer?, ¿JWT?, ¿clave anon?, sub, user_id);
        // el token completo nunca entra en el resumen ni en la evidencia.
        const firma = resumirAutorizacion({ authorization, body, anonKey: environmentEntry.anonKey });
        apiRequests.push({ table: url.pathname.split('/').pop(), at: iso(), ...firma });
        if (firma.esJwt && !firma.esClaveAnon && authorization.startsWith('Bearer ')) {
          const token = authorization.slice('Bearer '.length).trim();
          ultimoAccessToken = token;
          if (firma.jwtSub) tokensPorUid.set(firma.jwtSub, token);
        }
      }
    } catch {
      // URL no parseable: no es relevante.
    }
  });
};

const findAppPid = () => adbShell(`pidof ${pkg}`, { allowFail: true }).trim().split(/\s+/).filter(Boolean)[0] || '';

const forwardDevtools = async (timeoutMs = 180000) => {
  const deadline = Date.now() + timeoutMs;
  let lastPid = '';
  while (Date.now() < deadline) {
    const pid = findAppPid();
    if (pid) {
      lastPid = pid;
      const unix = adbShell('cat /proc/net/unix', { allowFail: true });
      if (unix.includes(`@webview_devtools_remote_${pid}`)) {
        adb(['forward', '--remove', `tcp:${cdpPort}`], { allowFail: true });
        adb(['forward', `tcp:${cdpPort}`, `localabstract:webview_devtools_remote_${pid}`]);
        registerForwardCleanup();
        console.log(`  [cdp] WebView de ${pkg} (pid ${pid}) reenviada a tcp:${cdpPort}`);
        return pid;
      }
    }
    await sleep(1000);
  }
  throw new Error(`No apareció el socket webview_devtools_remote_${lastPid || '<pid>'} de ${pkg}`);
};

const waitForCdpEndpoint = async (timeoutMs = 120000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      if (response.ok) {
        const list = await response.json();
        if (list.some(item => item.type === 'page')) {
          return list;
        }
      }
    } catch {
      // La WebView aún no responde: reintentar.
    }
    await sleep(1000);
  }
  throw new Error(`El endpoint CDP http://127.0.0.1:${cdpPort}/json/list no respondió`);
};

const connectCdp = async () => {
  try {
    await browser?.close();
  } catch {
    // Se ignora el cierre del cliente anterior.
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  context = browser.contexts()[0];
  page = context?.pages()?.[0];
  if (!page) {
    throw new Error('La conexión CDP no expone ninguna página (WebView)');
  }
  page.setDefaultTimeout(pageTimeout);
  attachPageListeners(page);
  console.log(`  [cdp] conectado a ${page.url()}`);
};

const ensurePage = async () => {
  if (!page || page.isClosed()) {
    console.log('  [cdp] la WebView cambió de target; reconectando...');
    await connectCdp();
  }
};

const ensureDevice = async () => {
  if (context && page && !page.isClosed()) return;
  if (!findAppPid()) {
    console.log('  [apk] la app no está corriendo; lanzando de nuevo');
    adbShell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`, { allowFail: true, timeout: 60000 });
  }
  await forwardDevtools();
  await waitForCdpEndpoint();
  await connectCdp();
};

// Reintenta una navegación si la WebView aún está cargando o el proceso se reinició.
const openPage = async (url, options = {}) => {
  await ensurePage();
  const opts = { waitUntil: 'domcontentloaded', timeout: pageTimeout, ...options };
  try {
    return await page.goto(url, opts);
  } catch (error) {
    if (/Target page, context or browser has been closed|Target closed/i.test(error.message)) {
      console.log(`  [cdp] target cerrado durante ${url}; reconectando y reintentando`);
      await ensureDevice();
      return page.goto(url, opts);
    }
    if (!/ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE|ERR_ABORTED/.test(error.message)) {
      throw error;
    }
    console.log(`  [reintento] ${url}: ${error.message.split('\n')[0]}`);
    await page.waitForTimeout(2000);
    return page.goto(url, opts);
  }
};

await forwardDevtools();
await waitForCdpEndpoint();
await connectCdp();

const pickRadio = async (scope, name, value) => {
  const radio = scope.locator(`input[name="${name}"][value="${value}"]`);
  try {
    await radio.check();
  } catch {
    await radio.check({ force: true });
  }
};

const loginKey = `${expectedPrefix}login`;
const diagnosticLogsKey = `${expectedPrefix}ova-nequi-diagnostic-logs`;
const diagnosticSessionKey = `${expectedPrefix}ova-nequi-diagnostic-session`;
const devEchoKey = `${expectedPrefix}ova-nequi-dev-echo`;
const securePrefix = 'capacitor-storage_';

// En la APK los datos de la app viven en SQLite (tabla storage) y SecureStorage
// (login, user:*); solo los logs de diagnóstico usan localStorage.
const isSecureKey = key => key === loginKey || key.startsWith(`${expectedPrefix}user:`);
const isLocalStorageKey = key =>
  key === diagnosticLogsKey || key === diagnosticSessionKey || key === devEchoKey;

const readLocalStorage = async key => {
  await ensurePage();
  return page.evaluate(k => localStorage.getItem(k), key);
};
const writeLocalStorage = async (key, value) => {
  await ensurePage();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);
};
const readSecure = async key => {
  await ensurePage();
  return page.evaluate(async prefixedKey => {
    const plugin = window.Capacitor?.Plugins?.SecureStorage;
    if (!plugin) throw new Error('SecureStorage no está disponible en la WebView');
    const result = await plugin.internalGetItem({ prefixedKey, sync: false });
    return result?.data ?? null;
  }, `${securePrefix}${key}`);
};
const writeSecure = async (key, value) => {
  await ensurePage();
  await page.evaluate(async ({ prefixedKey, data }) => {
    const plugin = window.Capacitor?.Plugins?.SecureStorage;
    if (!plugin) throw new Error('SecureStorage no está disponible en la WebView');
    await plugin.internalSetItem({ prefixedKey, data, sync: false, access: 0 });
  }, { prefixedKey: `${securePrefix}${key}`, data: String(value) });
};
// Tras una recarga completa la app abre SQLite de forma asíncrona (createConnection
// → open). Se espera a que la conexión de la app esté abierta antes de consultarla;
// si no, el plugin responde "Query: database … not opened".
const waitAppDatabase = async (timeoutMs = 20000) => {
  const deadline = Date.now() + timeoutMs;
  let last = 'sin estado';
  while (Date.now() < deadline) {
    await ensurePage();
    try {
      const state = await page.evaluate(async database => {
        const plugin = window.Capacitor?.Plugins?.CapacitorSQLite;
        if (!plugin) return { open: false, last: 'CapacitorSQLite no está disponible' };
        try {
          const result = await plugin.isDBOpen({ database });
          return { open: result?.result === true, last: 'base cerrada' };
        } catch (error) {
          return { open: false, last: error?.message || String(error) };
        }
      }, dbName);
      if (state.open) return;
      last = state.last;
    } catch {
      // La WebView se está recargando: se reintenta en la siguiente vuelta.
      last = 'la WebView se está recargando';
    }
    await sleep(250);
  }
  throw new Error(`La app no abrió la base de datos ${dbName} en ${timeoutMs / 1000} s (${last})`);
};

const readSqlite = async key => {
  await waitAppDatabase();
  return page.evaluate(async ({ database, key }) => {
    const plugin = window.Capacitor?.Plugins?.CapacitorSQLite;
    if (!plugin) throw new Error('CapacitorSQLite no está disponible en la WebView');
    const result = await plugin.query({
      database,
      statement: 'SELECT value FROM storage WHERE key = ?',
      values: [key],
      readonly: false
    });
    const rows = result?.values || [];
    return rows.length ? rows[0].value : null;
  }, { database: dbName, key });
};
const writeSqlite = async (key, value) => {
  await waitAppDatabase();
  await page.evaluate(async ({ database, key, value }) => {
    const plugin = window.Capacitor?.Plugins?.CapacitorSQLite;
    if (!plugin) throw new Error('CapacitorSQLite no está disponible en la WebView');
    await plugin.run({
      database,
      statement: 'INSERT OR REPLACE INTO storage (key, value) VALUES (?, ?)',
      values: [key, value],
      transaction: false,
      readonly: false
    });
  }, { database: dbName, key, value: String(value) });
};
const listSqliteKeys = async () => {
  await waitAppDatabase();
  return page.evaluate(async database => {
    const plugin = window.Capacitor?.Plugins?.CapacitorSQLite;
    if (!plugin) throw new Error('CapacitorSQLite no está disponible en la WebView');
    const result = await plugin.query({
      database,
      statement: 'SELECT key FROM storage ORDER BY key',
      values: [],
      readonly: false
    });
    return (result?.values || []).map(row => row.key);
  }, dbName);
};
const readLocal = async key => {
  if (isSecureKey(key)) return readSecure(key);
  if (isLocalStorageKey(key)) return readLocalStorage(key);
  return readSqlite(key);
};
const writeLocal = async (key, value) => {
  if (isSecureKey(key)) return writeSecure(key, value);
  if (isLocalStorageKey(key)) return writeLocalStorage(key, value);
  return writeSqlite(key, value);
};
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
const readJsonLocal = async key => {
  const raw = await readLocal(key);
  return raw ? JSON.parse(raw) : null;
};
const readQueue = async () => JSON.parse(await readLocal(`${expectedPrefix}pendingSyncQueue`) || '[]');
const readSyncedOps = async () => JSON.parse(await readLocal(`${expectedPrefix}syncedOps`) || '[]');
const readProgress = async email => JSON.parse(await readLocal(`${expectedPrefix}progress:${email}`) || '{}');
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

// Clave de sesión de supabase-js en la WebView: sb-<ref>-auth-token.
const supabaseSessionKey = `sb-${new URL(environmentEntry.url).hostname.split('.')[0]}-auth-token`;
const readSupabaseSessionUserId = async () => {
  await ensurePage();
  const raw = await page.evaluate(key => localStorage.getItem(key), supabaseSessionKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.user?.id ?? null;
  } catch {
    return null;
  }
};
// El login NO espera a Supabase (D6): al llegar a /home la vinculación remota
// (signIn + guardar remoteUserId en el perfil) sigue en curso. Antes de navegar
// a la siguiente página se espera a que el perfil quede VINCULADA con el mismo
// uid que la sesión de supabase-js (evita la anomalía R3 por UUID falso).
const esperarVinculacionRemota = async (email, timeout = 30000) => {
  await waitForCondition(`vinculación remota de ${email}`, async () => {
    const perfil = await readJsonLocal(`${expectedPrefix}user:${email}`);
    const sesionUid = await readSupabaseSessionUserId();
    return vinculacionCompletaEnPerfil(perfil, sesionUid);
  }, timeout, 250);
};

// Sube un archivo a un <input type="file"> dentro de la página (la WebView
// remota no comparte rutas de archivos con el equipo que ejecuta la prueba).
const chooseFile = async (selector, name, mimeType, content) => {
  await ensurePage();
  await page.evaluate(({ selector, name, mimeType, content }) => {
    const input = document.querySelector(selector);
    if (!input) throw new Error(`No se encontró ${selector}`);
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([content], name, { type: mimeType }));
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { selector, name, mimeType, content });
};

// Navega dentro de la SPA (sin pedir recursos por red, válido en modo offline).
const navigateInApp = async path => {
  await ensurePage();
  await page.evaluate(target => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
};

// Lee un archivo escrito por LoggingService.saveNative: primero en Documents
// (OVA-Nequi/<nombre>) y si no en la caché de la app con el nombre simple.
const readDeviceExportFile = async fileName => {
  await ensurePage();
  return page.evaluate(async ({ fileName }) => {
    const filesystem = window.Capacitor?.Plugins?.Filesystem;
    if (!filesystem) return { ok: false, error: 'Filesystem no está disponible' };
    const attempts = [
      { path: `OVA-Nequi/${fileName}`, directory: 'DOCUMENTS' },
      { path: fileName, directory: 'CACHE' }
    ];
    const errors = [];
    for (const attempt of attempts) {
      try {
        const result = await filesystem.readFile({ ...attempt, encoding: 'utf8' });
        return { ok: true, content: result.data };
      } catch (error) {
        errors.push(`${attempt.directory}: ${error?.message || error}`);
      }
    }
    return { ok: false, error: errors.join(' | ') };
  }, { fileName });
};

const topActivity = () => {
  const out = adb(['shell', 'dumpsys', 'activity', 'activities'], { allowFail: true });
  const lines = out.split(/\r?\n/);
  return (lines.find(line => line.includes('topResumedActivity'))
    || lines.find(line => line.includes('mResumedActivity'))
    || '').trim();
};
const waitForTopActivity = async (pattern, description, timeoutMs = 60000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const top = topActivity();
    if (pattern.test(top)) return top;
    await sleep(800);
  }
  throw new Error(`Timeout esperando ${description} (última actividad: ${topActivity() || 'desconocida'})`);
};
// Archivo temporal propio en /data/local/tmp (no en el almacenamiento compartido);
// se borra después de cada lectura para no dejar residuos en el dispositivo.
const uiDumpPath = '/data/local/tmp/ova-e2e-window.xml';
const dumpUi = async () => {
  let xml = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    adbShell(`uiautomator dump ${uiDumpPath}`, { allowFail: true, timeout: 60000 });
    xml = adbShell(`cat ${uiDumpPath}`, { allowFail: true });
    if (xml.includes('<node')) break;
    await sleep(700);
  }
  adbShell(`rm -f ${uiDumpPath}`, { allowFail: true });
  const nodes = [];
  for (const match of xml.matchAll(/<node\b[^>]*>/g)) {
    const tag = match[0];
    const attr = name => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1] || '';
    nodes.push({ text: attr('text'), resourceId: attr('resource-id'), bounds: attr('bounds') });
  }
  return nodes;
};
const tapBounds = bounds => {
  const match = String(bounds).match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  if (!match) throw new Error(`Bounds inválidos: ${bounds}`);
  const x = Math.round((Number(match[1]) + Number(match[3])) / 2);
  const y = Math.round((Number(match[2]) + Number(match[4])) / 2);
  adbShell(`input tap ${x} ${y}`);
  return { x, y };
};

// Registro por la UI reutilizable (cuenta principal y segundo usuario).
const registerFromUi = async (email, cedula, options = {}) => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(cedula);
  await register.locator('#email').fill(email);
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  if (options.modoOscuro) {
    await register.locator('input[name="modoOscuro"]').check();
  }
  if (options.tamanoTexto) {
    await register.locator('#tamanoTexto').selectOption(options.tamanoTexto);
  }
  await register.getByRole('button', { name: 'Crear cuenta' }).click();
  const note = register.locator('.status-note');
  await note.waitFor();
  const text = (await note.textContent())?.trim() || '';
  assert(text.includes('Cuenta creada'), `aviso inesperado: ${text}`);
  await page.waitForURL('**/login', { timeout: 15000 });
  await page.locator('app-register').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => undefined);
};

// Inicio de sesión por la UI; la página precarga el correo de la sesión anterior.
const loginFromUi = async email => {
  await page.waitForTimeout(1000);
  const login = page.locator('app-login');
  await login.locator('#email').fill(email);
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });
  await esperarVinculacionRemota(email);
};

console.log(`Ambiente en prueba: ${environmentName} (${baseUrl})`);
console.log(`Dispositivo: ${deviceInfo.manufacturer} ${deviceInfo.model} · Android ${deviceInfo.android} (SDK ${deviceInfo.sdk}) · ${deviceInfo.serial} (${deviceInfo.kind})`);
console.log(`Paquete: ${pkg} · SQLite: ${dbName} · CDP: tcp:${cdpPort}`);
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

await check('El guard protege todas las rutas privadas sin sesión', async () => {
  const protectedRoutes = [
    '/modulos',
    '/enviar-dinero',
    '/recibir-pagos',
    '/pagar-servicios',
    '/simulaciones',
    '/encuestas',
    '/configuracion',
    '/progreso'
  ];
  for (const route of protectedRoutes) {
    await openPage(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => undefined);
    await page.waitForURL('**/login', { timeout: 20000 });
  }
  return `${protectedRoutes.length} rutas redirigen a /login: ${protectedRoutes.join(', ')}`;
}, 300);

await check('Registro: validaciones de campos', async () => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  const register = page.locator('app-register');
  const note = register.locator('.status-note');
  const submit = () => register.getByRole('button', { name: 'Crear cuenta' }).click();
  const expectMessage = async expected => {
    await note.filter({ hasText: expected }).waitFor();
    return ((await note.textContent())?.trim() || '').replace('⚠️ ', '');
  };

  // 1) Campos vacíos
  await submit();
  const empty = await expectMessage('Ingresa nombre, apellido y cédula');

  // 2) Solo nombre, apellido y cédula: faltan correo y contraseña
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  await register.locator('#cedula').fill(testCedula);
  await submit();
  const noCredentials = await expectMessage('Ingresa correo y contraseña');

  // 3) Correo inválido
  await register.locator('#email').fill('correo-invalido');
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill(testPassword);
  await submit();
  const badEmail = await expectMessage('Ingresa un correo electrónico válido');

  // 4) Cédula inválida: 5 dígitos (mínimo 6) y 11 dígitos (máximo 10)
  await register.locator('#cedula').fill('12345');
  await register.locator('#email').fill(aliasE2E(testEmail, 'validaciones'));
  await submit();
  const badCedula = await expectMessage('La cédula debe tener entre 6 y 10 dígitos');
  await register.locator('#cedula').fill('12345678901');
  await submit();
  await expectMessage('La cédula debe tener entre 6 y 10 dígitos');

  // 5) Contraseña débil: 7 caracteres, 8 sin mayúscula y 8 sin dígito
  await register.locator('#cedula').fill(testCedula);
  await register.locator('#password').fill('Clave12');
  await register.locator('#confirmPassword').fill('Clave12');
  await submit();
  await expectMessage('Usa mínimo 8 caracteres, una mayúscula, una minúscula y un número');
  await register.locator('#password').fill('clave123');
  await register.locator('#confirmPassword').fill('clave123');
  await submit();
  await expectMessage('Usa mínimo 8 caracteres, una mayúscula, una minúscula y un número');
  await register.locator('#password').fill('Claveabc');
  await register.locator('#confirmPassword').fill('Claveabc');
  await submit();
  const weakPassword = await expectMessage('Usa mínimo 8 caracteres, una mayúscula, una minúscula y un número');

  // 6) Contraseñas distintas
  await register.locator('#password').fill(testPassword);
  await register.locator('#confirmPassword').fill('OtraClave1234');
  await submit();
  const mismatch = await expectMessage('Las contraseñas no coinciden');

  await page.screenshot({ path: join(evidenceDir, '02b-registro-validaciones.png') });
  return `${[empty, noCredentials, badEmail, badCedula, weakPassword, mismatch].join(' | ')} (cédula de 5 y 11 dígitos y contraseñas de 7/sin mayúscula/sin dígito rechazadas)`;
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

await check('Registro: un correo ya existente no crea otra cuenta (con cédula de 6 y contraseña de 8)', async () => {
  await openPage(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  const register = page.locator('app-register');
  await register.locator('#nombre').fill('Usuario');
  await register.locator('#apellido').fill('E2E');
  // Valores en el límite mínimo válido: 6 dígitos de cédula y 8 de contraseña
  await register.locator('#cedula').fill('123456');
  await register.locator('#email').fill(testEmail);
  await register.locator('#password').fill('Clave123');
  await register.locator('#confirmPassword').fill('Clave123');
  await register.getByRole('button', { name: 'Crear cuenta' }).click();
  const note = register.locator('.status-note');
  await note.filter({ hasText: 'Este usuario ya existe' }).waitFor();
  const text = (await note.textContent())?.trim() || '';
  await page.screenshot({ path: join(evidenceDir, '03b-registro-duplicado.png') });
  return `${text} (cédula de 6 dígitos y contraseña de 8 caracteres pasaron las validaciones)`;
});

await check('Inicio de sesión: validaciones, usuario inexistente y contraseña incorrecta', async () => {
  await openPage(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
  const login = page.locator('app-login');
  const note = login.locator('.status-note');
  const submit = () => login.getByRole('button', { name: 'Iniciar sesión' }).click();

  // Campos vacíos
  await submit();
  await note.filter({ hasText: 'Ingresa correo y contraseña' }).waitFor();
  const empty = ((await note.textContent())?.trim() || '').replace('⚠️ ', '');

  // Correo con formato inválido
  await login.locator('#email').fill('correo-invalido');
  await login.locator('#password').fill(testPassword);
  await submit();
  await note.filter({ hasText: 'Ingresa un correo electrónico válido' }).waitFor();
  const badEmail = ((await note.textContent())?.trim() || '').replace('⚠️ ', '');

  // Usuario inexistente (comprobación LOCAL del perfil; no llega a Supabase)
  await login.locator('#email').fill(aliasE2E(testEmail, `no-existe-${stamp}`));
  await login.locator('#password').fill(testPassword);
  await submit();
  await note.filter({ hasText: 'Usuario no encontrado' }).waitFor();
  const unknown = ((await note.textContent())?.trim() || '').replace('⚠️ ', '');

  // Contraseña incorrecta (validada contra el hash local, distinta de la real)
  await login.locator('#email').fill(testEmail);
  await login.locator('#password').fill(wrongTestPassword);
  await submit();
  await note.filter({ hasText: 'Contraseña incorrecta' }).waitFor();
  const wrongPassword = ((await note.textContent())?.trim() || '').replace('⚠️ ', '');
  assert(page.url().endsWith('/login'), `no debería haber navegado: ${page.url()}`);
  return `${empty} | ${badEmail} | ${unknown} | ${wrongPassword}`;
});

await check('Inicio de sesión con la cuenta creada (correo en mayúsculas)', async () => {
  // Ionic mantiene la página anterior en el DOM: se busca dentro de app-login.
  const login = page.locator('app-login');
  await login.locator('#email').fill(testEmail.toUpperCase());
  await login.locator('#password').fill(testPassword);
  await login.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/home', { timeout: 20000 });
  await esperarVinculacionRemota(testEmail);
  const stored = await readJsonLocal(`${expectedPrefix}login`);
  assert(stored?.email === testEmail, `el correo debería normalizarse a minúsculas: ${stored?.email}`);
  await page.screenshot({ path: join(evidenceDir, '04-home.png') });
  return `${page.url()} (correo ingresado en mayúsculas y normalizado a ${stored.email})`;
}, 1500);

await check(`Claves del usuario en el namespace de ${environmentName}`, async () => {
  const keys = await page.evaluate(() => Object.keys(localStorage));
  const appKeys = keys.filter(key => key.startsWith('ova-nequi'));
  const wrong = appKeys.filter(key => !key.startsWith(expectedPrefix));
  assert(wrong.length === 0, `claves localStorage sin el prefijo ${expectedPrefix}: ${wrong.join(', ')}`);

  const sqliteKeys = await listSqliteKeys();
  const wrongSqlite = sqliteKeys.filter(key => !key.startsWith(expectedPrefix));
  assert(wrongSqlite.length === 0, `claves SQLite sin el prefijo ${expectedPrefix}: ${wrongSqlite.join(', ')}`);

  const login = await readSecure(loginKey);
  assert(login && login.includes(testEmail), 'no se guardó la sesión (login) en SecureStorage');
  const user = await readSecure(`${expectedPrefix}user:${testEmail}`);
  assert(user && user.includes(testEmail), 'no se guardó el perfil del usuario en SecureStorage');
  return `localStorage: ${appKeys.join(', ')} | SQLite: ${sqliteKeys.length} claves | SecureStorage: login, user`;
});

await check('La sesión persiste tras recargar la página', async () => {
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/home', { timeout: 15000 });
  await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();
  const login = await readJsonLocal(`${expectedPrefix}login`);
  assert(login?.email === testEmail, `la sesión guardada no corresponde: ${JSON.stringify(login)}`);
  return `recarga en /home con la sesión de ${login.email}`;
});

await check('A1/APK: la sesión persiste tras force-stop y relanzamiento (A-P2/A-P3)', async () => {
  adbShell(`am force-stop ${pkg}`);
  await sleep(1500);
  adbShell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`, { allowFail: true, timeout: 60000 });
  await sleep(3000);
  try {
    await browser?.close();
  } catch {
    // La conexión anterior se cierra; abajo se reconecta.
  }
  await forwardDevtools();
  await waitForCdpEndpoint();
  await connectCdp();
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/home', { timeout: 20000 });
  const login = await readJsonLocal(`${expectedPrefix}login`);
  assert(login?.email === testEmail, `la sesión local no persistió tras force-stop: ${JSON.stringify(login?.email)}`);
  const sesionUid = await readSupabaseSessionUserId();
  const perfil = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  assert(
    sesionUid && sesionUid === perfil?.remoteUserId,
    `la sesión remota no persistió o no coincide: ${sesionUid} vs ${perfil?.remoteUserId}`
  );
  return `sesión local y remota (${sesionUid}) persisten tras force-stop y relanzamiento`;
});

// A-P2/A-P3: reinicio COMPLETO del dispositivo (opcional con E2E_APK_REBOOT=1).
// En un teléfono con PIN de pantalla no se puede desbloquear por adb: ahí el
// reinicio completo es manual (se documenta en docs/36).
if (process.env.E2E_APK_REBOOT === '1') {
  await check('A1/APK: sesión local y remota persisten tras reinicio completo del dispositivo (A-P2/A-P3)', async () => {
    adb(['reboot'], { allowFail: true, timeout: 15000 });
    await sleep(5000);

    const deadline = Date.now() + 300000;
    let boot = '';
    while (Date.now() < deadline) {
      boot = adbShell('getprop sys.boot_completed', { allowFail: true, timeout: 15000 }).trim();
      if (boot === '1') break;
      await sleep(5000);
    }
    assert(boot === '1', 'el dispositivo no completó el reinicio en 300 s');

    await sleep(5000);
    adbShell('input keyevent 224', { allowFail: true });
    adbShell('input swipe 540 2000 540 500 200', { allowFail: true });
    adbShell(`monkey -p ${pkg} -c android.intent.category.LAUNCHER 1`, { allowFail: true, timeout: 60000 });
    await sleep(3000);

    try {
      await browser?.close();
    } catch {
      // La conexión anterior se cierra; abajo se reconecta.
    }
    await forwardDevtools();
    await waitForCdpEndpoint();
    await connectCdp();

    await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
    await page.waitForURL('**/home', { timeout: 30000 });
    const login = await readJsonLocal(`${expectedPrefix}login`);
    assert(login?.email === testEmail, `la sesión local no persistió tras el reinicio: ${JSON.stringify(login?.email)}`);
    const sesionUid = await readSupabaseSessionUserId();
    const perfil = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
    assert(sesionUid && sesionUid === perfil?.remoteUserId, `la sesión remota no persistió tras el reinicio: ${sesionUid}`);
    return `sesión local y remota (${sesionUid}) persisten tras reinicio completo`;
  });
}

// C2 en dispositivo: estados de contraseña persistidos en SecureStorage y
// reconciliados al reiniciar la app (StorageService.runInit).
await check('A1/APK: estados C2 de contraseña tras reiniciar la app (EN_MEMORIA→PERDIDO, PERDIDO persiste, PERSISTIDO→IDLE, REQUIERE_PROMPT y DESCONOCIDO persisten)', async () => {
  const claveEstado = `${expectedPrefix}passwordRemoteState:${testEmail}`;
  const claveMaterial = `${expectedPrefix}passwordMaterial:${testEmail}`;
  const clavePendiente = `${expectedPrefix}passwordPending:${testEmail}`;
  const clavePerfil = `${expectedPrefix}user:${testEmail}`;

  const borrarSecure = async key => {
    await page.evaluate(async prefixedKey => {
      const plugin = window.Capacitor?.Plugins?.SecureStorage;
      if (!plugin) throw new Error('SecureStorage no está disponible en la WebView');
      await plugin.internalRemoveItem({ prefixedKey, sync: false });
    }, `capacitor-storage_${key}`);
  };
  const fijar = async ({ estado, material, pendiente = null }) => {
    await writeSecure(claveEstado, estado);
    if (material === null) {
      await borrarSecure(claveMaterial);
    } else {
      await writeSecure(claveMaterial, material);
    }
    if (pendiente === null) {
      await borrarSecure(clavePendiente);
    } else {
      await writeSecure(clavePendiente, pendiente);
    }
  };
  const recargar = async () => {
    await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
    await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();
  };

  // 1) EN_MEMORIA → PERDIDO; LOCAL_PENDIENTE se conserva
  await fijar({ estado: 'LOCAL_PENDIENTE', material: 'EN_MEMORIA' });
  await recargar();
  await waitForCondition('material EN_MEMORIA → PERDIDO', async () => (await readSecure(claveMaterial)) === 'PERDIDO', 20000);
  assert((await readSecure(claveEstado)) === 'LOCAL_PENDIENTE', `estado esperado LOCAL_PENDIENTE: ${await readSecure(claveEstado)}`);

  // 2) LOCAL_PENDIENTE + PERDIDO persiste tras reiniciar la app
  await recargar();
  await page.waitForTimeout(800);
  assert((await readSecure(claveMaterial)) === 'PERDIDO', 'el material PERDIDO debe persistir');
  assert((await readSecure(claveEstado)) === 'LOCAL_PENDIENTE', 'el estado LOCAL_PENDIENTE debe persistir');

  // 3) LOCAL_PENDIENTE + PERSISTIDO → reintento automático → IDLE
  const salt = randomBytes(16).toString('base64');
  const hash = pbkdf2Sync(testPassword, Buffer.from(salt, 'base64'), 100000, 32, 'sha256').toString('base64');
  await fijar({ estado: 'LOCAL_PENDIENTE', material: 'PERSISTIDO', pendiente: JSON.stringify({ salt, hash }) });
  await recargar();
  await waitForCondition('reintento del material PERSISTIDO al reiniciar → IDLE', async () => (await readSecure(claveEstado)) === 'IDLE', 25000);
  assert((await readSecure(clavePendiente)) === null, 'el hash pendiente debe eliminarse tras el reintento');
  assert((await readSecure(claveMaterial)) === null, 'el material debe limpiarse tras el reintento');
  const perfil = await readJsonLocal(clavePerfil);
  assert(perfil?.salt === salt && perfil?.passwordHash === hash, 'el hash pendiente no se aplicó al perfil');

  // 4) REQUIERE_PROMPT persiste
  await fijar({ estado: 'REQUIERE_PROMPT', material: null });
  await recargar();
  await page.waitForTimeout(800);
  assert((await readSecure(claveEstado)) === 'REQUIERE_PROMPT', 'REQUIERE_PROMPT debe persistir');

  // 5) DESCONOCIDO persiste
  await fijar({ estado: 'DESCONOCIDO', material: null });
  await recargar();
  await page.waitForTimeout(800);
  assert((await readSecure(claveEstado)) === 'DESCONOCIDO', 'DESCONOCIDO debe persistir');

  // Limpieza del estado inyectado
  await fijar({ estado: 'IDLE', material: null });
  await recargar();

  return 'EN_MEMORIA→PERDIDO; PERDIDO persiste; PERSISTIDO→IDLE con hash aplicado; REQUIERE_PROMPT y DESCONOCIDO persisten';
});

await check('PWA: service worker activo y manifest válido', async () => {
  await waitForCondition('service worker controlando la página', async () =>
    await page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), 30000);
  const scriptUrl = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL || '');
  assert(scriptUrl.endsWith('/ngsw-worker.js'), `service worker inesperado: ${scriptUrl}`);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return null;
    const response = await fetch(link.href);
    return response.ok ? response.json() : null;
  });
  assert(manifest && Array.isArray(manifest.icons) && manifest.icons.length > 0, 'manifest.webmanifest inválido o sin iconos');
  return `SW=${scriptUrl}; manifest con ${manifest.icons.length} iconos`;
});

await check('Menú principal: las seis tarjetas navegan a su sección', async () => {
  // El orden deja Módulos al final para continuar con su prueba de video/subtítulos.
  const sections = [
    { title: 'Simulaciones', path: '/simulaciones' },
    { title: 'Encuestas', path: '/encuestas' },
    { title: 'Configuración', path: '/configuracion' },
    { title: 'Progreso', path: '/progreso' },
    { title: 'Certificados', path: '/certificados' },
    { title: 'Módulos', path: '/modulos' }
  ];
  let titles = [];
  for (const section of sections) {
    await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
    const home = page.locator('app-home');
    await home.getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();
    titles = (await home.locator('ion-card.feature-card h3').allTextContents()).map(text => text.trim());
    assert(titles.length === 6, `se esperaban 6 tarjetas: ${titles.join(', ')}`);
    await home.locator('ion-card.feature-card', { hasText: section.title }).first().click();
    await page.waitForURL(`**${section.path}`, { timeout: 15000 });
  }

  const modulos = page.locator('app-modulos');
  await modulos.getByRole('heading', { name: 'Módulos educativos de Nequi' }).waitFor();
  for (const label of [
    'Abrir el módulo de enviar dinero',
    'Abrir el módulo de recibir pagos',
    'Abrir el módulo de pagar servicios'
  ]) {
    await modulos.locator(`[aria-label="${label}"]`).waitFor();
  }
  await page.screenshot({ path: join(evidenceDir, '04b-modulos.png') });
  return `6 tarjetas (${titles.join(', ')}) navegan a su sección; última: ${page.url()}`;
});

await check('Módulos educativos: video, subtítulos VTT y rechazo de archivo no VTT', async () => {
  const modulos = page.locator('app-modulos');
  await modulos.locator('video').waitFor();
  const trackSrc = await modulos.locator('video track').evaluate(track => track.getAttribute('src') || '');
  assert(trackSrc.includes('assets/spanish-subtitles.vtt'), `pista de subtítulos inesperada: ${trackSrc}`);
  await modulos.getByText('Subtítulos en español cargados automáticamente.').waitFor();

  await chooseFile('#subtitles', 'notas.txt', 'text/plain', 'no es un vtt');
  await modulos.getByText('Solo se admite un archivo VTT para subtítulos.').waitFor();

  await chooseFile('#subtitles', 'e2e-prueba.vtt', 'text/vtt', 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHola');
  await modulos.getByText('Subtítulos cargados: e2e-prueba.vtt').waitFor();
  await page.screenshot({ path: join(evidenceDir, '04c-modulos-vtt.png') });

  // Los tres enlaces de módulo navegan a su lección; se termina en enviar dinero
  const moduleLinks = [
    { label: 'Abrir el módulo de recibir pagos', path: '/recibir-pagos' },
    { label: 'Abrir el módulo de pagar servicios', path: '/pagar-servicios' },
    { label: 'Abrir el módulo de enviar dinero', path: '/enviar-dinero' }
  ];
  for (const link of moduleLinks) {
    await openPage(`${baseUrl}/modulos`, { waitUntil: 'domcontentloaded' });
    const scope = page.locator('app-modulos');
    await scope.locator(`[aria-label="${link.label}"]`).waitFor();
    await scope.locator(`[aria-label="${link.label}"]`).click();
    await page.waitForURL(`**${link.path}`, { timeout: 15000 });
  }
  return `pista=${trackSrc}; archivo no VTT rechazado y VTT propio cargado; 3 enlaces de módulo navegan (último: ${page.url()})`;
});

await check('Módulo enviar dinero: validación, intento fallido y 3 respuestas correctas', async () => {
  await openPage(`${baseUrl}/enviar-dinero`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-enviar-dinero');
  const clickOption = async text => {
    await scope.locator('label.option-card', { hasText: text }).click();
  };

  // Sin respuestas: aviso y sin guardar progreso
  await scope.getByRole('button', { name: 'Calificar respuestas' }).click();
  await scope.getByText('Responde las 3 preguntas para evaluar lo aprendido.').waitFor();

  // Respuesta parcial (1 de 3): sigue avisando y no avanza
  await clickOption('Enviar sin verificar porque después se corrige');
  await scope.getByRole('button', { name: 'Calificar respuestas' }).click();
  await scope.getByText('Responde las 3 preguntas para evaluar lo aprendido.').waitFor();
  const partialProgress = await readProgress(testEmail);
  assert((partialProgress.sendMoney ?? 0) === 0, `sendMoney no debería avanzar con respuesta parcial: ${partialProgress.sendMoney}`);

  // Todas incorrectas: feedback de intento y 0 %
  await clickOption('Escribir cualquier valor y probar suerte');
  await clickOption('Borrar la evidencia para no verla de nuevo');
  await scope.getByRole('button', { name: 'Calificar respuestas' }).click();
  await scope.getByText('Buen intento. Revisa la guía y vuelve a intentarlo para mejorar tu puntaje.').waitFor();
  const progressAfterFail = await readProgress(testEmail);
  assert((progressAfterFail.sendMoney ?? 0) === 0, `sendMoney no debería avanzar con 0 aciertos: ${progressAfterFail.sendMoney}`);

  // Todas correctas: 100 % y progreso del módulo
  await clickOption('Revisar el número del destinatario antes de continuar');
  await clickOption('Confirmar el monto antes de tocar enviar');
  await clickOption('Guardar el comprobante y verificar el estado de la operación');
  await scope.getByRole('button', { name: 'Calificar respuestas' }).click();
  const message = scope.getByText(/Respuestas correctas|dominas/);
  await message.waitFor();
  await scope.getByText('Puntaje: 100%').waitFor();
  const progress = await readProgress(testEmail);
  assert((progress.sendMoney ?? 0) === 1, `sendMoney debería ser 1: ${progress.sendMoney}`);
  const savedLesson = await readJsonLocal(`${expectedPrefix}send-money-lesson:${testEmail}`);
  assert(savedLesson?.completed === true && savedLesson?.score === 100, `lección guardada inesperada: ${JSON.stringify(savedLesson)}`);
  await page.screenshot({ path: join(evidenceDir, '05-enviar-dinero.png') });
  return `${(await message.textContent())?.trim() || ''}; intento fallido no avanzó y el correcto quedó en 100%`;
});

await check('Módulo recibir pagos: sin selección, opciones incorrectas y opción correcta', async () => {
  await openPage(`${baseUrl}/recibir-pagos`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-recibir-pagos');
  const feedback = scope.locator('.feedback-message');
  const historyKey = `${expectedPrefix}receive-payments-history:${testEmail}`;
  const waitHistory = count => waitForCondition(
    `historial de recibir pagos con ${count} intento(s)`,
    async () => ((await readJsonLocal(historyKey)) || []).length === count,
    15000
  );

  // Validar sin seleccionar ninguna opción
  await scope.getByRole('button', { name: 'Validar respuesta' }).click();
  await feedback.filter({ hasText: 'Arrastra una opción al cuadro antes de validar.' }).waitFor();

  // Primera opción incorrecta: guarda intento y deja el módulo al 50 %
  await scope.getByRole('button', { name: /Compartir tu clave para recibir el pago más rápido/ }).click();
  await scope.getByRole('button', { name: 'Validar respuesta' }).click();
  await feedback.filter({ hasText: 'Intenta de nuevo' }).waitFor();
  await waitHistory(1);
  let progress = await readProgress(testEmail);
  assert((progress.receivePayments ?? 0) === 0.5, `receivePayments debería ser 0.5 tras fallar: ${progress.receivePayments}`);

  // Segunda opción incorrecta: sigue en 50 % y suma otro intento
  await scope.getByRole('button', { name: /Ignorar el comprobante y confiar solo en el mensaje/ }).click();
  await scope.getByRole('button', { name: 'Validar respuesta' }).click();
  await feedback.filter({ hasText: 'Intenta de nuevo' }).waitFor();
  await waitHistory(2);
  progress = await readProgress(testEmail);
  assert((progress.receivePayments ?? 0) === 0.5, `receivePayments debería seguir en 0.5: ${progress.receivePayments}`);

  // Opción correcta: completa el módulo
  await scope.getByRole('button', { name: /Verificar nombre y referencia del remitente/ }).click();
  await scope.getByRole('button', { name: 'Validar respuesta' }).click();
  const correct = feedback.filter({ hasText: 'Correcto' });
  await correct.waitFor();
  progress = await readProgress(testEmail);
  assert((progress.receivePayments ?? 0) === 1, `receivePayments debería ser 1: ${progress.receivePayments}`);
  const history = await readJsonLocal(historyKey);
  assert(Array.isArray(history) && history.length === 3, `historial inesperado: ${JSON.stringify(history)?.slice(0, 200)}`);
  assert(
    history[0].isCorrect === true && history[1].isCorrect === false && history[2].isCorrect === false,
    'el historial debe tener el correcto primero y los dos incorrectos después'
  );
  await page.screenshot({ path: join(evidenceDir, '06-recibir-pagos.png') });
  return `${(await correct.textContent())?.trim() || ''}; historial 3 intentos (2 incorrectos, 1 correcto)`;
});

await check('Módulo pagar servicios: intentos parciales y solución completa', async () => {
  await openPage(`${baseUrl}/pagar-servicios`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-pagar-servicios');
  const crosswordInputs = scope.locator('.crossword-native-input');
  const historyKey = `${expectedPrefix}pay-services-history:${testEmail}`;
  const waitHistory = count => waitForCondition(
    `historial de pagar servicios con ${count} intento(s)`,
    async () => ((await readJsonLocal(historyKey)) || []).length === count,
    15000
  );

  // 1) Crucigrama con una palabra incorrecta: 75 % y aviso de reintento
  for (const [index, word] of ['FACTURA', 'CODIGO', 'SALDO', 'ESPERA'].entries()) {
    await crosswordInputs.nth(index).fill(word);
  }
  await scope.getByRole('button', { name: 'Validar crucigrama' }).click();
  await scope.getByText('Sigue intentándolo. Revisa las pistas y completa las palabras pendientes.').waitFor();
  await scope.getByText('Puntaje del crucigrama: 75%').waitFor();
  await waitHistory(1);

  // 2) Crucigrama completo: 100 %
  await crosswordInputs.nth(3).fill('PAGO');
  await scope.getByRole('button', { name: 'Validar crucigrama' }).click();
  await scope.getByText('Puntaje del crucigrama: 100%').waitFor();
  await waitHistory(2);

  // 3) Sopa de letras parcial (2 de 4), se desmarca una y se vuelve a marcar
  await scope.locator('button.word-chip', { hasText: 'SERVICIO' }).first().click();
  await scope.locator('button.word-chip', { hasText: 'RECARGA' }).first().click();
  await scope.getByText('Has encontrado 2 de 4 palabras.').waitFor();
  await scope.locator('button.word-chip', { hasText: 'SERVICIO' }).first().click();
  await scope.getByText('Has encontrado 1 de 4 palabras.').waitFor();
  await scope.locator('button.word-chip', { hasText: 'SERVICIO' }).first().click();
  await scope.getByText('Has encontrado 2 de 4 palabras.').waitFor();
  await scope.getByRole('button', { name: 'Confirmar sopa de letras' }).click();
  await waitHistory(3);

  await scope.locator('button.word-chip', { hasText: 'FACTURA' }).first().click();
  await scope.locator('button.word-chip', { hasText: 'SALDO' }).first().click();
  await scope.getByText('Encontraste todas las palabras clave de la sopa de letras.').waitFor();
  await scope.getByRole('button', { name: 'Confirmar sopa de letras' }).click();
  await waitHistory(4);

  await waitForCondition('progreso de pagar servicios al 100 %', async () => ((await readProgress(testEmail)).payServices ?? 0) === 1, 15000);
  const history = await readJsonLocal(historyKey);
  assert(history.length === 4, `se esperaban 4 intentos en el historial: ${history.length}`);
  assert(history[0].completed === true && history[0].score === 100, `último intento inesperado: ${JSON.stringify(history[0])}`);
  await page.screenshot({ path: join(evidenceDir, '07-pagar-servicios.png') });
  return '4 intentos guardados (crucigrama 75 % → 100 %, sopa 2/4 → 4/4); payServices=1';
});

await check('Módulos educativos: progreso del bloque al 100 %', async () => {
  await openPage(`${baseUrl}/modulos`, { waitUntil: 'domcontentloaded' });
  await page.locator('app-modulos').getByRole('heading', { name: 'Módulos educativos de Nequi' }).waitFor();
  await waitForCondition('progreso del bloque modulos al 100 %', async () => {
    const progress = await readProgress(testEmail);
    return (progress.modulos ?? 0) === 1;
  }, 15000);
  const progress = await readProgress(testEmail);
  return `modulos=${progress.modulos}, sendMoney=${progress.sendMoney}, receivePayments=${progress.receivePayments}, payServices=${progress.payServices}`;
});

await check('Módulo simulación: validaciones, envío y persistencia', async () => {
  const before = snapshotWrites();
  await openPage(`${baseUrl}/simulaciones`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-simulaciones');
  const submit = scope.getByRole('button', { name: 'Enviar simulación de dinero' });
  const note = scope.locator('.status-note');

  // Formulario vacío: aviso y sin POST
  await submit.click();
  await note.filter({ hasText: 'Complete todos los campos' }).waitFor();
  assert(postAttempts('simulations') === before.simulations, 'no debería intentar POST con el formulario vacío');

  // Monto válido pero sin número: inválido
  await scope.locator('#monto').fill('50000');
  await submit.click();
  await note.filter({ hasText: 'Complete todos los campos' }).waitFor();
  await page.waitForTimeout(800);
  assert(postAttempts('simulations') === before.simulations, 'no debería intentar POST sin número');

  // Monto 0: sigue siendo inválido
  await scope.locator('#numero').fill('3001234567');
  await scope.locator('#monto').fill('0');
  await submit.click();
  await note.filter({ hasText: 'Complete todos los campos' }).waitFor();
  await page.waitForTimeout(800);
  assert(postAttempts('simulations') === before.simulations, 'no debería intentar POST con monto 0');

  // Monto negativo: también inválido
  await scope.locator('#monto').fill('-5');
  await submit.click();
  await note.filter({ hasText: 'Complete todos los campos' }).waitFor();
  await page.waitForTimeout(800);
  assert(postAttempts('simulations') === before.simulations, 'no debería intentar POST con monto negativo');

  // Datos válidos: guarda y sincroniza
  await scope.locator('#monto').fill('50000');
  await submit.click();
  await scope.getByText('Dinero enviado correctamente').waitFor();
  await waitForCondition('POST de la simulación', () => writeCount('simulations') === before.simulations + 1, 15000);

  // Persistencia local: al recargar se precargan los datos guardados
  await openPage(`${baseUrl}/simulaciones`, { waitUntil: 'domcontentloaded' });
  const reloaded = page.locator('app-simulaciones');
  await waitForCondition('simulación precargada tras recargar', async () =>
    (await reloaded.locator('#numero').inputValue()) === '3001234567' &&
    (await reloaded.locator('#monto').inputValue()) === '50000', 15000);
  await page.screenshot({ path: join(evidenceDir, '08-simulacion.png') });
  return `formulario vacío, monto 0 y monto negativo rechazados; simulations: ${before.simulations} → ${writeCount('simulations')}; datos precargados al volver`;
});

await check('Módulo encuesta: validaciones, envío y persistencia', async () => {
  const opsBefore = await readSyncedOps();
  const before = snapshotWrites();
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-encuestas');
  await scope.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  const note = scope.locator('.status-note.survey-message');
  const submit = scope.getByRole('button', { name: 'Enviar encuesta' });

  // Sin responder: aviso y sin POST
  await submit.click();
  await note.filter({ hasText: 'Debes responder todas las preguntas' }).waitFor();
  assert(postAttempts('surveys') === before.surveys, 'no debería intentar POST sin responder la encuesta');

  // Respuesta parcial: solo pregunta2 (falta pregunta1) → avisa y no envía
  await pickRadio(scope, 'pregunta2', 'si');
  await submit.click();
  await note.filter({ hasText: 'Debes responder todas las preguntas' }).waitFor();
  await page.waitForTimeout(800);
  assert(postAttempts('surveys') === before.surveys, 'no debería intentar POST con la encuesta incompleta (falta pregunta1)');

  // Recarga: sin datos guardados la página queda vacía (no se guardó la parcial)
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  await scope.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
  assert(!(await scope.locator('input[name="pregunta1"][value="si"]').isChecked()) &&
    !(await scope.locator('input[name="pregunta2"][value="si"]').isChecked()), 'la respuesta parcial no debería guardarse');

  // Respuesta parcial: solo pregunta1 (falta pregunta2) → avisa y no envía
  await pickRadio(scope, 'pregunta1', 'si');
  await submit.click();
  await note.filter({ hasText: 'Debes responder todas las preguntas' }).waitFor();
  await page.waitForTimeout(800);
  assert(postAttempts('surveys') === before.surveys, 'no debería intentar POST con la encuesta incompleta (falta pregunta2)');

  // Completa: envía
  await pickRadio(scope, 'pregunta2', 'si');
  await submit.click();
  await note.filter({ hasText: 'Encuesta enviada' }).waitFor();
  const text = (await note.textContent())?.trim() || '';
  await waitForCondition('POST de la encuesta', () => writeCount('surveys') === before.surveys + 1, 15000);

  // Se guardan el ID y la huella de esta encuesta para los escenarios de duplicados.
  const newOps = (await readSyncedOps()).filter(op => !opsBefore.includes(op));
  firstSurveyId = (newOps.find(op => op.startsWith('id:')) || '').slice(3);
  firstSurveyFingerprint = newOps.find(op => op.startsWith('fp:survey:')) || '';
  assert(firstSurveyId, `no se registró el id de la encuesta en syncedOps: ${newOps.join(', ')}`);
  assert(firstSurveyFingerprint, `no se registró la huella de la encuesta en syncedOps: ${newOps.join(', ')}`);

  // Persistencia local: al recargar se precargan las respuestas
  await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
  const reloaded = page.locator('app-encuestas');
  await waitForCondition('respuestas de la encuesta precargadas tras recargar', async () =>
    await reloaded.locator('input[name="pregunta1"][value="si"]').isChecked() &&
    await reloaded.locator('input[name="pregunta2"][value="si"]').isChecked(), 15000);

  await page.screenshot({ path: join(evidenceDir, '09-encuesta-enviada.png') });
  return `${text} (surveys: ${before.surveys} → ${writeCount('surveys')}); respuestas precargadas al volver`;
});

await check('A1: escrituras firmadas con el JWT del usuario (user_id = sub = auth.uid())', async () => {
  const perfil = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  const uid = perfil?.remoteUserId || null;
  assert(perfil?.vinculacion === 'VINCULADA', `vinculación no VINCULADA: ${perfil?.vinculacion}`);
  assert(uid, 'el perfil no tiene remoteUserId');

  const escrituras = apiRequests.filter(item => item.table === 'simulations' || item.table === 'surveys');
  assert(escrituras.length >= 2, `se esperaban al menos 2 POSTs (simulación + encuesta), hubo ${escrituras.length}`);

  for (const item of escrituras) {
    assert(item.bearer, `POST /${item.table} sin Bearer`);
    assert(item.esJwt, `POST /${item.table} sin JWT de sesión`);
    assert(!item.esClaveAnon, `POST /${item.table} firmado con la clave anon`);
    assert(item.jwtSub === uid, `sub del JWT (${item.jwtSub}) ≠ remoteUserId (${uid})`);
    assert(item.bodyUserId === uid, `user_id del body (${item.bodyUserId}) ≠ auth.uid() (${uid})`);
  }

  return `${escrituras.length} POSTs con Bearer JWT, sub=user_id=remoteUserId=${uid}`;
});

await check('A1: negativas RLS — anon y user_id ajeno son rechazados', async () => {
  const uid = (await readJsonLocal(`${expectedPrefix}user:${testEmail}`))?.remoteUserId;
  assert(uid, 'el perfil no tiene remoteUserId');
  assert(ultimoAccessToken, 'no se capturó el JWT de una escritura anterior');

  const resultado = await ejecutarNegativasRls({
    restUrl: `${environmentEntry.url.replace(/\/$/, '')}/rest/v1`,
    anonKey: environmentEntry.anonKey,
    accessToken: ultimoAccessToken,
    uid,
    email: testEmail
  });

  return resultado.detalle;
});

await check('A1/APK: cambio de contraseña en el dispositivo (probe desde DESCONOCIDO, cambio P→P2 y restauración P2→P)', async () => {
  const P = testPassword;
  const P2 = `${testPassword}X9`;
  const claveEstado = `${expectedPrefix}passwordRemoteState:${testEmail}`;
  const panel = page.locator('.password-panel');
  const esperarMensaje = texto =>
    page.locator('.password-panel .status-note').filter({ hasText: texto }).waitFor({ timeout: 25000 });
  const cambiar = async (actual, nueva) => {
    await panel.locator('#currentPassword').fill(actual);
    await panel.locator('#newPassword').fill(nueva);
    await panel.locator('#confirmNewPassword').fill(nueva);
    await panel.getByRole('button', { name: 'Cambiar contraseña' }).click();
  };

  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  await panel.waitFor();

  // Probe desde DESCONOCIDO: la contraseña vigente P coincide con el hash local
  // → signIn de probe OK → reconciliación verificada → IDLE.
  await writeSecure(claveEstado, 'DESCONOCIDO');
  await cambiar(P, P2);
  await esperarMensaje('Verificación completada');
  assert((await readSecure(claveEstado)) === 'IDLE', `estado esperado IDLE tras probe: ${await readSecure(claveEstado)}`);

  try {
    await cambiar(P, P2);
    await esperarMensaje('Contraseña actualizada correctamente');
    assert((await readSecure(claveEstado)) === 'IDLE', `estado esperado IDLE tras cambio: ${await readSecure(claveEstado)}`);
  } finally {
    try {
      await cambiar(P2, P);
      await esperarMensaje('Contraseña actualizada correctamente');
    } catch (error) {
      console.log(`  [aviso] No se pudo confirmar la restauración de la contraseña en el dispositivo: ${error.message.split('\n')[0]}`);
    }
  }

  return 'probe desde DESCONOCIDO → reconciliación verificada; cambio P→P2 y restauración P2→P OK';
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

await check('Progreso parcial: 83 % con el certificado pendiente', async () => {
  await openPage(`${baseUrl}/progreso`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-progreso');
  await scope.getByRole('heading', { name: 'Tu avance en la app' }).waitFor();
  await waitForCondition('progreso general al 83 %', async () =>
    (((await scope.locator('.progress-value').textContent()) || '').trim()) === '83%', 15000);
  await scope.getByText('Vas muy bien, sigue así.').waitFor();
  const completed = await scope.locator('.module-status.completed').count();
  const notStarted = await scope.locator('.module-status.not-started').count();
  assert(completed === 6, `se esperaban 6 bloques completados: ${completed}`);
  assert(notStarted === 1, `se esperaba 1 bloque no iniciado (certificado): ${notStarted}`);
  return '83 % con 6 bloques completados y el certificado pendiente';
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
    // Aviso global de sin conexión visible en toda la app
    const offlineBanner = page.locator('.offline-banner');
    await offlineBanner.waitFor();
    const bannerText = (await offlineBanner.textContent())?.trim() || '';
    assert(bannerText.includes('Sin conexión:'), `banner sin conexión inesperado: ${bannerText}`);
    await page.locator('ion-chip').filter({ hasText: 'Sin conexión' }).first().waitFor();
    await pickRadio(encuestas, 'pregunta1', 'no');
    await pickRadio(encuestas, 'pregunta2', 'no');
    for (const expected of [1, 2]) {
      await encuestas.getByRole('button', { name: 'Enviar encuesta' }).click();
      await encuestas.getByText('guardada localmente').waitFor();
      await waitForCondition(`cola con ${expected} encuesta(s)`, async () => (await readQueue()).length === expected, 15000);
    }

    // La página de progreso sigue funcionando sin conexión, lo avisa y muestra
    // el avance guardado localmente (5 de 6 bloques: 83 %).
    await navigateInApp('/progreso');
    const progresoOffline = page.locator('app-progreso');
    await progresoOffline.getByRole('heading', { name: 'Tu avance en la app' }).waitFor();
    await progresoOffline.getByText('Estás sin conexión. El progreso mostrado se basa en datos guardados localmente').waitFor();
    // En la APK el mapa de progreso se lee de SQLite de forma asíncrona: se espera a
    // que la página muestre el valor guardado en vez de leerlo apenas aparece.
    await waitForCondition('progreso sin conexión al 83 %', async () =>
      (((await progresoOffline.locator('.progress-value').textContent()) || '').trim()) === '83%', 15000);

    // 2) Simulación dos veces: son historial; se encolan y se envían ambas.
    await navigateInApp('/simulaciones');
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
    await navigateInApp('/certificados');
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
  // Al recuperar la red desaparece el aviso global y el encabezado vuelve a "En línea"
  await page.locator('.offline-banner').waitFor({ state: 'hidden', timeout: 60000 });
  await page.locator('ion-chip').filter({ hasText: 'En línea' }).first().waitFor({ timeout: 15000 });
  // El aviso emergente anuncia la recuperación de la conexión
  await waitForCondition('toast de conexión restaurada', async () => {
    const message = await page.locator('ion-toast').first().evaluate(el => String(el.message || '')).catch(() => '');
    return message.includes('Conexión restaurada');
  }, 15000);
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

await check('A1/APK: modo avión REAL (adb) → encola y sincroniza al desactivarlo (A-OF1/A-OF2)', async () => {
  const before = snapshotWrites();
  assert((await readQueue()).length === 0, 'la cola debía estar vacía antes del modo avión');

  const estadoAvion = adbShell('cmd connectivity airplane-mode', { allowFail: true, timeout: 30000 }).trim();
  assert(
    estadoAvion === 'disabled' || estadoAvion === 'enabled',
    `comando de modo avión no disponible en el dispositivo: ${estadoAvion}`
  );

  adbShell('cmd connectivity airplane-mode enable', { allowFail: true, timeout: 30000 });
  try {
    await openPage(`${baseUrl}/encuestas`, { waitUntil: 'domcontentloaded' });
    const encuestas = page.locator('app-encuestas');
    await encuestas.getByRole('heading', { name: 'Encuesta de uso de Nequi' }).waitFor();
    await encuestas.getByText('No hay conexión').waitFor({ timeout: 60000 });
    await pickRadio(encuestas, 'pregunta1', 'si');
    await pickRadio(encuestas, 'pregunta2', 'no');
    await encuestas.getByRole('button', { name: 'Enviar encuesta' }).click();
    await encuestas.getByText('guardada localmente').waitFor({ timeout: 20000 });
    await waitForCondition('encuesta en cola con modo avión real', async () => (await readQueue()).length === 1, 20000);
  } finally {
    adbShell('cmd connectivity airplane-mode disable', { allowFail: true, timeout: 30000 });
  }

  await waitForCondition('sincronización al desactivar el modo avión', async () => (await readQueue()).length === 0, 60000);
  await waitForCondition('POST de la encuesta tras el modo avión', () => writeCount('surveys') === before.surveys + 1, 30000);

  return `modo avión real: cola 1 → 0 y surveys ${before.surveys} → ${writeCount('surveys')}`;
});

await check('Certificado duplicado con red: no se inserta de nuevo, incluso tras recargar', async () => {
  const before = snapshotWrites();
  const attemptsBefore = snapshotAttempts();
  const skippedBefore = (await skippedSyncLogs()).length;
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-certificados');
  // La vista previa se carga con el perfil del usuario: nombre y cédula
  await scope.getByText('Usuario E2E').first().waitFor();
  await scope.getByText(`C.C. ${testCedula}`).waitFor();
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

await check('Certificado: PDF nativo (selector de documentos) sin escribir en Supabase', async () => {
  const scope = page.locator('app-certificados');
  const before = snapshotWrites();
  const attemptsBefore = snapshotAttempts();

  await scope.getByRole('button', { name: 'Descargar certificado en PDF' }).click();

  // En Android se abre el selector de documentos del sistema (ACTION_CREATE_DOCUMENT).
  const picker = await waitForTopActivity(/documentsui/i, 'el selector de documentos para guardar el PDF', 60000);
  console.log(`  [sistema] ${picker}`);

  const findSaveNode = nodes => nodes.find(node => node.resourceId === 'android:id/button1')
    || nodes.find(node => /^(SAVE|Save|Guardar)$/i.test(node.text));

  // En emuladores lentos la barra inferior del selector (nombre + SAVE) tarda en
  // aparecer: se sondea la jerarquía hasta 25 s en lugar de leerla una sola vez.
  let nodes = [];
  let saveNode = null;
  const saveDeadline = Date.now() + 25000;
  while (Date.now() < saveDeadline) {
    nodes = await dumpUi();
    saveNode = findSaveNode(nodes);
    if (saveNode) break;
    await sleep(700);
  }
  if (!saveNode) {
    // Si el selector quedó abierto, se cierra para no bloquear los pasos siguientes.
    if (/documentsui/i.test(topActivity())) {
      adbShell('input keyevent 4', { allowFail: true });
    }
    throw new Error(`no se encontró el botón Guardar del selector: ${nodes.filter(node => node.text).map(node => node.text).join(' | ')}`);
  }
  tapBounds(saveNode.bounds);

  // Si el archivo ya existe, el selector pide reemplazarlo.
  const replaceDeadline = Date.now() + 5000;
  while (Date.now() < replaceDeadline) {
    await sleep(500);
    if (!/documentsui/i.test(topActivity())) break;
    const dialogNodes = await dumpUi();
    const replaceNode = dialogNodes.find(node => /^(REPLACE|Replace|OK|Reemplazar)$/i.test(node.text));
    if (replaceNode) {
      tapBounds(replaceNode.bounds);
      break;
    }
  }

  await scope.getByText('PDF guardado correctamente').waitFor({ timeout: 60000 });
  assert(JSON.stringify(snapshotWrites()) === JSON.stringify(before), 'guardar el PDF no debe escribir en Supabase');
  assert(JSON.stringify(snapshotAttempts()) === JSON.stringify(attemptsBefore), 'guardar el PDF no debe intentar POST a Supabase');

  // El archivo queda en Descargas o Documentos del dispositivo.
  const listing = adbShell('ls -t /sdcard/Download/certificado-nequi*.pdf /sdcard/Documents/certificado-nequi*.pdf 2>/dev/null', { allowFail: true });
  const devicePdf = listing.split(/\r?\n/).map(line => line.trim()).find(line => line.startsWith('/') && line.endsWith('.pdf'));
  assert(devicePdf, `no se encontró el PDF guardado en el dispositivo: ${listing.trim()}`);
  const header = adbShell(`head -c 5 "${devicePdf}"`, { allowFail: true }).trim();
  assert(header === '%PDF-', `el archivo guardado no es un PDF válido: ${JSON.stringify(header)}`);
  const bytes = Number(adbShell(`stat -c %s "${devicePdf}"`, { allowFail: true }).trim());
  assert(bytes > 1000, `el PDF guardado es demasiado pequeño: ${bytes} bytes`);

  // Copia del PDF a la carpeta de evidencias de la prueba.
  const pdfPath = join(evidenceDir, 'certificado-nequi.pdf');
  const pdfBytes = execFileSync(adbPath, ['-s', serial, 'exec-out', 'cat', `"${devicePdf}"`], {
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60000
  });
  writeFileSync(pdfPath, pdfBytes);

  await page.screenshot({ path: join(evidenceDir, '12-certificado-pdf.png') });
  return `PDF nativo en ${devicePdf} (${bytes} bytes, cabecera %PDF-) copiado a ${pdfPath}; sin escrituras en Supabase`;
});

await check('Certificado con otro nombre/fecha: contenido distinto sí se inserta', async () => {
  const before = snapshotWrites();
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-certificados');
  await waitForCondition('nombre del perfil cargado en el certificado', async () =>
    (await scope.locator('#nombre').inputValue()) === 'Usuario E2E', 10000);
  await scope.locator('#nombre').fill('Usuario E2E Editado');
  await scope.locator('#fecha').fill('02/02/2027');
  await scope.getByText('Emitido el 02/02/2027').waitFor();
  await scope.getByRole('button', { name: 'Guardar certificado' }).click();
  await scope.getByText('Certificado generado correctamente').waitFor();
  await waitForCondition('POST del certificado con contenido distinto', () => writeCount('certificates') === before.certificates + 1, 15000);
  const ops = await readSyncedOps();
  const certificateFingerprints = ops.filter(op => op.startsWith('fp:certificate:'));
  assert(certificateFingerprints.length === 2, `debería haber 2 huellas de certificado (original y editado): ${certificateFingerprints.join(', ')}`);
  return `certificates: ${before.certificates} → ${writeCount('certificates')} (contenido nuevo → nueva fila); huellas fp:certificate=${certificateFingerprints.length}`;
}, 1500);

await check('Progreso del curso: 100 % y los 7 bloques completados', async () => {
  await openPage(`${baseUrl}/progreso`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-progreso');
  await scope.getByRole('heading', { name: 'Tu avance en la app' }).waitFor();
  await waitForCondition('progreso general al 100 %', async () =>
    (((await scope.locator('.progress-value').textContent()) || '').trim()) === '100%', 15000);
  await scope.getByText('Has completado todo el curso.').waitFor();
  const completed = await scope.locator('.module-status.completed').count();
  assert(completed === 7, `se esperaban 7 bloques completados: ${completed}`);
  const progress = await readProgress(testEmail);
  for (const key of ['modulos', 'sendMoney', 'receivePayments', 'payServices', 'simulation', 'survey', 'certificate']) {
    assert((progress[key] ?? 0) === 1, `el bloque ${key} debería estar al 100 %: ${progress[key]}`);
  }
  await page.screenshot({ path: join(evidenceDir, '12a-progreso-100.png') });
  return '100 % con 7/7 bloques completados';
});

await check('Configuración: modo oscuro, tamaño de texto y exportación de logs', async () => {
  const settingsKey = `${expectedPrefix}settings:${testEmail}`;
  const bodyClasses = () => page.evaluate(() => Array.from(document.body.classList));
  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  let scope = page.locator('app-configuracion');
  await scope.getByRole('heading', { name: 'Opciones de accesibilidad' }).waitFor();

  // Modo oscuro: activar, recargar (debe persistir) y desactivar
  await scope.locator('ion-toggle[aria-label="Activar modo oscuro"]').click();
  await scope.getByText('Modo oscuro activado').waitFor();
  assert((await bodyClasses()).includes('dark'), `body debería tener la clase dark: ${(await bodyClasses()).join(' ')}`);
  let settings = await readJsonLocal(settingsKey);
  assert(settings?.modoOscuro === true, `settings.modoOscuro debería ser true: ${JSON.stringify(settings)}`);
  await page.screenshot({ path: join(evidenceDir, '12d-modo-oscuro.png') });

  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  scope = page.locator('app-configuracion');
  await scope.getByRole('heading', { name: 'Opciones de accesibilidad' }).waitFor();
  await waitForCondition('modo oscuro aplicado tras recargar', async () => (await bodyClasses()).includes('dark'), 10000);

  await scope.locator('ion-toggle[aria-label="Activar modo oscuro"]').click();
  await scope.getByText('Modo claro activado').waitFor();
  assert(!(await bodyClasses()).includes('dark'), `body no debería tener la clase dark: ${(await bodyClasses()).join(' ')}`);
  settings = await readJsonLocal(settingsKey);
  assert(settings?.modoOscuro === false, `settings.modoOscuro debería ser false: ${JSON.stringify(settings)}`);

  // Tamaño de texto: las clases CSS reales son text-small | text-medium | text-large
  // y al cambiar deben reemplazarse (no acumularse).
  const expectTextClass = async (value, expectedClass) => {
    await scope.locator(`ion-segment-button[value="${value}"]`).click();
    await waitForCondition(`tamaño de texto ${value} guardado`, async () => (await readJsonLocal(settingsKey))?.tamanoTexto === value, 10000);
    const classes = await bodyClasses();
    const textClasses = classes.filter(name => name.startsWith('text-'));
    assert(
      textClasses.length === 1 && textClasses[0] === expectedClass,
      `body debería tener solo la clase ${expectedClass}: ${classes.join(' ')}`
    );
  };

  await expectTextClass('grande', 'text-large');
  await expectTextClass('pequeno', 'text-small');
  await expectTextClass('medio', 'text-medium');

  // Persistencia: al recargar se vuelven a aplicar las clases guardadas
  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  scope = page.locator('app-configuracion');
  await scope.getByRole('heading', { name: 'Opciones de accesibilidad' }).waitFor();
  await waitForCondition('configuración aplicada tras recargar', async () => {
    const classes = await bodyClasses();
    return classes.includes('text-medium') &&
      !classes.includes('text-large') &&
      !classes.includes('text-small') &&
      !classes.includes('dark');
  }, 10000);

  // Exportación de logs en JSON, TXT y CSV: en la APK se escribe en el
  // dispositivo mediante Capacitor Filesystem (Documents/OVA-Nequi o caché).
  // El mensaje de la UI incluye el destino; se lee el archivo con el plugin
  // Filesystem, se valida el formato y se guarda una copia en evidencias.
  const exportLogs = async (format, accessibleName, marker) => {
    await scope.getByRole('button', { name: accessibleName }).click();
    const statusNote = scope.locator('.status-note');
    await statusNote.filter({ hasText: `Registros exportados (${format})` }).waitFor({ timeout: 60000 });
    const message = ((await statusNote.textContent()) || '').trim();
    const destination = message.replace(/^.*?\):\s*/, '').trim();
    const fileName = decodeURIComponent((destination.split('/').pop() || '').split('\\').pop());
    assert(fileName.length > 0, `no se pudo obtener el nombre del archivo exportado (${format}): ${message}`);
    const fileResult = await readDeviceExportFile(fileName);
    assert(fileResult.ok, `no se pudo leer el archivo exportado ${format} (${fileName}): ${fileResult.error}`);
    const content = fileResult.content;
    assert(content.includes(marker), `la exportación ${format} no contiene el marcador esperado: ${marker}`);
    writeFileSync(join(evidenceDir, fileName), content);
    return { content, fileName, destination };
  };

  const jsonExport = await exportLogs('JSON', 'Exportar registros de diagnóstico en JSON', '"entries"');
  const exported = JSON.parse(jsonExport.content);
  assert(Array.isArray(exported.entries) && exported.entries.length > 0, 'la exportación JSON debe incluir entradas');
  assert(exported.metadata?.platform === 'android', `plataforma inesperada en la exportación: ${JSON.stringify(exported.metadata?.platform)}`);
  const txtExport = await exportLogs('TXT', 'Exportar registros de diagnóstico en TXT', 'OVA Nequi - registros de diagnostico');
  const csvExport = await exportLogs('CSV', 'Exportar registros de diagnóstico en CSV', 'timestamp,level,source,route,message,details');
  const csvRows = csvExport.content.split('\r\n').filter(Boolean).length;
  assert(csvRows > 1, `la exportación CSV debería tener filas: ${csvRows}`);

  // Eco de depuración: activar y desactivar (clave local del ambiente)
  const echoKey = `${expectedPrefix}ova-nequi-dev-echo`;
  const echoToggle = scope.locator('ion-toggle[aria-label="Activar eco de depuración en consola"]');
  await echoToggle.click();
  await scope.getByText('Eco de depuración activado').waitFor();
  assert(await readLocal(echoKey) === '1', 'el eco de depuración debería quedar en 1');
  await echoToggle.click();
  await scope.getByText('Eco de depuración desactivado').waitFor();
  assert(await readLocal(echoKey) === '0', 'el eco de depuración debería quedar en 0');

  const finalSettings = await readJsonLocal(settingsKey);
  assert(
    finalSettings?.modoOscuro === false && finalSettings?.tamanoTexto === 'medio',
    `configuración final inesperada: ${JSON.stringify(finalSettings)}`
  );
  await page.screenshot({ path: join(evidenceDir, '12e-configuracion.png') });
  return `modo oscuro on/off, text-large → text-small → text-medium persistidos; exportados JSON (${exported.entries.length} entradas), TXT (${txtExport.content.length} caracteres) y CSV (${csvRows} filas); eco de depuración on/off`;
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
  await writeLocal(`${expectedPrefix}pendingSyncQueue`, JSON.stringify([...queue, replayed]));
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

await check('Usuario nuevo: preferencias propias y progreso aislado (0 %)', async () => {
  // El registro permite elegir modo oscuro y tamaño de texto: se guardan por usuario
  await registerFromUi(testEmailB, testCedulaB, { modoOscuro: true, tamanoTexto: 'grande' });
  await loginFromUi(testEmailB);

  const settingsB = await readJsonLocal(`${expectedPrefix}settings:${testEmailB}`);
  assert(
    settingsB?.modoOscuro === true && settingsB?.tamanoTexto === 'grande',
    `preferencias del segundo usuario inesperadas: ${JSON.stringify(settingsB)}`
  );
  const settingsA = await readJsonLocal(`${expectedPrefix}settings:${testEmail}`);
  assert(
    settingsA?.modoOscuro === false && settingsA?.tamanoTexto === 'medio',
    `las preferencias del primer usuario no deben cambiar: ${JSON.stringify(settingsA)}`
  );
  // Home aplica las preferencias del usuario en línea (modo oscuro y texto grande)
  await page.locator('app-home').getByRole('heading', { name: 'Plataforma de Aprendizaje Nequi' }).waitFor();
  await waitForCondition('home aplica modo oscuro y texto grande', async () => {
    const style = await page.evaluate(() => ({
      backgroundColor: document.body.style.backgroundColor,
      fontSize: document.body.style.fontSize
    }));
    return style.backgroundColor === 'rgb(18, 18, 18)' && style.fontSize === '20px';
  }, 10000);

  // Progreso propio en 0 %: no hereda nada del primer usuario
  await openPage(`${baseUrl}/progreso`, { waitUntil: 'domcontentloaded' });
  const progreso = page.locator('app-progreso');
  await progreso.getByRole('heading', { name: 'Tu avance en la app' }).waitFor();
  await progreso.getByText('Comienza a aprender con los módulos.').waitFor();
  const percent = ((await progreso.locator('.progress-value').textContent()) || '').trim();
  assert(percent === '0%', `el progreso del usuario nuevo debería ser 0%: ${percent}`);
  const completed = await progreso.locator('.module-status.completed').count();
  assert(completed === 0, `no debería haber bloques completados: ${completed}`);
  const notStarted = await progreso.locator('.module-status.not-started').count();
  assert(notStarted === 7, `se esperaban 7 bloques no iniciados: ${notStarted}`);

  // Certificado bloqueado hasta completar el curso: sin POST y sin selector de PDF
  const beforeWrites = snapshotWrites();
  const beforeAttempts = snapshotAttempts();
  await openPage(`${baseUrl}/certificados`, { waitUntil: 'domcontentloaded' });
  const certificados = page.locator('app-certificados');
  const topBefore = topActivity();

  // La vista previa refleja lo que se escribe en nombre y fecha
  await waitForCondition('nombre del perfil cargado en el certificado', async () =>
    (await certificados.locator('#nombre').inputValue()) === 'Usuario E2E', 10000);
  await certificados.locator('#nombre').fill('Nombre Editado E2E');
  await certificados.locator('h3').filter({ hasText: 'Nombre Editado E2E' }).waitFor();
  await certificados.locator('#fecha').fill('01/01/2027');
  await certificados.getByText('Emitido el 01/01/2027').waitFor();

  // Certificado bloqueado hasta completar el curso: sin POST y sin descarga
  await certificados.getByRole('button', { name: 'Guardar certificado' }).click();
  await certificados.getByText('Debes completar todos los módulos, la simulación y la encuesta antes de generar el certificado.').waitFor();
  await certificados.getByRole('button', { name: 'Descargar certificado en PDF' }).click();
  await certificados.getByText('Debes completar todos los módulos, la simulación y la encuesta antes de descargar el certificado.').waitFor();
  await page.waitForTimeout(800);
  assert(writeCount('certificates') === beforeWrites.certificates, 'no debería insertar certificado si el curso no está completo');
  assert(postAttempts('certificates') === beforeAttempts.certificates, 'no debería intentar POST de certificado si el curso no está completo');
  assert(!/documentsui/i.test(topActivity()), `no debería abrir el selector de PDF si el curso no está completo: ${topActivity()}`);
  assert(topActivity() === topBefore, `la actividad en primer plano no debería cambiar: ${topActivity()}`);
  await page.screenshot({ path: join(evidenceDir, '12c-usuario-nuevo-certificado-bloqueado.png') });
  return `preferencias propias (oscuro/grande) sin tocar las del primero; progreso ${percent} y 0/7 bloques completados; vista previa edita nombre/fecha; certificado bloqueado (sin POST ni descarga)`;
}, 1500);

await check('A1/W6: el cambio de usuario cierra la sesión remota anterior y abre la del nuevo', async () => {
  const logs = await readAppLogs();
  const cerrada = logs.some(entry =>
    entry.source === 'auth' && entry.message === 'sesion-anterior-cerrada' && entry.details?.motivo === 'cambio-de-cuenta'
  );
  assert(cerrada, 'no se registró auth: sesion-anterior-cerrada (motivo cambio-de-cuenta)');

  const sesionUid = await readSupabaseSessionUserId();
  const perfilB = await readJsonLocal(`${expectedPrefix}user:${testEmailB}`);
  const perfilA = await readJsonLocal(`${expectedPrefix}user:${testEmail}`);
  assert(sesionUid, 'no hay sesión remota de Supabase tras el login del segundo usuario');
  assert(perfilB?.remoteUserId === sesionUid, `remoteUserId de B (${perfilB?.remoteUserId}) ≠ sesión (${sesionUid})`);
  assert(perfilA?.remoteUserId && perfilA.remoteUserId !== sesionUid, 'la sesión remota debería ser la del usuario B, no la de A');

  return `sesion-anterior-cerrada registrada; sesión activa del usuario B (${sesionUid})`;
});

await check('Otro usuario con el mismo contenido sí se envía (huella por usuario)', async () => {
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
  await page.screenshot({ path: join(evidenceDir, '12f-segundo-usuario-encuesta.png') });
  return `mismo contenido con ${testEmailB}: surveys ${before.surveys} → ${writeCount('surveys')}; huellas fp:survey=${surveyFingerprints.length}`;
}, 1500);

await check('A1/T16: cada usuario lee solo sus filas (SELECT con JWT propio)', async () => {
  const uidA = (await readJsonLocal(`${expectedPrefix}user:${testEmail}`))?.remoteUserId;
  const uidB = (await readJsonLocal(`${expectedPrefix}user:${testEmailB}`))?.remoteUserId;
  assert(uidA && uidB && uidA !== uidB, 'se esperaban dos UIDs distintos (A y B)');
  const tokenA = tokensPorUid.get(uidA);
  const tokenB = tokensPorUid.get(uidB);
  assert(tokenA && tokenB, 'faltan JWT capturados de A o de B');

  const restUrl = `${environmentEntry.url.replace(/\/$/, '')}/rest/v1`;
  const lecturaA = await ejecutarLecturaPropia({
    restUrl, anonKey: environmentEntry.anonKey, accessToken: tokenA, uid: uidA
  });
  const lecturaB = await ejecutarLecturaPropia({
    restUrl, anonKey: environmentEntry.anonKey, accessToken: tokenB, uid: uidB
  });
  assert(lecturaA.filas > 0, 'el usuario A debería ver sus filas');
  assert(lecturaB.filas > 0, 'el usuario B debería ver sus filas');

  return `A: ${lecturaA.detalle} | B: ${lecturaB.detalle}`;
});

await check('A1: todas las escrituras usaron JWT propio (sin Bearer anon) y user_id = sub', async () => {
  assert(apiRequests.length > 0, 'no hubo intentos de escritura registrados');

  const { malFirmadas, uids } = resumirEscriturasA1(apiRequests);
  assert(malFirmadas.length === 0, `escrituras mal firmadas: ${JSON.stringify(malFirmadas)}`);
  assert(uids.length === 2, `se esperaban 2 identidades (usuario A y usuario B), hubo ${uids.length}: ${uids.join(', ')}`);

  return `${apiRequests.length} POSTs, todos con Bearer JWT y user_id = sub; 2 identidades distintas`;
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

// Se congela la evidencia completa antes de probar "Limpiar registros", que
// vacía los logs del navegador.
const syncedOpsAtEnd = await readSyncedOps();
const skippedSyncAtEnd = (await skippedSyncLogs()).map(entry => ({
  id: entry.details?.id,
  tipo: entry.details?.tipo,
  usuario: entry.details?.usuario,
  timestamp: entry.timestamp
}));

await check('Configuración: limpiar registros de diagnóstico', async () => {
  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  const scope = page.locator('app-configuracion');
  await scope.getByRole('heading', { name: 'Opciones de accesibilidad' }).waitFor();
  const beforeEntries = await readAppLogs();
  assert(beforeEntries.length > 0, 'debería haber registros antes de limpiar');

  await scope.getByRole('button', { name: 'Eliminar registros de diagnóstico' }).click();
  await scope.getByText('Registros de diagnóstico eliminados').waitFor();
  await page.waitForTimeout(300);
  const afterEntries = await readAppLogs();
  const oldIds = new Set(beforeEntries.map(entry => entry.id));
  assert(afterEntries.every(entry => !oldIds.has(entry.id)), 'los registros anteriores deberían haberse eliminado');

  // La app vuelve a registrar actividad después de limpiar, sin errores
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  const fresh = await readAppLogs();
  assert(fresh.length > 0, 'la app debería volver a registrar actividad tras limpiar');
  const errors = fresh.filter(entry => entry.level === 'error');
  assert(errors.length === 0, `errores en los registros nuevos: ${errors.map(entry => entry.message).join(' | ')}`);
  return `limpiados ${beforeEntries.length} registros; ${fresh.length} nuevos sin errores`;
});

await check('Cerrar sesión: cancelar mantiene la sesión y confirmar redirige al login', async () => {
  const loginKey = `${expectedPrefix}login`;

  // Cancelar: la sesión sigue activa
  await page.locator('ion-button.logout-button').click();
  const alert = page.locator('ion-alert');
  await alert.getByRole('button', { name: 'Cancelar' }).click();
  await alert.waitFor({ state: 'hidden', timeout: 10000 });
  const session = await readLocal(loginKey);
  assert(session && session.includes(testEmailB), `la sesión de ${testEmailB} debería seguir activa: ${session}`);

  // Confirmar: cierra la sesión, avisa y redirige al login
  await page.locator('ion-button.logout-button').click();
  await alert.getByRole('button', { name: 'Salir' }).click();
  await page.waitForURL('**/login', { timeout: 15000 });
  const loginAfter = await readLocal(loginKey);
  assert(!loginAfter || loginAfter === '' || loginAfter === '""', `la clave login debería quedar vacía: ${loginAfter}`);
  const toastMessage = await page.locator('ion-toast').first().evaluate(el => el.message ?? '').catch(() => '');
  assert(toastMessage.includes('Sesión cerrada'), `toast inesperado: ${toastMessage}`);

  // El guard vuelve a proteger las rutas privadas
  await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => undefined);
  await page.waitForURL('**/login', { timeout: 15000 });
  return 'cancelar conservó la sesión; confirmar dejó login vacío, mostró "Sesión cerrada" y redirigió a /login';
});

await check('A1: tras cerrar sesión no queda la sesión remota de Supabase en la WebView', async () => {
  await ensurePage();
  const restantes = await page.evaluate(() =>
    Object.keys(localStorage).filter(key => /^sb-.*-auth-token(\.\d+)?$/.test(key))
  );
  assert(restantes.length === 0, `quedan claves de sesión de Supabase: ${restantes.join(', ')}`);
  return 'sin claves sb-*-auth-token tras el logout (signOut best-effort ejecutado)';
});

await check('Sesión expirada (24 h): se cierra y se pide login', async () => {
  const waitForExpiredToast = () => waitForCondition('toast de sesión expirada', async () => {
    const message = await page.locator('ion-toast').first().evaluate(el => String(el.message || '')).catch(() => '');
    return message.includes('Sesión expirada');
  }, 10000);
  const expireStoredLogin = async () => {
    const storedLogin = await readJsonLocal(`${expectedPrefix}login`);
    // La app compara `expires` con el reloj del dispositivo: el teléfono puede tener
    // una hora distinta a la del equipo que ejecuta la prueba, así que el vencimiento
    // se calcula con el reloj de la propia WebView.
    const deviceNow = await page.evaluate(() => Date.now());
    const expiredLogin = { ...(storedLogin || {}), expires: deviceNow - 60 * 1000 };
    await writeLocal(`${expectedPrefix}login`, JSON.stringify(expiredLogin));
  };

  // 1) Sesión vencida al recargar una ruta privada: la guarda redirige al login.
  // El toast dura 2 s: se observa desde antes de disparar la recarga.
  await loginFromUi(testEmailB);
  await expireStoredLogin();
  await Promise.all([
    waitForExpiredToast(),
    (async () => {
      await openPage(`${baseUrl}/home`, { waitUntil: 'domcontentloaded' });
      await page.waitForURL('**/login', { timeout: 15000 });
    })()
  ]);
  const loginAfter = await readLocal(loginKey);
  assert(!loginAfter || loginAfter === '' || loginAfter === '""', `la clave login debería quedar vacía tras expirar: ${loginAfter}`);

  // 2) Con la página ya abierta (sin navegar): un interruptor de Configuración consulta
  //    la sesión, la app la cierra y debe volver sola al login con el aviso.
  await loginFromUi(testEmailB);
  await openPage(`${baseUrl}/configuracion`, { waitUntil: 'domcontentloaded' });
  await page.locator('app-configuracion').getByRole('heading', { name: 'Opciones de accesibilidad' }).waitFor({ timeout: 15000 });
  await expireStoredLogin();
  await Promise.all([
    waitForExpiredToast(),
    (async () => {
      await page.locator('ion-toggle[aria-label="Activar modo oscuro"]').click();
      await page.waitForURL('**/login', { timeout: 15000 });
    })()
  ]);
  const loginAfterOpenPage = await readLocal(loginKey);
  assert(!loginAfterOpenPage || loginAfterOpenPage === '' || loginAfterOpenPage === '""', `la clave login debería quedar vacía tras expirar con la página abierta: ${loginAfterOpenPage}`);

  return 'sesión con expires vencido → login vacío y redirección a /login (también en página abierta) con aviso "Sesión expirada"';
});

await page.screenshot({ path: join(evidenceDir, '13-final.png') });
await context.close();
await browser.close();

// Evidencia extra de la APK: versión instalada, BD SQLite y logcat reciente.
const packageInfo = adb(['shell', 'dumpsys', 'package', pkg], { allowFail: true });
const installedVersion = (packageInfo.match(/versionName=([^\r\n]+)/) || [])[1]?.trim() || '';
const installedCode = (packageInfo.match(/versionCode=(\d+)/) || [])[1] || '';
const logcatOut = adb(['logcat', '-d', '-t', '4000'], { allowFail: true, timeout: 60000 });
const logcatLines = logcatOut.split(/\r?\n/).filter(line =>
  line.includes(pkg) || /Capacitor|chromium|FATAL|AndroidRuntime/i.test(line)
);
const logcatPath = join(evidenceDir, 'logcat.txt');
writeFileSync(logcatPath, logcatLines.join('\n'));

// A-HY1: el logcat no debe contener excepciones fatales de la APK.
const logcatFatales = [];
for (let i = 0; i < logcatLines.length; i++) {
  if (/FATAL EXCEPTION/.test(logcatLines[i]) && logcatLines.slice(i, i + 6).some(line => line.includes(pkg))) {
    logcatFatales.push(logcatLines[i]);
  }
}
await check('A1/APK: logcat sin errores fatales de la APK (A-HY1)', async () => {
  assert(logcatFatales.length === 0, `logcat con errores fatales: ${logcatFatales.slice(0, 5).join(' | ')}`);
  return `logcat revisado: ${logcatLines.length} líneas, 0 errores fatales`;
}, 0);

const summary = {
  baseUrl,
  expectedPrefix,
  testEmail,
  testEmailB,
  evidenceDir,
  device: { ...deviceInfo, installedVersionName: installedVersion, installedVersionCode: installedCode },
  database: dbName,
  memory: { atStart: memoryAtStart, atEnd: memorySample() },
  results,
  supabaseHosts: [...supabaseHosts],
  apiWrites,
  apiRequests,
  syncedOps: syncedOpsAtEnd,
  skippedSyncLogs: skippedSyncAtEnd,
  logsClearedAfterCapture: true,
  logcat: logcatPath,
  consoleErrors,
  consoleWarnings,
  pageErrors,
  failedRequests,
  httpErrors
};
const resumenJson = JSON.stringify(summary, null, 2);
const logsJson = JSON.stringify(appLogEntries, null, 2);

// P1–P8: antes de escribir, comprobar que las evidencias no contienen la
// contraseña E2E, la clave publishable completa, JWT ni tokens.
const p8 = verificarEvidencias({
  resumen: resumenJson,
  logs: logsJson,
  logcat: logcatLines.join('\n')
}, secretosE2E);
if (!p8.ok) {
  console.error('P8 FALLÓ — no se escriben las evidencias del E2E:', p8.hallazgos.join('; '));
  process.exit(2);
}

writeFileSync(join(evidenceDir, 'resumen.json'), resumenJson);
writeFileSync(join(evidenceDir, 'logs-aplicacion.json'), logsJson);

console.log('\n===== RESUMEN =====');
console.log(`Dispositivo: ${deviceInfo.manufacturer} ${deviceInfo.model} · Android ${deviceInfo.android} (SDK ${deviceInfo.sdk}) · ${serial} (${deviceInfo.kind})`);
console.log(`Paquete: ${pkg} · versionName=${installedVersion} · versionCode=${installedCode} · SQLite=${dbName}`);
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

// Sondeo de conectividad: las APK anteriores sondeaban /rest/v1/ (401) y las
// actuales /storage/v1/version (200); se aceptan ambos por compatibilidad.
const expectedHttp = entry => /^\d{3} .*\/(?:rest\/v1\/|storage\/v1\/version)\?probe=/.test(entry);
const unexpectedHttp = httpErrors.filter(entry => !expectedHttp(entry));
// Errores de red transitorios del entorno (no de la app): reset/refused/empty, el
// navegador sin red durante la fase offline y el socket desconectado del emulador.
const transientNet = /net::ERR_CONNECTION_RESET|net::ERR_CONNECTION_REFUSED|net::ERR_EMPTY_RESPONSE|net::ERR_INTERNET_DISCONNECTED|net::ERR_SOCKET_NOT_CONNECTED/;
const environmentNetIssues = failedRequests.filter(entry => transientNet.test(entry));
// La WebView de Android pedía la portada por defecto de los <video> sin `poster`
// (android-webview-video-poster:) y la bloqueaba por CORS. Desde que la app define
// `poster="assets/video-poster.svg"` esos avisos ya no deben aparecer: si
// reaparecen cuentan como fallo (error de consola y petición fallida no exentos).
const transientConsole = consoleErrors.filter(entry => transientNet.test(entry));
const unexpectedFailed = failedRequests.filter(entry =>
  !/ERR_ABORTED|NS_BINDING_ABORTED/.test(entry) && !transientNet.test(entry)
);
// El sondeo de conectividad actual usa /storage/v1/version (200); las APK anteriores
// usaban /rest/v1/ (401/504 según el gateway) y esos códigos siguen clasificados.
const probeConsole = consoleErrors.filter(entry => /Failed to load resource: the server responded with a status of (401|504)/.test(entry));
const unexpectedConsole = consoleErrors.filter(entry =>
  !/Failed to load resource: the server responded with a status of (401|504)/.test(entry) &&
  !transientNet.test(entry)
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
