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
- `scripts/auth-probe-capture.mjs` — C1 en **DOS ETAPAS INDEPENDIENTES**. Uso:
  - `node scripts/auth-probe-capture.mjs --project Integration --etapa A --run` → **Etapa A (registro)**: registra la identidad en `evidencias/e2e-auth-users-pending-cleanup.json` ANTES del signUp, ejecuta solo el signUp inicial (y `signup-existente`/`idempotencia-signup` solo si la cuenta nueva quedó utilizable, p. ej. con Confirm email OFF), guarda la evidencia y se detiene para confirmar el correo desde Gmail.
  - `node scripts/auth-probe-capture.mjs --project Integration --etapa B --run` → **Etapa B (autenticación)**: NO repite el signUp; `signin-correcto` verifica la precondición (correo confirmado + contraseña válida = sesión disponible) y, si no hay sesión, se detiene sin más peticiones. Si la cuenta quedó en la contraseña temporal de una corrida interrumpida, la restaura antes de medir (auto-recuperación) y sigue. Si hay sesión ejecuta `signin-incorrecto`, `signin-inexistente`, `updateUser-con-sesion` (y RESTAURA la contraseña vigente al instante: una corrida jamás deja la cuenta desviada), `updateUser-sin-sesion` y `rate-limit-1`/`rate-limit-2` (2.º solo si el 1.º no devolvió 429/`*_rate_limit`).
  - `--project Integration` y `--etapa A|B` son **obligatorios**; **ejecución restringida exclusivamente a Integration (`veuiarvqulhtufdedbay`)**: la URL del proyecto se valida contra el identificador exacto; Laboratory y main se rechazan. Usa la cuenta Gmail E2E propia del ambiente definida en `CUENTAS_E2E`:
    - Integration → `ovanequi.integration.e2e@gmail.com` (autorizada)
    - Laboratory → `ovanequi.laboratory.e2e@gmail.com` (reservada, no autorizada aún)
    - main → `ovanequi.main.production.e2e@gmail.com` (reservada, no autorizada aún)
  - Requiere `--run`. `--email` solo se acepta si coincide exactamente con la cuenta del proyecto.
  - El signUp inicial se clasifica en `aceptada`, `cuentaExistente`, `usuarioCreado`, `correoConfirmado`, `sesionDisponible` y `utilizable` (`evaluarRegistroAuth`): HTTP 200 no basta si falta confirmar el correo. La clasificación se guarda como `registroInicial` en el JSON y en el Markdown (solo Etapa A).
  - Salida (por etapa): `evidencias/auth-responses-integration-etapa-a.json` / `-etapa-b.json`, `evidencias/auth-error-codes-etapa-a.md` / `-etapa-b.md` y `evidencias/e2e-auth-users-pending-cleanup.json` (registro de cuentas Auth pendientes de limpieza: se da de alta `verificacion-pendiente` ANTES del signUp y se actualiza a `pendiente-limpieza` (200) o `revisar-manualmente` (fallo); nunca se borra el registro. La captura no escribe filas en las tablas).
  - P8 verifica TODOS los secretos del caso, tipados explícitamente como contraseña o clave Supabase (ambas contraseñas erróneas, la nueva y la clave anon, sea publishable o JWT heredada), sobre el JSON y el Markdown antes de escribir.
  - Estructura JSON: `casos[].observado` es plano (`{ status, error_code, message, category }`, P2), sin `observado.observado`; el Markdown se genera desde la misma estructura.
  - El catálogo conserva los **10 escenarios originales** del diseño v10 en `CASOS_C1`; cada evidencia incluye los 10 (los no ejecutados en la etapa en curso quedan como `error_code: 'omitido'`, `category: 'precondicion'`).
- `scripts/lib/auth-probe-flow.mjs` — flujo de las dos etapas (`ejecutarCapturaC1({ etapa, auth, contrasenas, ... })`; `contrasenas = { actual, incorrecta, nueva }` es obligatorio y lo resuelve el caller desde el entorno — `OVA_E2E_PASSWORD_<AMBIENTE>` + PBKDF2 —, nunca de constantes del repo), `CASOS_C1`, `ETAPAS_C1`, `CONTRASENAS_SINTETICAS` (solo fixtures sintéticos de fakes/spec/simulación); separado de la ejecución remota (recibe `auth` real o sintético, guardador del registro de limpieza, secretos y log). Lo usan el script real, la simulación y las pruebas.
- `scripts/lib/auth-probe-fakes.mjs` — doble sintético de Supabase Auth (sin red) con los estados: nueva con sesión, nueva pendiente de confirmación, existente confirmada, existente pendiente, existente con contraseña cambiada, existente pendiente con HTTP 429 y existente confirmada con HTTP 429.
- `scripts/simulate-auth-probe.mjs` — simulación local integral en dos etapas: 7 escenarios × 10 casos (EA1–EA3, EB1–EB4), directorio temporal, bloqueo de `fetch`, verifica P1–P8, estructura JSON, Markdown, limpieza, omisiones y 400/422/429.
- `scripts/e2e-auth-steps.mjs` — catálogo de escenarios (este documento en código).
- `scripts/lib/auth-sanitize.mjs` — sanitizador P1–P8 (U21) + `verificarEvidencias` (P8 sobre JSON y Markdown).
- `scripts/lib/auth-probe-guards.mjs` — cuentas Gmail E2E por ambiente (`CUENTAS_E2E`), `--project Integration` obligatorio, restricción de ejecución a `veuiarvqulhtufdedbay` (`validarProyectoRef`), email esperado por proyecto, clasificación del signUp (`evaluarRegistroAuth`) y registro de limpieza.
- `scripts/lib/k-checks.mjs` — K2 (U23) y K5 (U22).

