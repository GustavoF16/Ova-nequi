// Catálogo de escenarios de autenticación remota (A1) para las suites E2E
// (W/A). Es un módulo de datos con la cobertura automatizada actual.
//
// Uso:
//   import { ESCENARIOS_WEB, ESCENARIOS_APK } from './e2e-auth-steps.mjs';
export const ESCENARIOS_WEB = [
  { id: 'W0', titulo: 'Paso 0 (K1–K5) disponible antes de probar', pasos: ['e2e-check-projects.mjs OK para Integration'], cobertura: 'scripts/e2e-check-projects.mjs (ejecutado en Integration)' },
  { id: 'W1', titulo: 'Registro sin red → cola con dueño original', pasos: ['offline', 'registrar', 'ver cola 1 con userEmail'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W2', titulo: 'Login offline → sesión local, sin vínculo', pasos: ['offline', 'login', 'sin VINCULADA'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W3', titulo: 'Login con red → VINCULADA y flush de cola pendiente (R2)', pasos: ['online', 'login', 'flush'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W4', titulo: 'Cola con identidad por elemento (R4)', pasos: ['offline pre-vinculación', 'vincular', 'asociación al UUID'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W5', titulo: 'JWT en escrituras (no anon) + user_id', pasos: ['POST con Bearer JWT', 'payload user_id'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (check A1)' },
  { id: 'W6', titulo: 'Cambio de usuario: signOut anterior (5.2)', pasos: ['login A', 'login B', 'signOut previo'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (check A1/W6)' },
  { id: 'W7', titulo: 'Cambio de contraseña normal (remoto primero)', pasos: ['changePassword ok', 'hash local actualizado'], cobertura: 'Unitarias storage.service.spec.ts + C1 Etapa B updateUser-con-sesion' },
  { id: 'W8', titulo: 'Cambio de contraseña con timeout → DESCONOCIDO', pasos: ['simular timeout', 'estado DESCONOCIDO', 'hash intacto'], cobertura: 'Unitarias storage.service.spec.ts (5.5.2)' },
  { id: 'W9', titulo: 'Cambio de contraseña: recarga y reintento (PERSISTIDO)', pasos: ['LOCAL_PENDIENTE + PERSISTIDO', 'reiniciar app', 'IDLE'], cobertura: 'Unitarias storage.service.spec.ts (5.5.2/C2)' },
  { id: 'W10', titulo: 'Cambio de contraseña: probe() reconciliación', pasos: ['DESCONOCIDO', 'probe', 'tabla 5.5.3'], cobertura: 'Unitarias storage.service.spec.ts (5.5.3)' },
  { id: 'W11', titulo: 'RESTRINGIDO sin sobrescribir (5.1-B)', pasos: ['perfil previo', 'aviso no bloqueante'], cobertura: 'Unitarias auth-remote.service.spec.ts (U2) + supabase-auth.gateway.spec.ts' },
  { id: 'W12', titulo: 'Perfil previo (sin cuenta remota)', pasos: ['RESTRINGIDO', 'datos locales intactos'], cobertura: 'Unitarias auth-remote.service.spec.ts / storage.service.spec.ts' },
  { id: 'W13', titulo: 'Logout sin red (5.2)', pasos: ['offline', 'logout', 'sesión local borrada', 'signOut best-effort'], cobertura: 'scripts/e2e-auth-offline.mjs' },
  { id: 'W14', titulo: 'Expiración de sesión 24 h (local)', pasos: ['sesión vencida', 'toast + /login'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs' },
  { id: 'W15', titulo: 'Idempotencia de sincronización', pasos: ['reenvío omitido', 'contenido idéntico no duplica'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs' },
  { id: 'W16', titulo: 'Asociación T16 (user_id en filas)', pasos: ['SELECT por user_id'], cobertura: 'Parcial: user_id en cada POST verificado (checks A1); SELECT por usuario = Fase 2 (negativa verificada)' },
  { id: 'W17', titulo: 'C1: captura sanitizada + comportamiento real de endpoints', pasos: ['auth-probe-capture.mjs', 'P8 sin secretos'], cobertura: 'scripts/auth-probe-capture.mjs --etapa A/B (ejecutado en Integration) + scripts/simulate-auth-probe.mjs' },
  { id: 'W18', titulo: 'C2: F5 tras cada estado decisorio', pasos: ['reiniciar app', 'estados presentes'], cobertura: 'Parcial: scripts/e2e-auth-offline.mjs (F5) + unitarias storage.service.spec.ts (C2)' },
  { id: 'W19', titulo: 'T13: sin Bearer eyJ/tokens/passwords/anon key en evidencias', pasos: ['auditar resumen.json', '0 apariciones'], cobertura: 'Auditoría P8 antes de escribir evidencias en e2e-web-smoke.mjs, e2e-apk-smoke.mjs y e2e-auth-offline.mjs' },
  { id: 'W20', titulo: '40 pasos originales', pasos: ['40/40'], cobertura: 'scripts/e2e-web-smoke.mjs + scripts/e2e-apk-smoke.mjs (40 pasos originales + checks A1)' }
];

export const ESCENARIOS_APK = [
  { id: 'A0', titulo: 'Paso 0 disponible (K1–K5)', pasos: ['e2e-check-projects OK'], cobertura: 'scripts/e2e-check-projects.mjs' },
  { id: 'A-P1', titulo: 'Vinculación en APK (storage seguro)', pasos: ['login', 'UUID en perfil'], cobertura: 'scripts/e2e-apk-smoke.mjs (login + perfil VINCULADA)' },
  { id: 'A-P2', titulo: 'Sesión remota en storage adapter', pasos: ['persistencia'], cobertura: 'scripts/e2e-apk-smoke.mjs (check force-stop y relanzamiento)' },
  { id: 'A-P3', titulo: 'Reconciliación tras reinicio (C2)', pasos: ['EN_MEMORIA→PERDIDO', 'PERSISTIDO reintento'], cobertura: 'scripts/e2e-apk-smoke.mjs (force-stop/relanzamiento) + unitarias C2' },
  { id: 'A-P4', titulo: 'Cola con identidad por elemento', pasos: ['offline pre-vinculación'], cobertura: 'scripts/e2e-apk-smoke.mjs (Modo sin conexión, context.setOffline)' },
  { id: 'A-P5', titulo: 'Escritura firmada (JWT)', pasos: ['POST con Bearer JWT'], cobertura: 'scripts/e2e-apk-smoke.mjs (check A1 firmas)' },
  { id: 'A-B1', titulo: 'RLS negativos (T6/T7)', pasos: ['sin sesión → rechazo'], cobertura: 'scripts/e2e-apk-smoke.mjs (check A1 negativas RLS)' },
  { id: 'A-B2', titulo: 'T17: sin contraseña en logs', pasos: ['auditar logs'], cobertura: 'scripts/e2e-apk-smoke.mjs (P8 antes de escribir logs)' },
  { id: 'A-HY1', titulo: 'T13: sin secretos en evidencias', pasos: ['auditar'], cobertura: 'scripts/e2e-apk-smoke.mjs (check logcat sin fatales + P8)' },
  { id: 'A-T14', titulo: 'Suite A completa', pasos: ['40/40'], cobertura: 'Manual (Suite M)' }
];
