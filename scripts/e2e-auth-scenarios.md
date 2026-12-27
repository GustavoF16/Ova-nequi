# Escenarios de autenticación remota (A1) — W/A

Catálogo de escenarios que las suites E2E (web `e2e-web-smoke.mjs` y APK
`e2e-apk-smoke.mjs`) deben cubrir cuando la app desplegada incluye A1
(Integration 8082). Contra main (8080, sin A1) los pasos que dependen de A1
se omiten con aviso y no fallan la suite base.

## Web (W0–W20)

| ID | Escenario | Pasos clave |
|---|---|---|
| W0 | Paso 0 disponible | `e2e-check-projects.mjs` OK para Integration |
| W1 | Registro sin red → cola con dueño original | offline, registrar, cola 1 con userEmail |
| W2 | Login offline → sesión local, sin vínculo | offline, login, sin VINCULADA |
| W3 | Login con red → VINCULADA y flush (R2) | online, login, flush |
| W4 | Cola con identidad por elemento (R4) | offline pre-vinculación, vincular, asociación al UUID |
| W5 | JWT en escrituras (no anon) + user_id | POST con Bearer JWT, payload user_id |
| W6 | Cambio de usuario: signOut anterior (5.2) | login A, login B, signOut previo |
| W7 | Cambio de contraseña normal (remoto primero) | changePassword ok, hash local actualizado |
| W8 | Cambio de contraseña con timeout → DESCONOCIDO | simular timeout, estado DESCONOCIDO, hash intacto |
| W9 | Cambio de contraseña: recarga y reintento (PERSISTIDO) | LOCAL_PENDIENTE + PERSISTIDO, reiniciar app, IDLE |
| W10 | Cambio de contraseña: probe() reconciliación | DESCONOCIDO, probe, tabla 5.5.3 |
| W11 | RESTRINGIDO sin sobrescribir (5.1-B) | perfil previo, aviso no bloqueante |
| W12 | Perfil previo (sin cuenta remota) | RESTRINGIDO, datos locales intactos |
| W13 | Logout sin red (5.2) | offline, logout, sesión local borrada, signOut best-effort |
| W14 | Expiración de sesión 24 h (local) | sesión vencida, toast + /login |
| W15 | Idempotencia de sincronización | reenvío omitido, contenido idéntico no duplica |
| W16 | Asociación T16 (user_id en filas) | SELECT por user_id |
| W17 | C1: captura sanitizada + comportamiento real de endpoints | auth-probe-capture.mjs, P8 sin secretos |
| W18 | C2: F5 tras cada estado decisorio | reiniciar app, estados presentes |
| W19 | T13: sin Bearer eyJ/tokens/passwords/anon key en evidencias | auditar resumen.json, 0 apariciones |
| W20 | 40 pasos originales | 40/40 |

## APK (A0, A-P1..P5, A-B1, A-B2, A-HY1, A-T14)

| ID | Escenario | Pasos clave |
|---|---|---|
| A0 | Paso 0 disponible | e2e-check-projects OK |
| A-P1 | Vinculación en APK (storage seguro) | login, UUID en perfil |
| A-P2 | Sesión remota en storage adapter | persistencia |
| A-P3 | Reconciliación tras reinicio (C2) | EN_MEMORIA→PERDIDO, PERSISTIDO reintento |
| A-P4 | Cola con identidad por elemento | offline pre-vinculación |
| A-P5 | Escritura firmada (JWT) | POST con Bearer JWT |
| A-B1 | RLS negativos (T6/T7) | sin sesión → rechazo |
| A-B2 | T17: sin contraseña en logs | auditar logs |
| A-HY1 | T13: sin secretos en evidencias | auditar |
| A-T14 | Suite A completa | 40/40 |

## Scripts

- `scripts/e2e-check-projects.mjs` — paso 0 (K1–K5, K2 en 5 pasos + evidencia combinada P2, contraste P1). Solo GET con apikey. Sin datos.
- `scripts/auth-probe-capture.mjs` — C1: casos controlados contra Integration. Crea usuarios `e2e.*@example.com` (limpieza manual = hallazgo F). Requiere `--run`.
- `scripts/e2e-auth-steps.mjs` — catálogo de escenarios (este documento en código).
- `scripts/lib/auth-sanitize.mjs` — sanitizador P1–P8 (U21).
- `scripts/lib/k-checks.mjs` — K2 (U23) y K5 (U22).

## Validación (fase 1.6)

- `npm test` → U1–U23 (scripts tests vía `vitest.scripts.config.mts` + suite Angular).
- `npx ng lint` → limpio.
- `node scripts/e2e-check-projects.mjs` → lectura, sin modificar nada.
- Suites web/APK completas se corren en 1.12–1.14 (tras despliegue en Integration).