## Validación (fase 1.6)

### Pruebas E2E web con A1 (`scripts/e2e-web-smoke.mjs`)

- **Identidad**: `testEmail = CUENTAS_E2E[ambiente]` (`ovanequi.integration.e2e@gmail.com` en Integration; Laboratory/main reservadas). Segundo usuario: `aliasSegundoUsuario(testEmail)` (`+usuario2@gmail.com`; requiere confirmar su correo una vez).
- **Contraseña**: variable de entorno OBLIGATORIA `OVA_E2E_PASSWORD_<AMBIENTE>` (p. ej. `OVA_E2E_PASSWORD_INTEGRATION`) con la contraseña vigente en Supabase Auth. Nunca se guarda en el repo, ni se imprime, ni se escribe en evidencias. Sin variable, el script aborta antes de abrir el navegador.
- **Verificación A1 añadida** (sin quitar los 40 checks originales):
  - Cada `POST /rest/v1/...` debe llevar `Authorization: Bearer <JWT>` (no la clave publishable), `user_id` del body = `sub` del JWT = `remoteUserId` del perfil.
  - Negativas RLS: INSERT anónimo, SELECT anónimo, SELECT autenticado e INSERT autenticado con `user_id` ajeno son rechazados.
  - Cambio de usuario (W6): el log contiene `auth: sesion-anterior-cerrada` (`motivo: cambio-de-cuenta`) y la sesión remota activa es la del nuevo usuario.
  - Tras el logout no queda `sb-*-auth-token` en `localStorage`.
  - Antes de escribir `resumen.json` y `logs-aplicacion.json`, P8 verifica que no contienen la contraseña, la clave publishable, JWT ni tokens.
- **Espera de vinculación remota**: como el login no espera a Supabase (D6), tras navegar a `/home` el script espera (`esperarVinculacionRemota`, `vinculacionCompletaEnPerfil`) a que el perfil local quede `VINCULADA` con `remoteUserId` = uid de la sesión de supabase-js antes de abrir la siguiente página. Sin esto, navegar demasiado pronto interrumpía `vincular()` y disparaba la anomalía R3 (UUID falso/ofuscado del registro previo).
- **Preparar el segundo usuario (una vez)**: `E2E_ENVIRONMENT=Integration` + `OVA_E2E_PASSWORD_INTEGRATION` + `node scripts/e2e-web-smoke.mjs --preparar-segundo-usuario` → ejecuta SOLO el signUp del alias `+usuario2`, imprime la clasificación (`listoParaE2E`, `siguientePaso`) y termina sin abrir el navegador. Después hay que confirmar el correo del alias desde el buzón.
- **Escenarios offline/pre-vinculación (`scripts/e2e-auth-offline.mjs`)**: W1 (registro sin red → cola con dueño original), W2 (login offline sin vínculo remoto `PENDIENTE`), W13 (logout sin red), W3 (login con red → `VINCULADA` y vaciado de cola R2), W4 (el elemento pre-vinculación se asocia al UUID real: POST con JWT propio, `user_id = sub`), W18 parcial (F5 conserva la vinculación) y W13b (logout con red sin `sb-*-auth-token`). Evidencias en `%TEMP%\ova-nequi-e2e-offline-*` con auditoría P8. Ejecutado OK (5/5) en Integration el 29/12.
- **Escenarios de contraseña (`scripts/e2e-auth-password.mjs`)**: W8 (timeout en `updateUser` → `DESCONOCIDO`, contexto con `serviceWorkers: 'block'` para interceptar con `page.route`), W10 (`probe()` → reconciliación verificada → `IDLE`), W7 (P→P2 remoto primero + hash local y login con P2), W7b (restauración P2→P), W9/W18 (estados C2 tras F5: `EN_MEMORIA→PERDIDO`, `PERDIDO` persiste, `PERSISTIDO→IDLE` con hash aplicado, `REQUIERE_PROMPT` y `DESCONOCIDO` persisten) y W11 (`RESTRINGIDO` sin sesión remota con contraseña local errónea). Ejecutado OK (7/7) en Integration el 29/12.
- **Escrituras esperadas por corrida limpia**: surveys 3 · simulations 4 · certificates 2 (9 filas en Integration; limpieza manual posterior).
- **`scripts/e2e-apk-smoke.mjs`**: adaptado igual que el web (cuenta E2E, alias `+usuario2`, contraseña por `OVA_E2E_PASSWORD_<AMBIENTE>`, espera de vinculación, checks A1, P8 antes de escribir logs/resumen/logcat) y ampliado con: SELECT autenticado rechazado, check W6, persistencia de sesión tras `force-stop`/relanzamiento, estados C2 en dispositivo, cambio de contraseña/probe en dispositivo con restauración, reboot completo opcional (`E2E_APK_REBOOT=1`), modo avión real (`adb cmd connectivity airplane-mode`) y logcat sin `FATAL EXCEPTION` de la APK (52 checks; 51 sin reboot opcional).
- **Cobertura por escenario**: ver `scripts/e2e-auth-steps.mjs` (campos `cobertura` de W0–W20 y A0–A-T14) y `docs/36-pendientes-a1.md`.

- `npm test` → U1–U23 (scripts tests vía `vitest.scripts.config.mts` + suite Angular).
- `npx ng lint` → limpio.
- `node scripts/e2e-check-projects.mjs` → lectura, sin modificar nada.
- Suites web/APK completas se corren en 1.12–1.14 (tras despliegue en Integration).
