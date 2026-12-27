// Catálogo de escenarios de autenticación remota (A1) para las suites E2E
// (W/A). Es un módulo de datos: e2e-web-smoke.mjs y e2e-apk-smoke.mjs pueden
// importarlo para ejecutar los pasos. Los escenarios se ejecutan cuando la app
// desplegada incluye A1 (Integration 8082); contra main (8080) los pasos que
// dependen de A1 se omiten con un aviso (no fallan la suite base).
//
// Uso:
//   import { ESCENARIOS_WEB, ESCENARIOS_APK } from './e2e-auth-steps.mjs';
export const ESCENARIOS_WEB = [
  { id: 'W0', titulo: 'Paso 0 (K1–K5) disponible antes de probar', pasos: ['e2e-check-projects.mjs OK para Integration'] },
  { id: 'W1', titulo: 'Registro sin red → cola con dueño original', pasos: ['offline', 'registrar', 'ver cola 1 con userEmail'] },
  { id: 'W2', titulo: 'Login offline → sesión local, sin vínculo', pasos: ['offline', 'login', 'sin VINCULADA'] },
  { id: 'W3', titulo: 'Login con red → VINCULADA y flush de cola pendiente (R2)', pasos: ['online', 'login', 'flush'] },
  { id: 'W4', titulo: 'Cola con identidad por elemento (R4)', pasos: ['offline pre-vinculación', 'vincular', 'asociación al UUID'] },
  { id: 'W5', titulo: 'JWT en escrituras (no anon) + user_id', pasos: ['POST con Bearer JWT', 'payload user_id'] },
  { id: 'W6', titulo: 'Cambio de usuario: signOut anterior (5.2)', pasos: ['login A', 'login B', 'signOut previo'] },
  { id: 'W7', titulo: 'Cambio de contraseña normal (remoto primero)', pasos: ['changePassword ok', 'hash local actualizado'] },
  { id: 'W8', titulo: 'Cambio de contraseña con timeout → DESCONOCIDO', pasos: ['simular timeout', 'estado DESCONOCIDO', 'hash intacto'] },
  { id: 'W9', titulo: 'Cambio de contraseña: recarga y reintento (PERSISTIDO)', pasos: ['LOCAL_PENDIENTE + PERSISTIDO', 'reiniciar app', 'IDLE'] },
  { id: 'W10', titulo: 'Cambio de contraseña: probe() reconciliación', pasos: ['DESCONOCIDO', 'probe', 'tabla 5.5.3'] },
  { id: 'W11', titulo: 'RESTRINGIDO sin sobrescribir (5.1-B)', pasos: ['perfil previo', 'aviso no bloqueante'] },
  { id: 'W12', titulo: 'Perfil previo (sin cuenta remota)', pasos: ['RESTRINGIDO', 'datos locales intactos'] },
  { id: 'W13', titulo: 'Logout sin red (5.2)', pasos: ['offline', 'logout', 'sesión local borrada', 'signOut best-effort'] },
  { id: 'W14', titulo: 'Expiración de sesión 24 h (local)', pasos: ['sesión vencida', 'toast + /login'] },
  { id: 'W15', titulo: 'Idempotencia de sincronización', pasos: ['reenvío omitido', 'contenido idéntico no duplica'] },
  { id: 'W16', titulo: 'Asociación T16 (user_id en filas)', pasos: ['SELECT por user_id'] },
  { id: 'W17', titulo: 'C1: captura sanitizada + comportamiento real de endpoints', pasos: ['auth-probe-capture.mjs', 'P8 sin secretos'] },
  { id: 'W18', titulo: 'C2: F5 tras cada estado decisorio', pasos: ['reiniciar app', 'estados presentes'] },
  { id: 'W19', titulo: 'T13: sin Bearer eyJ/tokens/passwords/anon key en evidencias', pasos: ['auditar resumen.json', '0 apariciones'] },
  { id: 'W20', titulo: '40 pasos originales', pasos: ['40/40'] }
];

export const ESCENARIOS_APK = [
  { id: 'A0', titulo: 'Paso 0 disponible (K1–K5)', pasos: ['e2e-check-projects OK'] },
  { id: 'A-P1', titulo: 'Vinculación en APK (storage seguro)', pasos: ['login', 'UUID en perfil'] },
  { id: 'A-P2', titulo: 'Sesión remota en storage adapter', pasos: ['persistencia'] },
  { id: 'A-P3', titulo: 'Reconciliación tras reinicio (C2)', pasos: ['EN_MEMORIA→PERDIDO', 'PERSISTIDO reintento'] },
  { id: 'A-P4', titulo: 'Cola con identidad por elemento', pasos: ['offline pre-vinculación'] },
  { id: 'A-P5', titulo: 'Escritura firmada (JWT)', pasos: ['POST con Bearer JWT'] },
  { id: 'A-B1', titulo: 'RLS negativos (T6/T7)', pasos: ['sin sesión → rechazo'] },
  { id: 'A-B2', titulo: 'T17: sin contraseña en logs', pasos: ['auditar logs'] },
  { id: 'A-HY1', titulo: 'T13: sin secretos en evidencias', pasos: ['auditar'] },
  { id: 'A-T14', titulo: 'Suite A completa', pasos: ['40/40'] }
];
