// Catálogo y funciones compartidas de los escenarios A1 para las suites E2E
// (web y APK). Lo importan scripts/e2e-web-smoke.mjs y scripts/e2e-apk-smoke.mjs.
//
// Funciones con `fetchImpl` inyectable (probadas en e2e-auth-steps.spec.mjs):
//  - ejecutarNegativasRls(): INSERT anon, SELECT anon e INSERT con user_id ajeno
//    deben ser rechazados por RLS/permisos.
//  - ejecutarLecturaPropia(): SELECT con JWT propio → 200 y SOLO filas del uid
//    (RLS de lectura por usuario, T16).
//  - resumirEscriturasA1(): evalúa la firma de todas las escrituras capturadas.
//
// Uso:
//   import { ESCENARIOS_WEB, ESCENARIOS_APK, ejecutarNegativasRls } from './e2e-auth-steps.mjs';
export const ESCENARIOS_WEB = [
  { id: 'W0', titulo: 'Paso 0 (K1–K5) disponible antes de probar', pasos: ['e2e-check-projects.mjs OK para Integration'], cobertura: 'scripts/e2e-check-projects.mjs (ejecutado en Integration)' },
  { id: 'W1', titulo: 'Registro sin red → cola con dueño original', pasos: ['offline', 'registrar', 'ver cola 1 con userEmail'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W2', titulo: 'Login offline → sesión local, sin vínculo', pasos: ['offline', 'login', 'sin VINCULADA'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W3', titulo: 'Login con red → VINCULADA y flush de cola pendiente (R2)', pasos: ['online', 'login', 'flush'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W4', titulo: 'Cola con identidad por elemento (R4)', pasos: ['offline pre-vinculación', 'vincular', 'asociación al UUID'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W5', titulo: 'JWT en escrituras (no anon) + user_id', pasos: ['POST con Bearer JWT', 'payload user_id'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (checks A1)' },
  { id: 'W6', titulo: 'Cambio de usuario: signOut anterior (5.2)', pasos: ['login A', 'login B', 'signOut previo'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (check A1/W6)' },
  { id: 'W7', titulo: 'Cambio de contraseña normal (remoto primero)', pasos: ['changePassword ok', 'hash local actualizado'], cobertura: 'scripts/e2e-auth-password.mjs + unitarias storage.service.spec.ts + C1 Etapa B' },
  { id: 'W8', titulo: 'Cambio de contraseña con timeout → DESCONOCIDO', pasos: ['simular timeout', 'estado DESCONOCIDO', 'hash intacto'], cobertura: 'scripts/e2e-auth-password.mjs + unitarias storage.service.spec.ts (5.5.2)' },
  { id: 'W9', titulo: 'Cambio de contraseña: recarga y reintento (PERSISTIDO)', pasos: ['LOCAL_PENDIENTE + PERSISTIDO', 'reiniciar app', 'IDLE'], cobertura: 'scripts/e2e-auth-password.mjs (W9/W18) + unitarias storage.service.spec.ts (5.5.2/C2)' },
  { id: 'W10', titulo: 'Cambio de contraseña: probe() reconciliación', pasos: ['DESCONOCIDO', 'probe', 'tabla 5.5.3'], cobertura: 'scripts/e2e-auth-password.mjs + unitarias storage.service.spec.ts (5.5.3)' },
  { id: 'W11', titulo: 'RESTRINGIDO sin sobrescribir (5.1-B)', pasos: ['perfil previo', 'aviso no bloqueante'], cobertura: 'scripts/e2e-auth-password.mjs (W11) + unitarias auth-remote.service.spec.ts (U2) + supabase-auth.gateway.spec.ts' },
  { id: 'W12', titulo: 'Perfil previo (sin cuenta remota)', pasos: ['RESTRINGIDO', 'datos locales intactos'], cobertura: 'Unitarias auth-remote.service.spec.ts / storage.service.spec.ts' },
  { id: 'W13', titulo: 'Logout sin red (5.2)', pasos: ['offline', 'logout', 'sesión local borrada', 'signOut best-effort'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W14', titulo: 'Expiración de sesión 24 h (local)', pasos: ['sesión vencida', 'toast + /login'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs' },
  { id: 'W15', titulo: 'Idempotencia de sincronización', pasos: ['reenvío omitido', 'contenido idéntico no duplica'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs' },
  { id: 'W16', titulo: 'Asociación T16 (user_id en filas)', pasos: ['SELECT por user_id'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (check A1/T16: SELECT propio) + RLS SELECT own' },
  { id: 'W17', titulo: 'C1: captura sanitizada + comportamiento real de endpoints', pasos: ['auth-probe-capture.mjs', 'P8 sin secretos'], cobertura: 'scripts/auth-probe-capture.mjs --etapa A/B (ejecutado en Integration) + scripts/simulate-auth-probe.mjs' },
  { id: 'W18', titulo: 'C2: F5 tras cada estado decisorio', pasos: ['reiniciar app', 'estados presentes'], cobertura: 'scripts/e2e-auth-password.mjs (estados C2 tras F5) + scripts/e2e-auth-offline.mjs (F5) + unitarias storage.service.spec.ts (C2)' },
  { id: 'W19', titulo: 'T13: sin Bearer eyJ/tokens/passwords/anon key en evidencias', pasos: ['auditar resumen.json', '0 apariciones'], cobertura: 'Auditoría P8 antes de escribir evidencias en e2e-web-smoke.mjs, e2e-apk-smoke.mjs y e2e-auth-offline.mjs' },
  { id: 'W20', titulo: '40 pasos originales', pasos: ['40/40'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (40 pasos originales + checks A1)' }
];

export const ESCENARIOS_APK = [
  { id: 'A0', titulo: 'Paso 0 disponible (K1–K5)', pasos: ['e2e-check-projects OK'], cobertura: 'scripts/e2e-check-projects.mjs' },
  { id: 'A-P1', titulo: 'Vinculación en APK (storage seguro)', pasos: ['login', 'UUID en perfil'], cobertura: 'scripts/e2e-apk-smoke.mjs (login + perfil VINCULADA)' },
  { id: 'A-P2', titulo: 'Sesión remota en storage adapter', pasos: ['persistencia'], cobertura: 'scripts/e2e-apk-smoke.mjs (check force-stop y relanzamiento)' },
  { id: 'A-P3', titulo: 'Reconciliación tras reinicio (C2)', pasos: ['EN_MEMORIA→PERDIDO', 'PERSISTIDO reintento'], cobertura: 'scripts/e2e-apk-smoke.mjs (estados C2 en dispositivo + reinicio completo opcional con E2E_APK_REBOOT=1) + unitarias C2' },
  { id: 'A-P4', titulo: 'Cola con identidad por elemento', pasos: ['offline pre-vinculación'], cobertura: 'scripts/e2e-apk-smoke.mjs (Modo sin conexión, context.setOffline)' },
  { id: 'A-P5', titulo: 'Escritura firmada (JWT)', pasos: ['POST con Bearer JWT'], cobertura: 'scripts/e2e-apk-smoke.mjs (checks A1)' },
  { id: 'A-B1', titulo: 'RLS negativos (T6/T7)', pasos: ['sin sesión → rechazo'], cobertura: 'scripts/e2e-apk-smoke.mjs (check A1 negativas RLS) + ejecutarNegativasRls compartido' },
  { id: 'A-B2', titulo: 'T17: sin contraseña en logs', pasos: ['auditar logs'], cobertura: 'scripts/e2e-apk-smoke.mjs (P8 antes de escribir logs) + check de cambio de contraseña/probe en dispositivo' },
  { id: 'A-OF1', titulo: 'Modo avión real → encola', pasos: ['adb airplane-mode enable', 'encuesta guardada localmente'], cobertura: 'scripts/e2e-apk-smoke.mjs (check A1/APK modo avión REAL)' },
  { id: 'A-OF2', titulo: 'Al desactivar el modo avión → sincroniza', pasos: ['adb airplane-mode disable', 'POST 201'], cobertura: 'scripts/e2e-apk-smoke.mjs (check A1/APK modo avión REAL)' },
  { id: 'A-RL1', titulo: 'RLS rechazado sin crash', pasos: ['negativas RLS', 'SELECT autenticado'], cobertura: 'scripts/e2e-apk-smoke.mjs (checks A1 RLS)' },
  { id: 'A-HY1', titulo: 'T13: sin secretos en evidencias', pasos: ['auditar'], cobertura: 'scripts/e2e-apk-smoke.mjs (check logcat sin fatales + P8)' },
  { id: 'A-T14', titulo: 'Suite A completa', pasos: ['40/40'], cobertura: 'Manual (Suite M)' }
];

/**
 * Negativas RLS obligatorias: INSERT anónimo, SELECT anónimo e INSERT con JWT
 * propio pero `user_id` ajeno. Lanza si alguna NO es rechazada (HTTP >= 400).
 */
export async function ejecutarNegativasRls({ restUrl, anonKey, accessToken, uid, email, fetchImpl = fetch }) {
  if (!uid) throw new Error('Falta uid para las negativas RLS');
  if (!accessToken) throw new Error('Falta el JWT de usuario para las negativas RLS');

  // 1) INSERT anónimo (solo clave publishable, sin JWT de usuario)
  const postAnon = await fetchImpl(`${restUrl}/surveys`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ user_email: email, respuesta1: 'si', respuesta2: 'si' })
  });
  const postAnonBody = await postAnon.text();
  if (postAnon.status < 400) {
    throw new Error(`INSERT anónimo NO fue rechazado: HTTP ${postAnon.status} ${postAnonBody.slice(0, 120)}`);
  }

  // 2) SELECT anónimo
  const getAnon = await fetchImpl(`${restUrl}/surveys?select=id&limit=1`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
  });
  await getAnon.text();
  if (getAnon.status < 400) {
    throw new Error(`SELECT anónimo NO fue rechazado: HTTP ${getAnon.status}`);
  }

  // 3) INSERT autenticado (JWT real) con un user_id que NO es el propio
  const uuidAjeno = '00000000-0000-4000-8000-000000000000';
  if (uuidAjeno === uid) throw new Error('el UUID ajeno de prueba no puede ser el propio');
  const postAjeno = await fetchImpl(`${restUrl}/surveys`, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify({ user_email: email, respuesta1: 'si', respuesta2: 'si', user_id: uuidAjeno })
  });
  const postAjenoBody = await postAjeno.text();
  if (postAjeno.status < 400) {
    throw new Error(`INSERT con user_id ajeno NO fue rechazado: HTTP ${postAjeno.status} ${postAjenoBody.slice(0, 120)}`);
  }

  return {
    insertAnon: postAnon.status,
    selectAnon: getAnon.status,
    insertAjeno: postAjeno.status,
    detalle: `INSERT anon HTTP ${postAnon.status} · SELECT anon HTTP ${getAnon.status} · INSERT user_id ajeno HTTP ${postAjeno.status} → rechazados`
  };
}

/**
 * SELECT con JWT propio (T16): debe responder 200 y devolver SOLO filas cuyo
 * `user_id` sea el `uid` autenticado (RLS de lectura por usuario).
 */
export async function ejecutarLecturaPropia({ restUrl, anonKey, accessToken, uid, fetchImpl = fetch }) {
  if (!uid) throw new Error('Falta uid para la lectura propia');
  if (!accessToken) throw new Error('Falta el JWT de usuario para la lectura propia');

  const respuesta = await fetchImpl(`${restUrl}/surveys?select=user_id,user_email&limit=1000`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` }
  });
  const texto = await respuesta.text();

  if (respuesta.status < 200 || respuesta.status >= 300) {
    throw new Error(`SELECT autenticado debería ser 200: HTTP ${respuesta.status} ${texto.slice(0, 120)}`);
  }

  let filas;
  try {
    filas = JSON.parse(texto);
  } catch {
    throw new Error('SELECT autenticado no devolvió JSON');
  }
  if (!Array.isArray(filas)) {
    throw new Error('SELECT autenticado no devolvió un array');
  }

  const ajenas = filas.filter(fila => fila && fila.user_id !== uid);
  if (ajenas.length > 0) {
    throw new Error(`SELECT autenticado devolvió filas de otro usuario: ${JSON.stringify(ajenas.slice(0, 3))}`);
  }

  return {
    status: respuesta.status,
    filas: filas.length,
    detalle: `SELECT autenticado HTTP ${respuesta.status}: ${filas.length} fila(s), todas de ${uid}`
  };
}

/** Evalúa la firma de todas las escrituras capturadas (JWT propio, sin anon, user_id = sub). */
export function resumirEscriturasA1(apiRequests = []) {
  const malFirmadas = apiRequests.filter(item =>
    !item.bearer || !item.esJwt || item.esClaveAnon || !item.coincideSubUserId
  );
  const uids = [...new Set(apiRequests.map(item => item.jwtSub))];
  return { malFirmadas, uids };
}
