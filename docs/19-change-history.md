# 19 - Change History



# Historial de Cambios

## Actualización 29 de diciembre de 2026 (21) — A1 Fase 2: recuperación de contraseña, SELECT propio, CAPTCHA y E2E ampliados

Rama local `feat/a1-fase2` creada desde `origin/Integration` (`5c1fbce`, merge del PR #119) y sin publicar todavía. Incluye el commit de mejora `7781075` (cherry-pick de `1e9cc14`: robustez del E2E offline/APK y resultados de la validación post-despliegue).

Commits de la rama:
- `7781075` test(e2e): robustez del E2E offline y APK (SW, toast) y documenta validación post-despliegue (cherry-pick de `1e9cc14`)
- `303a0d3` test(e2e): módulo compartido `e2e-auth-steps` para negativas RLS y resumen de escrituras (web y APK lo importan; `e2e-auth-steps.spec.mjs` con 12 pruebas)
- `184c493` feat(auth): SELECT de filas propias con RLS (T16) y verificación E2E (`Users select own surveys|simulations|certificates` con `using (auth.uid() = user_id)`, `grant select` a `authenticated`; check `A1/T16` en web y APK con JWT propio)
- `f3d0a49` feat(auth): recuperación de contraseña por email (A4): `AuthGateway.resetPasswordForEmail` / `SupabaseAuthGateway.resetPasswordForEmail` (`redirectTo <origin>/recuperar`), `AuthRemoteService.solicitarRecuperacionPassword/sesionRemota/cerrarSesionRemota`, página `/recuperar` (`RecuperarPage`), enlace «¿Olvidaste tu contraseña?» en el login y `StorageService.actualizarPasswordLocalTrasRecuperacion` (alinea el hash local si existe). 20+ pruebas nuevas (gateway, auth-remote, login, recuperar, storage)
- `5da9ef7` feat(auth): soporte opcional de token CAPTCHA en signUp/signIn/reset (item 7): `src/app/utils/captcha.ts` lee `window.__OVA_CAPTCHA_TOKEN__`; el gateway lo envía en `options.captchaToken` si existe (hCaptcha/Turnstile en Supabase Attack Protection). Sin token, comportamiento idéntico
- `7a47672` test(e2e): `scripts/e2e-auth-password.mjs` — W7–W12 y W18 (C2 tras F5) en web: registro local de la cuenta existente → RESTRINGIDO; login → VINCULADA; W8 timeout en `updateUser` (contexto sin SW para interceptar) → DESCONOCIDO; W10 `probe()` → reconciliación verificada → IDLE; W7 cambio P→P2 y login; W7b restauración P2→P; W9/W18 estados C2 tras F5 (EN_MEMORIA→PERDIDO, PERDIDO persiste, PERSISTIDO→IDLE, REQUIERE_PROMPT y DESCONOCIDO persisten); W11 RESTRINGIDO sin sesión remota
- `f5bcbec` test(e2e): suite APK ampliada: estados C2 en dispositivo (SecureStorage), cambio de contraseña/probe en dispositivo con restauración, reboot completo opcional (`E2E_APK_REBOOT=1`), modo avión real (`adb cmd connectivity airplane-mode`), catálogo `e2e-auth-steps` actualizado con A-OF1/A-OF2/A-RL1

Validación:
- `npm test`: **131 pruebas de scripts + 375 de Angular = 506**, exit 0.
- `npx ng lint`: limpio.
- `scripts/e2e-auth-password.mjs` ejecutado contra Integration: **7/7 checks OK, `RESULTADO: OK`** (evidencias `%TEMP%\ova-nequi-e2e-password-2026-12-29T11-53-59-076Z`), contraseña E2E restaurada y login verificado.
- Pendiente de ejecución: `e2e-web-smoke.mjs` (46 checks, añade T16), `e2e-auth-offline.mjs` (5), `e2e-apk-smoke.mjs` (52 checks incl. reboot opcional) — requieren aplicar antes la migración SELECT en Integration y reinstalar/actualizar la APK del commit desplegado.
- HTTP 429 real: no se provoca a propósito (solo documentado; `over_email_send_rate_limit` observado en la 1.ª corrida de C1 y la lógica cubierta por unitarias/simulación).

## Actualización 28 de diciembre de 2026 (20) — A1: G2 aplicado en Integration, C1 real y E2E web/APK con JWT

Rama `feat/supabase-auth` (local, sin commit todavía; HEAD `bf7ba87`). Continúa la
entrada (19).

### Base de datos (Integration `veuiarvqulhtufdedbay`)
- **Pre-check C3** (`evidencias/rls-precheck-integration-2026-12-27.md`): 3 políticas anónimas, `anon`/`authenticated` con `INSERT, REFERENCES, TRIGGER, TRUNCATE`, RLS activa, sin `user_id`. Hallazgo de grants extra → se amplió el SQL.
- **G2 aplicado** (28/12/2026, aprobación del usuario): SQL 6.1 ampliado en transacción → `Success. No rows returned`.
- **Post-check verificado** (`evidencias/rls-postcheck-integration-2026-12-28.md`): 3 políticas `Users insert own surveys|simulations|certificates` con `(auth.uid() = user_id)`, 0 anónimas, `anon` sin privilegios, `authenticated` solo `INSERT`, RLS `true`, `user_id uuid` en las 3 tablas, conteo 0/0/0.
- **`supabase/schema.sql`** alineado con la migración SQL 6.1 ampliada realmente aplicada (`begin; … commit;`, idempotente, con los revokes extra de anon y de `references, trigger, truncate` de authenticated).
- `has_schema_privilege('authenticated','public','USAGE') = true` verificado antes de G2.

### Captura C1 (Supabase Auth real)
- 1.ª corrida: `example.com` rechazado (`email_address_invalid`); `invalid_credentials` ambiguo confirmado; `updateUser` sin sesión → «Auth session missing!»; `over_email_send_rate_limit` observado.
- **Confirm email ON** en Integration (el diseño v10 D4 asumía OFF) → C1 se adaptó a **dos etapas independientes**: `--etapa A` (solo registro; alta en el registro de limpieza antes del signUp; evidencia; detenerse) y `--etapa B` (autenticación sin repetir signUp; `signin-correcto` verifica sesión/correo confirmado y si no hay sesión se detiene).
- Nuevo mecanismo de cuentas E2E por ambiente (`scripts/lib/e2e-accounts.mjs`): Integration → `ovanequi.integration.e2e@gmail.com`; alias `+usuario2` para el segundo usuario.
- **Etapa A** (28/12 13:51 UTC): `signup-nuevo` HTTP 200; clasificación `aceptada=true, cuentaExistente=false, usuarioCreado=true, correoConfirmado=false, sesionDisponible=false, utilizable=false`; 9 casos omitidos.
- Confirmación manual del correo en Gmail: `email_confirmed_at = 2026-12-28 13:55:32.456508+00`.
- **Etapa B** (28/12 14:05 UTC): `signin-correcto` 200 (sesión); `signin-incorrecto` 400 `invalid_credentials`; `signin-inexistente` 400 `invalid_credentials`; `updateUser-con-sesion` 200; `updateUser-sin-sesion` 400 «Auth session missing!»; `rate-limit-1`/`rate-limit-2` 400 `invalid_credentials` (sin 429).
- Evidencias: `evidencias/auth-responses-integration-etapa-{a,b}.json`, `evidencias/auth-error-codes-etapa-{a,b}.md`, `evidencias/e2e-auth-users-pending-cleanup.json`.

### Corrección en la app
- `SupabaseAuthGateway.signUp`: si Supabase devuelve el usuario ofuscado (`identities: []`, Confirm email ON + email existente), devuelve `user_already_exists` para que `altaCuenta()` marque `RESTRINGIDO` en lugar de `VINCULADA` con un UUID falso.
- Spec nueva `src/app/services/supabase-auth.gateway.spec.ts` (5 pruebas).

### Pruebas E2E web y Android con A1
- `scripts/lib/e2e-accounts.mjs` (cuentas por ambiente + contraseña por `OVA_E2E_PASSWORD_<AMBIENTE>`), `scripts/lib/e2e-auth-request.mjs` (clasificación del Authorization sin guardar el token), `scripts/lib/e2e-prepare.mjs` (modo `--preparar-segundo-usuario`).
- `scripts/e2e-web-smoke.mjs`: usa la cuenta confirmada del ambiente, alias `+usuario2`, contraseña por variable de entorno; espera la vinculación remota tras el login (`esperarVinculacionRemota`); añade 4 checks A1 (JWT propio con `user_id = sub = remoteUserId`, negativas RLS anon/`user_id` ajeno, todas las escrituras con JWT propio y 2 identidades, logout sin `sb-*-auth-token`) y auditoría P8 antes de escribir el resumen.
- `scripts/e2e-apk-smoke.mjs`: mismas adaptaciones (cuenta E2E, alias, contraseña por entorno, espera de vinculación, 4 checks A1, P8 de resumen/logs/logcat). Ampliado después con SELECT autenticado rechazado, check W6, persistencia tras force-stop/relanzamiento y logcat sin fatales (47 checks).
- `scripts/e2e-auth-offline.mjs` (nuevo): W1–W4, W13 y W18 parcial en web con contexto limpio (registro/login offline, cola con dueño original, logout offline, login online → VINCULADA + flush con JWT propio, F5, logout online) y auditoría P8. Catálogo de cobertura actualizado en `scripts/e2e-auth-steps.mjs` (`cobertura` de W0–W20 y A0–A-T14).
  - Nueva corrida del E2E web anterior tras añadir W6: **45/45**; APK: **47/47** (pendientes de ejecutar).
- **E2E web** (28/12 17:46–17:49 UTC): **44/44 checks OK, `RESULTADO: OK`**; 9 POST 201 (surveys 3, simulations 4, certificates 2); 2 identidades; evidencias en `%TEMP%\ova-nequi-e2e-2026-12-28T17-46-13-266Z`.
  - Una corrida previa falló (7 fallos) por una carrera: `loginFromUi` navegaba antes de que `vincular()` persistiera el `remoteUserId`; se corrigió con `esperarVinculacionRemota` y se re-ejecutó con éxito.
- **E2E APK en teléfono TECNO KN8** (Android 16): **44/44 checks OK, `RESULTADO: OK`** (237 s); 9 POST 201; evidencias en `%TEMP%\ova-nequi-e2e-2026-12-28T18-07-08-177Z`.
- **E2E APK en emulador Pixel_6** (Android 17): **44/44 checks OK, `RESULTADO: OK`** (531 s); 9 POST 201; evidencias en `%TEMP%\ova-nequi-e2e-2026-12-28T18-25-26-210Z`.
- Docs `docs/33-e2e-web-smoke.md` y `docs/35-e2e-apk-smoke.md` actualizados.
- **Decisión del usuario (28/12/2026)**: la contraseña E2E de Supabase Auth **no se cambia** mientras la aplicación esté en desarrollo; queda documentado en los pendientes de `docs/17`.
- **Validación adicional `signup-existente`** (28/12/2026, alias ya existente): HTTP 200 con usuario ofuscado (`identities: []`) → `cuentaExistente: true`, `usuarioCreado: false`; no crea usuario nuevo. Evidencia: `evidencias/c1-signup-existente-2026-12-28.md`.

### Validación local
- `npm test`: **119 pruebas de scripts + 344 de Angular = 463**, exit 0.
- `npx ng lint`: limpio.
- `node scripts/simulate-auth-probe.mjs`: 7 escenarios × 10 casos = 70 casos verificados, sin red (`fetch` 0 llamadas), P1–P8 OK.
- Lista detallada de pendientes para retomar: [36 - A1 (Supabase Auth): pendientes y próximos pasos](./36-pendientes-a1.md).

## Actualización 27 de diciembre de 2026 (19) — A1 Autenticación remota (código, fases 1.1–1.7)

Rama `feat/supabase-auth` (desde `origin/Integration`, `a7fc08c`). Diseño de
referencia `diseno-a1-supabase-auth-v10.md` (APROBADO Y CERRADO). Commits:

- `cab7dce` feat(auth): servicio remoto con estados (1.1)
- `5c483b5` feat(auth): registro remoto best-effort (1.2)
- `f458723` feat(auth): login con vinculacion remota best-effort (1.3)
- `84d810f` feat(auth): contrasena remota y cola por identidad (1.4)
- `a964446` feat(auth): escrituras firmadas (1.5)
- `ff192c6` test(e2e): escenarios de autenticacion remota (1.6)
- (1.7) docs(auth): diseño v10 — este cambio

### Resumen de lo implementado

- **Servicio remoto** (`auth-remote.service.ts`): vinculación con Supabase Auth
  (signIn→signUp, RESTRINGIDO sin sobrescribir), `probe()` con identidad
  (tabla 5.5.3), `cambiarPasswordRemoto()` (red → DESCONOCIDO, respuesta
  explícita → IDLE), estados de material (PERSISTIDO/EN_MEMORIA/PERDIDO).
- **Gateway real** (`supabase-auth.gateway.ts`) con supabase-js; clave pública,
  nunca service key; URL derivada de `SUPABASE_ENV.apiUrl`.
- **Registro/Login**: vinculación best-effort tras guardar el perfil local
  (D6: `saveLogin` → `/home` sin esperar Supabase); RESTRINGIDO → aviso no
  bloqueante.
- **StorageService**: `RemoteStateStore` real (vínculo en el perfil, estados
  de contraseña por email), `changePassword` remoto-primero (5.5) con
  reconciliación por `probe()`, material con reintento automático y prompt 5.5.4.
- **Cola por identidad (R1–R4)**: sin vínculo no se sincroniza; al vincular
  sale sola; UUID distinto conserva la cola y pide login correcto
  (`cuentaRemotaIncorrecta$` → logout suave + `/login`).
- **Escrituras firmadas (5.3)**: `Authorization: Bearer <JWT>` + `user_id =
  auth.uid()`; sin sesión → error controlado → cola.
- **C2**: `EN_MEMORIA` → `PERDIDO` y reintento de `PERSISTIDO` al reabrir.
- **Scripts E2E**: `e2e-check-projects.mjs` (K1–K5), `auth-probe-capture.mjs`
  (C1 sanitizado), sanitizador P1–P8 y clasificador K5 (U21–U23); catálogo
  W/A.
- **Pruebas**: 372 (Angular 339 + scripts 33), lint limpio.
- **`supabase/schema.sql`**: esquema objetivo con `user_id uuid`, índices,
  RLS cerrada por `auth.uid() = user_id`, revoke a anon (aplicación pendiente
  de aprobación G2).
- **`docs/17`**: sección A1 con lo implementado y deuda restante.

### Pendiente (no autorizado aún)

- PR manual a Integration (1.8) → Jenkins → 8082.
- C1 captura sanitizada + C3 pre-check (1.9).
- SQL 6.1 (G2) con aprobación independiente (1.10).
- Limpieza inicial opcional (1.11).
- E2E web/APK (1.12–1.14) y C2 (1.15).
- Promoción a Laboratory/main (G5).

## Actualización 26 de diciembre de 2026 (18) — Corrección de carrera en el sondeo de conectividad al recibir offline

Rama local `fix/network-offline-race` sobre `origin/Integration` (`6b82cab`, merge del PR #114).

- **Problema detectado al validar el despliegue de Integration (`6b82cab`):** la primera corrida del E2E web contra `http://integration.localhost:8082` falló en el paso 27 (modo sin conexión) porque, tras el evento `offline`, un sondeo de conectividad iniciado ~0,6 s antes seguía en vuelo y, al responder 200, volvió a marcar la app **en línea**:
  ```text
  03:04:58.446 network: Cambio de estado de conexión {"enLinea":"false","motivo":"evento offline"}
  03:04:58.617 network: Prueba de conectividad {"motivo":"inicio","alcanzable":"true","ms":"585","navegadorEnLinea":"false","respuestaTipo":"cors","respuestaEstado":"200"}
  03:04:58.618 network: Cambio de estado de conexión {"enLinea":"true","motivo":"inicio"}
  03:04:59.310 http: Solicitud HTTP fallida {"method":"POST","url":".../rest/v1/surveys","status":"504",...}
  ```
  Con la app creyendo que había red, la encuesta intentó `POST` directo en vez de encolarse con el mensaje "guardada localmente"; el `POST` devolvió `504` del gateway, la encuesta sí quedó en cola y se sincronizó al reconectar (201), pero el paso E2E expiró. La siguiente corrida del E2E pasó 40/40 (la carrera depende del tiempo de respuesta del sondeo respecto al evento `offline`).
- **Corrección (`b26d091`):**
  - `src/app/services/network.service.ts`: nuevo `offlineGeneration` que se incrementa en `markOffline()` (usado por el evento `offline`, el estado nativo inicial `connected: false` y `networkStatusChange` con `connected: false`).
  - `probeNow()` captura la generación al iniciar el sondeo; si al resolver cambió, marca `resultadoDescartado: true` en el log y **no** llama a `updateConnection()`, devolviendo `false`. Además, un resultado solo pone "en línea" si `navigator.onLine` sigue siendo `true` al resolver.
  - `src/app/services/network.service.spec.ts`: dos pruebas nuevas (evento `offline` con fetch en vuelo; aviso del plugin nativo `connected: false` con fetch en vuelo). Verificado que ambas fallan con el código anterior y pasan con el nuevo.
- **Clasificación E2E (`da2159f`):** `scripts/e2e-web-smoke.mjs` y `scripts/e2e-apk-smoke.mjs` incluyen `net::ERR_SOCKET_NOT_CONNECTED` en los errores de red transitorios y aplican la misma lista `transientNet` a los mensajes de consola (antes solo cubría `ERR_CONNECTION_RESET` y `ERR_INTERNET_DISCONNECTED`). Motivo: en una corrida en emulador, la red del emulador devolvió `ERR_SOCKET_NOT_CONNECTED` en el sondeo y contaba como fallo aunque los 40 pasos pasaron.
- **Validación:**
  - `npm run lint` ✅, `npm test` ✅ **267/267** (95,93 % de líneas), `npm run build` ✅, `node --check` de ambos `.mjs` ✅.
  - E2E web contra el build local de la rama (servidor con soporte `Range`): **40/40 OK**, `RESULTADO: OK`, exit 0, 0 errores de página, 1 `504` transitorio del sondeo (clasificado). Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T03-22-53-535Z`.
  - APK local `1.0.995-local-integration` (versionCode 995) en **TECNO KN8**: **40/40 OK**, `RESULTADO: OK`, exit 0, 195 s, 0 errores de consola, 0 errores de página, 0 HTTP >= 400, 26 `ERR_ABORTED`, logs internos 1125 (`info=53`, `debug=1072`) sin errores, PDF nativo 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T03-28-55-577Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-222853.log`.
  - APK local `1.0.995-local-integration` en **emulador `emulator-5554`** (Android 17): **40/40 OK**, `RESULTADO: OK`, exit 0, 598 s, 0 errores de consola, 0 errores de página, 0 HTTP >= 400, 138 `ERR_ABORTED`, logs internos 1198 (`info=52`, `debug=1146`) sin errores, PDF nativo 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T04-03-33-079Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-230331.log`. Un intento previo del emulador quedó en el paso 29 con un PDF de 0 bytes por un ANR de `android.process.media` del propio emulador (no de la app); al repetir pasó 40/40.
  - Tras las corridas se borraron los archivos de prueba en teléfono y emulador; sin `adb forward` abiertos.
- **Estado:** `Integration` desplegado (`6b82cab`) mantiene la carrera hasta que este PR se fusione y Jenkins despliegue.
- **Documentación:** este historial, `docs/17` y `docs/35` actualizados.

## Actualización 26 de diciembre de 2026 (17) — Manifest PWA, documentación al día y cambio de contraseña local

Rama local `chore/tech-debt-manifest-password` sobre `origin/main` (`9f6d404`, tras fusionar el PR #113).

- **PWA (`public/manifest.webmanifest`):** `name` y `short_name` pasan de `"app"` a `"OVA Nequi"`.
- **`.browserslistrc`:** alineado con el baseline de Angular 22 (`baseline widely available on 2026-05-07`): Chrome/Edge >= 119, Firefox >= 119, Safari/iOS >= 17. El aviso "Unsupported browsers" del build desaparece.
- **`docs/17-known-issues-and-tech-debt.md`:** actualizados los estados obsoletos de las Incidencias 02, 04, 09, 10 y 12, la sección "Deuda Técnica General" y la lista de deuda restante:
  - 02: pendiente solo la parte remota (Supabase REST inserta; sin auth remota ni políticas por identidad).
  - 04: PWA ya configurada (`serviceWorker: ngsw-config.json`, `provideServiceWorker`, manifest con 8 iconos) y validada por el E2E.
  - 09: logout con confirmación implementado y cubierto por Vitest.
  - 10: parcial; ahora incluye el cambio de contraseña local; falta la recuperación.
  - 12: parcial; detección de duplicados/idempotencia implementada; sin versionado/conflictos.
- **Cambio de contraseña local (Incidencia 10):**
  - Nuevo `src/app/utils/password.ts` (`isStrongPassword`, `PASSWORD_REQUIREMENTS`), usado también por `register.page.ts`.
  - `StorageService.changePassword(email, currentPassword, newPassword)` → `'ok' | 'usuario-no-encontrado' | 'contrasena-actual-incorrecta' | 'contrasena-debil'`: verifica la contraseña actual (PBKDF2 o perfil legado en claro), valida la nueva, genera salt nuevo, re-hashea con PBKDF2-SHA256 (100 000 iteraciones) y guarda el perfil en Secure Storage.
  - `ConfiguracionPage`: sección "Cambiar contraseña" (contraseña actual, nueva y confirmación), validaciones y mensajes de éxito/error, botón deshabilitado mientras se procesa.
  - Pruebas: `src/app/utils/password.spec.ts`, nuevos casos en `storage.service.spec.ts` y `configuracion.page.spec.ts` → **265 pruebas**.
- **Validación:**
  - `node --check` en ambos `.mjs` OK, `npm run lint` OK, `npm test` **265/265 OK** (95,91 % de líneas), `npm run build` OK y sin aviso de browserslist.
  - Diagnóstico E2E en Chrome contra el build local (servidor con soporte `Range`): registro → login → contraseña actual incorrecta rechazada → nueva débil rechazada → confirmación distinta rechazada → cambio correcto → login con la nueva contraseña OK → la contraseña anterior ya no permite iniciar sesión (0 errores de consola).
  - E2E web contra el build local (`http://127.0.0.1:8090`, servidor con `Range`): **40/40 OK**, `RESULTADO: OK`, exit 0, 0 errores de consola, 0 errores de página, 0 respuestas HTTP >= 400. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T00-53-37-432Z`. Una corrida previa falló de forma intermitente en el paso 34 (el registro del segundo usuario terminó en `/home` en lugar de `/login`); no se reprodujo en un repro aislado (3/3 OK) ni en la corrida siguiente (40/40).
  - APK local `1.0.994-local-integration` (versionCode 994):
    - **TECNO KN8**: **40/40 OK**, `RESULTADO: OK`, exit 0, 198 s, 0 errores de consola, 0 errores de página, 0 HTTP >= 400, 30 `ERR_ABORTED`, logs internos 1112 (`info=53`, `debug=1059`) sin errores, PDF nativo de 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T01-00-38-180Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-200035.log`.
    - **emulador `emulator-5554`**: **40/40 OK**, `RESULTADO: OK`, exit 0, 625 s, 0 errores de consola, 0 errores de página, 0 HTTP >= 400, 143 `ERR_ABORTED`, logs internos 1191 (`info=52`, `debug=1139`) sin errores, PDF nativo de 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-26T01-28-31-463Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-202827.log`. Un intento previo del emulador falló en el paso 29 por un ANR de `android.process.media` del propio emulador (archivo de 0 bytes); al reintentar pasó 40/40.
  - Tras las corridas se borraron los archivos de prueba en teléfono y emulador; no quedan `adb forward` abiertos.

## Actualización 25 de diciembre de 2026 (16) — Video fuera del Service Worker (Angular SW no soporta HTTP 206)

Rama local `fix/ngsw-video-206` sobre `origin/Integration` (`ef47164`, merge del PR #110).

- **Problema detectado al validar el despliegue de Integration (`ef47164`):** el E2E web contra el Integration desplegado falló **2/2** veces en el paso 27 (modo sin conexión), en `page.goto('/certificados')` con `net::ERR_HTTP_RESPONSE_CODE_FAILURE` y un `504` sintético del Service Worker de Angular.
  - Causa raíz leída en `http://integration.localhost:8082/ngsw/state`:
    ```text
    Driver state: EXISTING_CLIENTS_ONLY (Degraded due to: Failed to update the caches for request to
    'http://integration.localhost:8082/assets/video/video-educativo.mp4' (fetchAndCacheOnce):
    Failed to execute 'put' on 'Cache': Partial response (status code 206) is unsupported
    ```
  - El commit `cc1af74` (hallazgo A) añadió `mp4` al grupo `assets` de `ngsw-config.json`. El `<video>` pide el archivo con `Range: bytes=...`, nginx responde `206 Partial Content` y la Cache API del navegador no admite guardar respuestas parciales; el Service Worker de Angular queda degradado (`EXISTING_CLIENTS_ONLY`) y desde ese momento las navegaciones offline devuelven un `504 Gateway Timeout` sintético de `ngsw-worker.js`.
  - En el servidor estático local de validación no se reprodujo porque no implementaba `Range` (respondía 200 completo).
- **Corrección (`2f0eed2`):** se retira `mp4` del patrón del grupo `assets` de `ngsw-config.json` (vuelve el patrón original `svg|cur|jpg|jpeg|png|apng|webp|avif|gif|otf|ttf|woff|woff2|vtt`). El video se sirve como archivo estático normal (en la APK va dentro del APK y lo sirve el servidor local de Capacitor) y el Service Worker no intenta cachearlo.
- **Validación:**
  - Servidor estático local con soporte de `Range` (`206 Partial Content`, `Content-Range: bytes 0-1023/1128375`): E2E web **40/40 OK**, `RESULTADO: OK`, exit 0, **0 errores de consola**, 0 errores de página, 0 HTTP >= 400; `/ngsw/state` = `Driver state: NORMAL`. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-04-03-348Z`.
  - APK local `1.0.993-local-integration` (versionCode 993) en **TECNO KN8**: **40/40 OK**, `RESULTADO: OK`, exit 0, 205 s, 0 errores de página, 0 errores internos, 1 `504` transitorio del sondeo (clasificado), 28 `ERR_ABORTED`, 0 avisos de portada de video; PDF nativo 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-09-16-432Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-150914.log`.
  - APK local `1.0.993-local-integration` en **emulador `emulator-5554`** (Android 17): **40/40 OK**, `RESULTADO: OK`, exit 0, 559 s, 0 errores de página, 0 errores internos, 1 `504` transitorio del sondeo (clasificado), 153 `ERR_ABORTED`, 0 avisos de portada de video; PDF nativo 4710 bytes. Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-13-01-166Z`, log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-151258.log`.
  - `node --check` en ambos `.mjs` ✅, `npm run lint` ✅, `npm test` ✅ **249/249** (95,97 % de líneas), `npm run build` ✅.
- **Documentación:** `docs/35-e2e-apk-smoke.md` (sección "Service Worker y video (HTTP 206)", tabla de hallazgos con el hallazgo Q y corridas finales), `docs/17-known-issues-and-tech-debt.md` y este historial.

## Actualización 25 de diciembre de 2026 (15) — Hallazgos del E2E de la APK: correcciones en la app y en el script

Rama local `fix/e2e-apk-findings` sobre `origin/Integration` (`95a887a`, tras
fusionar el PR #109). No se modifica ningún archivo de configuración de Supabase
ni de Docker; solo código de la app, pruebas, scripts y documentación.

- **Hallazgo 1 — `<video>` sin portada (avisos CORS / `ERR_FAILED` en la WebView de Android):**
  - `src/app/pages/modulos/modulos.page.html`: se añade
    `poster="assets/video-poster.svg"` al `<video>`.
  - Nuevo `src/assets/video-poster.svg` (1280×720, fondo degradado morado/magenta,
    botón de reproducción y texto "Video educativo / OVA Nequi").
  - Motivo: sin `poster`, Chromium de la WebView pide
    `android-webview-video-poster:default_video_poster/...` y lo bloquea por CORS
    (15 avisos por corrida: 10 de consola + 5 peticiones fallidas).
  - Validación: APK local y corrida E2E en emulador → **0 avisos** de portada de
    video.
- **Hallazgo 2 — sesión expirada sin redirección con la página ya abierta:**
  - `StorageService` expone `sessionExpired$` (`Subject`) y lo emite en
    `loadLogin()` cuando detecta `expires` vencido, además de cerrar la sesión y
    registrar `login: Sesión expirada; se cierra la sesión`.
  - `AppComponent` se suscribe en `ngOnInit` (con `takeUntilDestroyed`) y al
    recibirlo muestra el toast "Sesión expirada. Inicia sesión de nuevo." y navega
    a `/login` con `replaceUrl` si no está ya allí.
  - Pruebas: nuevo caso en `app.component.spec.ts` y comprobación de la emisión
    `sessionExpired$` en `storage.service.spec.ts`.
- **Hallazgo 4 — SQLite asíncrono al recargar:**
  - `StorageService.init()` comparte la promesa de inicialización en curso
    (`initPromise` + `runInit()`) en lugar de retornar de inmediato cuando
    `initializing` era `true` (eso podía dejar que una segunda operación usara
    `DatabaseService` antes de `createConnection`/`open()`).
  - `ProgresoPage` añade `cargando = signal(true)` y muestra "Cargando tu
    progreso…" hasta completar la lectura de SQLite (evita el `0 %` /
    "No iniciado" transitorio).
  - Pruebas: nueva prueba de inicialización concurrente en
    `storage.service.spec.ts` y nueva prueba de la página en
    `progreso.page.spec.ts` → **249 pruebas** en total.
- **Hallazgo 5 — limpieza de archivos de prueba y documentación:**
  - En el TECNO KN8 se borraron los **12 archivos** dejados por las corridas E2E:
    PDF `certificado-nequi (19).pdf`, `(20).pdf` y `(21).pdf` en `Download`, y 9
    exportaciones `ova-nequi-logs-*` en `Documents/OVA-Nequi` (marcas
    `2026-12-24T19-31-*`, `2026-12-24T19-43-*` y `2026-12-25T15-35-*`). No se
    tocaron los 19 PDF anteriores (`certificado-nequi.pdf` y `(1)`…`(18)`).
  - `docs/35-e2e-apk-smoke.md`: corregido el comando de limpieza (la forma anterior,
    con comillas simples pasadas directamente a `adb` desde PowerShell, fallaba con
    `/system/bin/sh: syntax error: unexpected '('`); añadida la corrida del lanzador
    del 25/12 (`1.0.296-integration`, 40/40, 204 s).
- **Hallazgo 8 — detalles del script:**
  - `scripts/e2e-apk-smoke.mjs`: retira el `adb forward tcp:<E2E_CDP_PORT>` al salir
    (evento `exit`), salvo que se defina `E2E_KEEP_FORWARD=1`. Validado con un
    forward ficticio: sin la variable se elimina; con `E2E_KEEP_FORWARD=1` se
    conserva.
  - Si hay más de un paquete de OVA Nequi instalado y no se definió
    `E2E_APK_PACKAGE`, el script falla listando los instalados en lugar de elegir
    Integration en silencio.
  - El respaldo histórico de `login` en SQLite no se modifica (migración intencional).
- **Hallazgo A — video educativo local (sin MDN):**
  - Nuevo `src/assets/video/video-educativo.mp4` (1 128 375 bytes, copia de
    `https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4`).
  - `src/app/pages/modulos/modulos.page.html`:
    `<source src="assets/video/video-educativo.mp4" type="video/mp4">` y se retira
    `crossorigin="anonymous"`.
  - `ngsw-config.json`: se añade `mp4` al grupo `assets` para que la PWA también lo
    cachee.
  - Motivo: sin Internet el video no se reproducía (validado bloqueando el host de
    MDN: `readyState=0`, `networkState=3`, `net::ERR_INTERNET_DISCONNECTED`); ahora
    `currentSrc` es local, `readyState=4` y 0 peticiones externas.
- **Hallazgo B — sondeo de conectividad sin 401:**
  - `src/app/services/network.service.ts`: `buildProbeUrl()` pasa de
    `${origin}/rest/v1/?probe=${nonce}` a `${origin}/storage/v1/version?probe=${nonce}`
    (mismo `HEAD` y `cache: 'no-store'`; después se cambió a `mode: 'cors'`, ver
    hallazgo L). Ese endpoint responde **200 sin credenciales** en los tres
    proyectos Supabase.
  - `src/app/services/network.service.spec.ts`: expectativa actualizada a
    `/storage/v1/version?probe=`.
  - `scripts/e2e-web-smoke.mjs` y `scripts/e2e-apk-smoke.mjs`: `expectedHttp` acepta
    `/rest/v1/?probe=` (APK anteriores) y `/storage/v1/version?probe=` (actual).
  - Validado: en Chrome `HEAD .../storage/v1/version?probe=...` → HTTP 200 y 0
    errores de consola; en el E2E web local, 0 errores de consola.
- **Hallazgo C — serial real fuera de la documentación:** sustituido el serial real
  del teléfono por `<serial>` en `docs/19`, `docs/33`, `docs/35` y el ejemplo de
  `scripts/run-e2e-apk.ps1`.
- **Hallazgo D — `adb logcat` con `-s <serial>`:** actualizado `docs/33` (3 sitios)
  y `docs/35` (solución de problemas).
- **Hallazgo E — Sonar y scripts de E2E:** `sonar-project.properties` documenta que
  `sonar.sources=src` excluye deliberadamente `scripts/` (herramientas de prueba, no
  del bundle). El Quality Gate de `95a887a` (Jenkins #55) quedó OK con 37 incidencias
  exportadas, todas `CLOSED/FIXED`, 0 abiertas.
- **Hallazgo H — paso 40 ampliado:** `e2e-web-smoke.mjs` y `e2e-apk-smoke.mjs`
  verifican el toast "Sesión expirada" y repiten el escenario con la página de
  Configuración ya abierta (se vence la sesión y se pulsa el interruptor de modo
  oscuro, sin navegar) → `/login` y `login` vacío.
- **Hallazgo I — sin exención para la portada de video:** en `e2e-apk-smoke.mjs` se
  eliminó la clasificación especial de `android-webview-video-poster:`; si los avisos
  reaparecen, cuentan como fallo.
- **Hallazgo J — paso 29 más robusto:** el paso del PDF sondea hasta 25 s la
  jerarquía UI del selector de documentos hasta encontrar Guardar, espera hasta 5 s
  el diálogo de reemplazo y, si no encuentra Guardar, pulsa Atrás para cerrar el
  selector antes de fallar. Motivo: en una corrida en emulador el botón `SAVE` tardó
  en renderizarse, el selector quedó abierto tapando la WebView y el guardián de
  silencio (330 s) suspendió la corrida (exit 124).
- **Hallazgo G — dispositivos limpios:** se borraron los archivos de prueba que
  dejaron nuestras corridas en el teléfono (PDF `(19)`, `(20)`, `(21)` y 9 logs) y en
  el emulador (PDF `(1)`, `(2)` y las exportaciones `2026-12-25T16-45-*`,
  `17-48-*`, `18-29-*`). Se conservaron los PDF previos (19 en el teléfono;
  `certificado-nequi.pdf` de 9 bytes en el emulador). Ambos dispositivos tienen
  instalada la APK local `1.0.992-local-integration`.
- **Hallazgo K — cierre del `adb forward` acotado:** `scripts/e2e-apk-smoke.mjs`
  registra el cierre del `adb forward` solo cuando `forwardDevtools()` crea el
  reenvío; con `E2E_RESOLVE_ONLY=1` ya no se borra un forward ajeno (validado con un
  forward ficticio).
- **Hallazgo L — sondeo en `mode: 'cors'`:** `NetworkService.probeConnectivity()`
  usa `mode: 'cors'` en lugar de `mode: 'no-cors'`; `/storage/v1/version` responde
  `Access-Control-Allow-Origin: *`, así que el estado HTTP es legible (200 en línea,
  5xx caído). Validado en Chrome (`type: cors`, `status 200`, 0 errores de consola)
  y en las corridas finales de APK (0 errores de consola).
- **Hallazgo M — resumen completo del lanzador:** `scripts/run-e2e-apk.ps1` imprime
  también URL, usuarios de prueba, memoria, intentos POST, envíos omitidos,
  `syncedOps`, errores de consola/página, peticiones fallidas y respuestas HTTP
  >= 400; se quitó la cláusula muerta `'conexion'`.
- **Hallazgo N — documentación actualizada:** README (249 pruebas, 95,97 % de
  líneas, 95,11 % de sentencias), `docs/16` (82 pruebas Pester, E2E implementado),
  `docs/17` (249/95,97 %) y la tabla F de `docs/35` con los totales actuales.
- **Hallazgo O — volcado de UI sin residuos:** `dumpUi()` usa
  `/data/local/tmp/ova-e2e-window.xml` y lo borra tras cada lectura; se borraron los
  `/sdcard/window.xml` que dejaron las corridas previas en teléfono y emulador.
- **Hallazgo P — validación final con la APK `1.0.992-local-integration`** en
  TECNO KN8 y en emulador (40/40 OK en ambos, 0 errores de consola) y en el E2E web
  local (40/40 OK).
- **Validación final:**
  - `node --check` en ambos `.mjs` ✅, `npm run lint` ✅, `npm test` ✅ **249/249**
    (95,97 % de líneas), `npm run build` ✅.
  - **TECNO KN8** (Android 16, SDK 36), APK local `1.0.992-local-integration`
    (versionCode 992), `npm run test:e2e:apk:guard -- -Serial <serial>` →
    **40/40 pasos OK**, `RESULTADO: OK`, exit 0, 200 s, **0 errores de consola**,
    0 errores de página, 0 respuestas HTTP >= 400, 25 `ERR_ABORTED`, logs internos
    1112 (`info=53`, `debug=1059`) sin errores, PDF nativo de 4710 bytes sin
    escrituras en Supabase, 9 `POST` HTTP 201, 9 intentos, 5 omisiones. Evidencias:
    `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-19-08-975Z` y log
    `%LOCALAPPDATA%\Temp\e2e-apk-20261225-131907.log`.
  - **emulador `emulator-5554`** (Android 17, SDK 37), misma APK,
    `npm run test:e2e:apk:guard -- -Serial emulator-5554 -SkipScreenCheck` →
    **40/40 pasos OK**, `RESULTADO: OK`, exit 0, 569 s, **0 errores de consola**,
    0 errores de página, 0 HTTP >= 400, 149 `ERR_ABORTED`, logs internos 1193
    (`info=52`, `debug=1141`) sin errores, PDF nativo de 4710 bytes, 9 `POST` HTTP
    201, 9 intentos, 5 omisiones. Evidencias:
    `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-22-42-265Z` y log
    `%LOCALAPPDATA%\Temp\e2e-apk-20261225-132238.log`.
  - **E2E web** contra el build local de la rama (`http://127.0.0.1:8090`,
    `E2E_ENVIRONMENT=Integration E2E_BASE_URL=http://127.0.0.1:8090`): **40/40 pasos
    OK**, `RESULTADO: OK`, exit 0, 208 s, 0 errores de página, 1 error de consola
    `504` transitorio del sondeo (clasificado), 5 peticiones fallidas `ERR_ABORTED`,
    9 `POST` HTTP 201. Evidencias:
    `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-32-19-775Z` y log
    `%LOCALAPPDATA%\Temp\opencode\e2e-web-integration.log`.
  - Corrida intermedia con `1.0.991-local-integration` en el emulador: 40/40 OK
    (705 s, 0 avisos de poster, 1 `504` de sondeo). Una corrida previa de esa
    versión falló por el timing del selector de documentos (hallazgo J, corregido en
    `a9982d0`).
  - Diagnóstico en Chrome contra el build local: portada local
    (`/assets/video-poster.svg` 200 `image/svg+xml`), video local
    (`/assets/video/video-educativo.mp4`, `readyState=4`, 0 peticiones externas) y
    redirección reactiva por sesión vencida en página abierta (toast + `/login`).
- **Escape Markdown de la base documental:** se corrigió el escapado preexistente
  de `docs/` (desde el commit `9df8531` de la base documental): encabezados `\#`,
  listas `\-`, separadores `\---`, numeraciones `1\.`, checkboxes/`\[`, `\_`, `\&`,
  backticks `\`` y caracteres reemplazados por `\*` en `docs/14`,
  `docs/15` y `docs/16` (reconstruidos por contexto). Se conservaron los escapes
  intencionales: `\|` en tablas y `\<`/`\.` en rutas de Windows.
- Documentación actualizada:
  [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md),
  [17 - Known Issues and Technical Debt](./17-known-issues-and-tech-debt.md) y este
  historial.

## Actualización 24 de diciembre de 2026 (14) — E2E de la APK Android por CDP y lanzador supervisado

Rama `test/e2e-apk-android` sobre `origin/Integration` (`eb9cece`, tras fusionar
el PR #108). No se modifica código de la aplicación: solo scripts, `package.json`
y documentación.

- **`scripts/e2e-apk-smoke.mjs`** (nuevo, `npm run test:e2e:apk`): ejecuta los
  mismos **40 pasos** del E2E web sobre la APK **debug** instalada en teléfono
  físico o emulador:
  - Detección de `adb` (`ADB_PATH`, SDK en `LOCALAPPDATA` o `PATH`), de dispositivo
    (`E2E_APK_SERIAL`; exige uno solo si no se define) y de paquete/ambiente
    (`E2E_APK_PACKAGE` o prioridad `integration` → `laboratory` → `main`),
    deduciendo de `supabase/environments.json` Supabase, prefijo y BD. Instalación
    opcional con `E2E_APK_PATH` y diagnóstico no destructivo con
    `E2E_RESOLVE_ONLY=1`.
  - `pm clear` al inicio (salvo `E2E_APK_KEEP_DATA=1`), lanzamiento con `monkey` y
    conexión a la WebView por CDP (`webview_devtools_remote_<pid>` + `adb forward`
    + `connectOverCDP`, puerto configurable con `E2E_CDP_PORT`), con reconexión
    ante cambios de target/proceso.
  - Adaptador de almacenamiento: SQLite vía `CapacitorSQLite` (`storage` de
    `ova_nequi_db_<namespace>`, con espera previa `isDBOpen` en
    `waitAppDatabase`), Secure Storage vía `internalGetItem`/`internalSetItem`
    (`login`, `user:*`, `prefixedKey = capacitor-storage_<clave>`) y
    `localStorage` solo para logs de diagnóstico y eco de depuración.
  - Diferencias puntuales frente a web: VTT con `File` + `DataTransfer`;
    navegación interna sin red con `history.pushState`/`popstate`; PDF con
    selector nativo `documentsui` (`uiautomator` + `input tap` en Guardar y
    Reemplazar, cabecera `%PDF-` en el teléfono y copia con `exec-out cat`);
    exportación JSON/TXT/CSV leída con `Filesystem.readFile` (`DOCUMENTS`/`CACHE`).
  - Paso 40 calculado con el reloj de la WebView y 60 s de margen (el teléfono
    tenía el reloj 1,54 s atrasado respecto al PC).
  - Evidencias con extras de Android: `device` (versión instalada), `database` y
    `logcat.txt` en `resumen.json`.
  - Clasificación explícita de los avisos de la WebView por la portada por defecto
    de `<video>` (`android-webview-video-poster:...`): se reportan en su propia
    línea y no cuentan como fallo (decisión documentada, pendiente de revisión).
- **`scripts/run-e2e-apk.ps1`** (nuevo, lanzador supervisado;
  `npm run test:e2e:apk:guard`):
  - elige dispositivo (o falla con código `2` si hay varios sin serial), comprueba
    pantalla despierta/sin bloqueo sin tocar el dispositivo (código `3`), lanza el
    script hijo con log a archivo y muestra latidos cada 15 s con pasos `OK`/`FAIL`
    y paso actual;
  - guardián del primer minuto (`-FirstOutputTimeoutSec 60` por defecto: si el log
    sigue vacío, mata el árbol de procesos y sale con `124`) y guardián de silencio
    (`-StallTimeoutSec 330`); retira `adb forward` al terminar salvo `-KeepForward`.
  - Validado en este mismo ciclo: `-ResolveOnly` en `emulator-5554` → exit `0` y
    rutas de error de serial inexistente/no conectado → exit `2`. El bucle de
    guardián es el mismo que controló la corrida completa en el TECNO KN8.
- Validación sobre el teléfono **TECNO KN8** (Android 16 SDK 36) con APK
  Integration `1.0.293-integration` (versionCode 293, de `eb9cece`):
  - Primera corrida completa: **35/40** pasos OK, `RESULTADO: FALLOS (21)`.
    Todos los fallos fueron de sincronización del propio script de prueba con el
    arranque asíncrono de Android (lectura inmediata de progreso offline; consulta
    SQLite antes de `open()`, que además dejó un `console.error` en el log interno
    de la app; cascada del certificado; y desfase de reloj PC/teléfono en
    `expires`), más avisos de portada de video de la WebView.
  - Tras corregir esas 4 causas en el script: **40/40 pasos OK**, `RESULTADO: OK`,
    exit `0`, en 195 s; 9 escrituras HTTP 201 (3 `surveys`, 4 `simulations`,
    2 `certificates`), 9 intentos `POST` (cero intentos desperdiciados por
    duplicados), 5 omisiones por idempotencia, `syncedOps` 18, 0 errores de página
    y 1097 entradas de log interno sin errores; PDF nativo de 4710 bytes.
- Documentación: nueva [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md)
  (uso, variables, internos, evolución de fallos, limpieza, troubleshooting y 10
  hallazgos para decidir después) y actualizaciones en
  [33](./33-e2e-web-smoke.md), [17](./17-known-issues-and-tech-debt.md),
  [00](./00-documentation-index.md) y `README.md`.

## Actualización 24 de diciembre de 2026 (13) — E2E ampliado: duplicados/idempotencia y escenarios funcionales

Rama `test/e2e-idempotency` sobre Integration `bdeba63` (PR #108):

- `scripts/e2e-web-smoke.mjs` ampliado de 19 a **40 pasos**:
  - **Idempotencia / duplicados** (con red, sin red y tras recargar):
    - Encuesta duplicada con red: mismo contenido y nuevo guardado → sin `POST`
      nuevo (ni intento), log `Envío omitido, ya sincronizado`.
    - Simulación duplicada con red: mismo contenido → se inserta de nuevo
      (historial) y no se guarda huella `fp:simulation:`.
    - Sin conexión: dos encuestas, dos simulaciones y dos certificados quedan
      encolados (6 elementos con mismo contenido y distinto ID); ningún `POST`
      sale sin red; al reconectar se insertan 1 encuesta, 2 simulaciones y 1
      certificado y se omiten 2 duplicados.
    - Certificado duplicado con red tras recargar la página: sin `POST` nuevo (la
      huella en `syncedOps` persiste en `localStorage`).
    - Reintento de un ID ya sincronizado (corte entre el HTTP 201 y el vaciado de
      la cola): se omite sin duplicar.
    - Segundo usuario con el mismo contenido: sí se inserta (la huella incluye
      el correo).
    - Certificado con otro nombre/fecha: contenido distinto → sí se inserta
      (nueva huella `fp:certificate:`).
  - **Funcionalidades nuevas cubiertas**:
    - Guards de todas las rutas privadas sin sesión (`/home`, `/certificados`,
      `/modulos`, `/enviar-dinero`, `/recibir-pagos`, `/pagar-servicios`,
      `/simulaciones`, `/encuestas`, `/configuracion`, `/progreso`).
    - Validaciones de registro (campos vacíos, faltantes de correo/contraseña,
      correo inválido, cédula inválida de 5 y 11 dígitos, contraseña débil de 7
      caracteres/sin mayúscula/sin dígito, contraseñas distintas, correo ya
      existente con cédula de 6 y contraseña de 8 válidos).
    - Validaciones de login (campos vacíos, correo inválido, usuario inexistente
      y contraseña incorrecta).
    - Inicio de sesión con el correo en mayúsculas (se normaliza a minúsculas).
    - La sesión persiste tras recargar la página.
    - PWA: service worker `ngsw-worker.js` controlando la página y manifest con
      iconos.
    - Menú principal: las 6 tarjetas navegan a su sección (`/simulaciones`,
      `/encuestas`, `/configuracion`, `/progreso`, `/certificados`, `/modulos`).
    - Módulos educativos: video, subtítulos VTT propios, rechazo de archivo no
      VTT y los 3 enlaces de módulo navegan a su lección; progreso del bloque
      `modulos` al 100 %.
    - Enviar dinero: sin respuestas, respuesta parcial (1 de 3), intento fallido
      (0 %) y acierto (100 %).
    - Recibir pagos: sin selección, dos opciones incorrectas (50 %) y correcta
      (100 %, historial de 3 intentos).
    - Pagar servicios: crucigrama 75 % → 100 %, sopa de letras 2/4 (desmarcar y
      volver a marcar) → 4/4 e historial de 4 intentos.
    - Simulación: formulario vacío, sin número, monto 0 y monto negativo
      rechazados, envío y precarga tras recargar. Encuesta: sin responder y
      respuesta parcial (solo pregunta1 y solo pregunta2) rechazadas sin
      guardarse, envío y precarga tras recargar.
    - Progreso parcial: 83 %, 6 bloques completados y certificado pendiente;
      progreso final: 100 % y 7 bloques completados.
    - Certificado: descarga del PDF verificando cabecera `%PDF-` y tamaño, sin
      escrituras en Supabase; vista previa con nombre y cédula del perfil.
    - Configuración: modo oscuro on/off con persistencia tras recargar, tamaño
      de texto grande/pequeño/medio, persistencia tras recargar, exportación de
      logs JSON/TXT/CSV íntegra, eco de depuración on/off y limpieza de
      registros (vuelve a registrar actividad sin errores).
    - Usuario nuevo: preferencias propias (modo oscuro y texto grande) sin
      tocar las del primero, progreso aislado (0 %, 7 bloques no iniciados),
      vista previa del certificado editable (nombre/fecha) y certificado
      bloqueado (sin `POST` ni descarga).
    - Cierre de sesión: cancelar mantiene la sesión; confirmar deja `login`
      vacío, muestra "Sesión cerrada" y redirige a `/login`; el guard vuelve a
      proteger las rutas privadas. Sesión expirada (24 h): se cierra sola y pide
      login.
    - Banner y chip globales de "Sin conexión" visibles sin red; la página de
      progreso avisa y muestra 83 % offline; al reconectar el banner desaparece,
      el chip vuelve a "En línea" y se muestra el toast "Conexión restaurada".
  - Evidencias nuevas en `resumen.json`: `apiRequests` (intentos `POST`),
    `syncedOps`, `skippedSyncLogs` y `testEmailB`; capturas por escenario.
- **Bug encontrado por el E2E y corregido** (`fix(config): aplica las clases CSS reales del tamaño de texto`):
  - `ConfiguracionPage.aplicarConfiguracion()` agregaba
    `text-${tamanoTexto}` (`text-pequeno`/`text-medio`/`text-grande`) mientras
    `global.scss` define `text-small`/`text-medium`/`text-large`, y nunca
    eliminaba la clase anterior (el `remove` también usaba los nombres en
    inglés). El tamaño de texto no se aplicaba por CSS y las clases se
    acumulaban en `body`.
  - Fix: mapeo explícito `pequeno → text-small`, `medio → text-medium`,
    `grande → text-large` en `src/app/pages/configuracion/configuracion.page.ts`.
  - Pruebas: `configuracion.page.spec.ts` actualizado a las clases CSS reales y
    nueva prueba de reemplazo de clase → **246 pruebas** en total.
- Validación:
  - `node --check scripts/e2e-web-smoke.mjs` ✅, `npm run lint` ✅,
    `npm test` ✅ (246/246, 95.93 % de líneas).
  - Corrida de la versión de 34 pasos contra Integration desplegado (`bdeba63`,
    8082, navegador visible): 33/34 OK; el único fallo fue el bug de clases de
    Configuración.
  - Corrida del build local con el fix (compilado con
    `OVA_ENVIRONMENT=Integration` y servido en `http://127.0.0.1:8090`, mismo
    Supabase de Integration, navegador visible): **40/40 pasos OK**,
    `RESULTADO: OK`, 9 escrituras HTTP 201, 9 intentos `POST` y 5 omisiones de
    idempotencia sin petición, 0 errores de página.
- Documentación actualizada: [33 - Prueba E2E del curso con navegador visible](./33-e2e-web-smoke.md)
  y [17 - Known Issues and Technical Debt](./17-known-issues-and-tech-debt.md).

## Actualización 23 de diciembre de 2026 (12) — Lote de deudas técnicas: idempotencia, apertura lenta e inventario

Rama `chore/tech-debt-batch` (renombrada desde `docs/tech-debt-slow-first-open`),
5 commits sobre Integration `724129f`:

- **Idempotencia de sincronización** (`fix(sync): idempotencia de sincronización con ID estable de cliente`):
  - Cada guardado (encuesta, simulación, certificado) crea **un solo**
    `PendingSyncItem` con ID estable `crypto.randomUUID()` compartido entre el
    envío directo y la cola (antes el envío directo mandaba `id: ''` y la cola
    generaba un ID nuevo en cada reintento).
  - `sendPendingItem` consulta un registro local `syncedOps` (tope 100 entradas,
    prefijo de ambiente) antes de POSTear: por `id:<id de cola>` (reintento tras
    un corte entre el 201 y vaciar la cola) y, para encuesta/certificado, por
    huella de contenido del mismo usuario (`fp:<tipo>:<huella>`, FNV-1a de 64
    bits sobre JSON canónico con claves ordenadas). Las simulaciones no se
    deduplican por contenido: se conservan como historial.
  - La clave publicable de Supabase no puede leer (GET → 401), por lo que la
    deduplicación es **100 % cliente**: no se modificó ningún esquema ni
    política RLS.
  - Nuevo módulo puro `src/app/services/sync-idempotency.ts` (sin dependencias
    de Angular, todo el cálculo testeable de forma aislada).
- **Fix de bloqueo circular `init` ↔ `flush`** destapado por las nuevas
  pruebas: `init()` llamaba `flushPendingSyncQueue()` aunque el flush ya estuviera
  en curso (caso en que el init es disparado desde `loadValue` dentro de ese
  mismo flush), y el flush devolvía la promesa que esperaba al `init`: la primera
  sincronización de una instancia nueva quedaba colgada para siempre. Ahora
  `init()` no relanza el flush si ya hay uno en curso; el flush externo se
  encarga de la cola.
- **Pruebas** (`test: cubre la idempotencia de sincronización`): 19 pruebas
  nuevas (**245 en total**) — módulo puro (JSON canónico, huellas estables por
  contenido/usuario/tipo, tipos deduplicables, tope del registro) y
  comportamiento: reintento de un elemento confirmado sin duplicar, re-guardado
  idéntico sin reenviar, contenido nuevo sí envía, simulaciones idénticas como
  historial y supervivencia del registro a una recarga (instancia nueva con el
  mismo almacenamiento y cola pendiente idéntica).
- **Apertura lenta inicial** (`fix(app): cierra la conexión SQLite huérfana antes de crear la nueva tras recargar`):
  - Causa raíz verificada: al confirmar la actualización de la PWA,
    `AppComponent` ejecuta `location.reload()`; el nuevo contexto vuelve a
    inicializar el diagnóstico (una vez por contexto, con el mismo `sessionId`
    conservado en localStorage — por eso las dos entradas comparten sesión) y la
    conexión SQLite anterior quedaba abierta solo en el lado nativo, con lo que
    `createConnection` respondía `Connection <base> already exists`.
  - Fix: cuando el diccionario JS no tiene la conexión, `initDB` llama
    `checkConnectionsConsistency()` antes de crear la nueva (deriva sus claves
    del diccionario JS vacío, así que el nativo cierra en silencio las
    huérfanas con `closeAllConnections`); el flujo de recuperación existente
    (cerrar y recrear) se conserva como respaldo. El comportamiento y la espera
    del Service Worker **no se tocaron**.
  - Queda **pendiente revalidar en APK** (TECNO KN8) para confirmar que el
    mensaje ya no aparece en logcat.
- **Inventario** (`docs(17): actualiza el inventario de deuda técnica al estado real`):
  - Encabezado nuevo con el estado real: producción `5cbc893`, cadena de PRs
    #102/#104/#105, pipelines Laboratory #12 y OVA-Nequi-Pipeline #33 `SUCCESS`,
    GH Actions ci.yml #360 y android-apk.yml #276, **245 pruebas** con **95.93 %**
    de cobertura de líneas, `npm audit` 0, Pester 82/82, E2E 19/19 en los tres
    ambientes y pruebas manuales de la APK OK.
  - Incidencias marcadas como **resueltas**: 03 (Secure Storage), 05 (package
    ID `io.github.gustavof16.ovanequi`), 06 (testing, con números
    actualizados), 07 (E2E, con detalle del script) y 08 (CI/CD, con detalle
    de Jenkins + GitHub Actions).
  - Deudas de **idempotencia** y **apertura lenta** marcadas como tratadas,
    dejando explícito lo que sigue pendiente: upsert por usuario en Supabase
    (requiere identidad remota, incidencias 02/11) y revalidación en APK.
- Validación de esta rama: `npm run lint` limpio, **245/245 pruebas** con
  **95.93 %** de cobertura de líneas (meta ≥ 95 %).
- Límites acordados: no se borraron ni modificaron filas existentes en Supabase;
  no se tocó RLS; los duplicados ya creados quedan para una futura limpieza con
  aprobación explícita; browserslist (D) y licencia (F) siguen fuera de este
  lote; Supabase Auth (02/11) queda como rama aparte.
## Actualización 23 de diciembre de 2026 (11) — Deuda técnica: apertura lenta inicial

- Se registró en [17 - Known Issues and Technical Debt](./17-known-issues-and-tech-debt.md)
  una deuda pendiente detectada en pruebas manuales sobre la APK de
  Integration: el **primer arranque** tras instalar la APK nueva tarda
  unos segundos o un minuto, por la actualización del Service Worker y la
  doble inicialización del sistema de diagnóstico (mensaje Chromium
  `CreateConnection: Connection ova_nequi_db_<ambiente> already exists`).
- Pruebas manuales con y sin conexión en TECNO KN8 (Android 16): ambas
  **OK** — 3 escrituras en Supabase con HTTP 201 en cada fase, cola
  offline 3/3 resincronizada al reconectar, **0 errores funcionales** y
  **0 crashes** en logcat.
- Sin cambios de código: el tema queda **pendiente para tratarse junto
  con las demás deudas técnicas**.
## Actualización 23 de diciembre de 2026 (10) — Limpieza de deuda menor

- `capacitor.config.ts`: `appName` pasa a "OVA Nequi".
- `package.json`: se declara `engines.node >= 24`.
- `angular.json`: se retira el `polyfills.ts` vacío, con lo que desaparece el
  aviso del builder de pruebas de Angular.
- `home.page.scss`: los `box-shadow` multilínea se reformatean para evitar los
  avisos de resaltado de Sonar.
- Validado: build sin el WARNING de polyfills y 226/226 pruebas.
## Actualización 23 de diciembre de 2026 (9) — namespace, appId y deep link alineados

- El `namespace` de Android, el `appId` de Capacitor y el `custom_url_scheme`
  pasan de `io.ionic.starter` a `io.github.gustavof16.ovanequi`;
  `MainActivity` y `CertificateDocumentPlugin` se movieron al paquete nuevo.
- La etiqueta de la APK de producción pasa a "OVA Nequi".
- Validado: las tres APK compilan y `aapt` confirma el `applicationId` por
  flavor, las etiquetas y `launchable-activity io.github.gustavof16.ovanequi.MainActivity`.
- Documentación: [34 - applicationId por ambiente](./34-android-application-id.md).
## Actualización 23 de diciembre de 2026 (8) — Versión de APK inyectable

- `versionCode`/`versionName` de Android se pueden inyectar por variables
  (`OVA_VERSION_CODE`/`OVA_VERSION_NAME`) o por `-P`; por defecto quedan `1`/`1.0`.
- El workflow de APK usa el número de ejecución de GitHub Actions, así que cada
  APK subida tiene una versión creciente por flavor.
- Documentación: [34 - applicationId por ambiente](./34-android-application-id.md).
## Actualización 23 de diciembre de 2026 (7) — URLs por ambiente

- Cada ambiente tiene su URL amigable: `http://main.localhost:8080`,
  `http://integration.localhost:8082` y `http://laboratory.localhost:8083`
  (Chrome resuelve `*.localhost` a 127.0.0.1).
- `scripts/environment-ports.ps1` las centraliza; `verify-local-deployment.ps1`
  las muestra y el E2E usa `http://integration.localhost:8082` por defecto.
- PowerShell/.NET en Windows no resuelve `*.localhost`: los scripts comprueban
  con `127.0.0.1:<puerto>`.
## Actualización 23 de diciembre de 2026 (6) — applicationId por ambiente

- Flavors de Android (`production`, `integration`, `laboratory`) con
  `applicationId` propio (`io.github.gustavof16.ovanequi[.integration|.laboratory]`)
  para que las tres APK coexistan en el dispositivo con datos aislados.
- El workflow de APK elige el flavor según la rama y sube el artefacto con su
  nombre.
- Documentación: [34 - applicationId por ambiente](./34-android-application-id.md).
- Validado: las tres APK debug compiladas y `aapt` confirma el applicationId de
  cada una.
## Actualización 22 de diciembre de 2026 (5) — Prueba E2E del curso

- Nueva prueba E2E con navegador visible (`scripts/e2e-web-smoke.mjs`,
  `npm run test:e2e`): registra un usuario, recorre los cinco módulos
  obligatorios, valida el progreso local, revisa los logs internos y genera
  el certificado (escritura en Supabase + PDF).
- Muestra en vivo la consola del navegador y los logs de la aplicación;
  para la APK se documenta logcat y la exportación desde Configuración.
- Documentación: [33 - Prueba E2E del curso con navegador visible](./33-e2e-web-smoke.md).
## Actualización 22 de diciembre de 2026 (4) — Cierre de hallazgos (Sonar y Compose)

- Se añadió una aserción explícita a la prueba de sincronización de
  `storage.service.spec.ts` (regla Sonar S2699), cerrando la única
  violación nueva del Quality Gate informativo de Integration.
- La validación de Compose en Jenkins ejecuta también `config --quiet` con
  cada profile (`main`, `integration`, `laboratory`) para validar los tres
  servicios del archivo.
## Actualización 22 de diciembre de 2026 (3) — Almacenamiento y puertos por ambiente

- Misma rama `feat/per-environment-supabase`, segundo cambio: además de
  Supabase, se separan los datos locales y el puerto de cada ambiente.
- `supabase/environments.json` incorpora `namespace`; el generador añade
  `APP_ENV` a `src/environments/supabase-env.ts`.
- SQLite pasa a `ova_nequi_db_<ambiente>`; SecureStorage, localStorage e
  IndexedDB usan el prefijo `ova-nequi:<ambiente>:` (centralizado en
  `src/app/services/storage-keys.ts`).
- Puertos locales: 8080 (`main`), 8082 (`Integration`) y 8083
  (`Laboratory`), definidos en `scripts/environment-ports.ps1`. Se conserva
  la regla de un solo ambiente encendido a la vez. `docker-compose.yml`
  declara los tres servicios con `profiles` y `ci.yml` resuelve ambiente y
  puerto por rama.
- `verify-local-deployment.ps1` acepta `-Branch` en lugar de un rango
  abierto de puertos.
- Documentación: [32 - Almacenamiento local y puertos por ambiente](./32-storage-and-ports-per-environment.md).
- Validación: **226 pruebas** Angular (líneas 96.39 %, sentencias
  95.49 %), **81 pruebas Pester**, lint limpio, build en los tres
  ambientes y `docker compose config` correcto.
- Consecuencia: el estado local ficticio actual se verá vacío una vez al
  aplicar el prefijo; los datos anteriores no se borran.
## Actualización 22 de diciembre de 2026 (2) — Cobertura de pruebas al 95 %

- Objetivo: subir la cobertura de líneas de 90.41 % a 95 % (o lo más cercano
  posible) sin tocar la lógica de la app salvo arreglos de bugs reales.
- **Pruebas nuevas** (+29, de 193 a **222**):
  - `logging.service.spec.ts`: rutas nativas (Filesystem), respaldos de
    crypto, IndexedDB, Worker y listeners globales.
  - `storage.service.spec.ts`: migración de almacenamiento seguro, JSON
    corrupto, guardados concurrentes, encolado sim/cert, offline y reintentos.
  - `network.service.spec.ts`: estado nativo de red (Capacitor), ventana
    oculta, `navigator.onLine = false`, sin `fetch`, URL de API inválida y
    plugin nativo no disponible.
  - `app.component.spec.ts`: avisos de conexión perdida/restaurada,
    trazado de navegación y ausencia de Service Worker.
- **Arreglos de bugs reales encontrados por las pruebas**:
  - `LoggingService`: `fallbackIdCounter` se declaraba después de
    `sessionId` y los IDs de respaldo salían `NaN`.
  - `NetworkService`: los escuchas de `window`/`document` nunca se daban
    de baja al destruir el injector; ahora se registran en
    `DestroyRef.onDestroy` (afectaba a múltiples instancias en pruebas).
  - `NetworkService`: el acceso al plugin `Network` se centraliza en el
    campo `networkPlugin` para poder sustituirlo en pruebas (el proxy de
    Capacitor no permite `vi.spyOn` ni `vi.mock` de módulo de forma fiable).
- **Resultado**: Statements **95.46 %** (1516/1588), Branches 87.77 %,
  Functions 88.88 %, Líneas **96.36 %** (1407/1460); **222/222 pruebas**,
  lint limpio y build en verde.
- Nota: el registro fantasma de `auth.guard.ts` en el `lcov` (0/5) es un
  artefacto de doble instrumentación y no afecta al cálculo real.

## Actualización 22 de diciembre de 2026 — Base de datos Supabase por ambiente

- Rama `feat/per-environment-supabase` creada desde `Integration` (`9f136d7`).
- [`supabase/environments.json`](../supabase/environments.json) centraliza la
  URL y la clave publishable de cada ambiente. `scripts/generate-supabase-env.mjs`
  genera `src/environments/supabase-env.ts` (ignorado por Git) antes de
  `build`, `test`, `lint` y `start`, según `OVA_ENVIRONMENT`.
- `Dockerfile`, `Jenkinsfile` y `.github/workflows/android-apk.yml` inyectan el
  ambiente de la rama para que la web desplegada y la APK usen su base.
- `main` conserva la base de producción sin cambios. `Integration` usa
  `ova-nequi-development` y `Laboratory` usa `OVA-Nequi-Laboratory`, cada uno
  en su propia cuenta de Supabase; ambos quedaron validados con build e
  inserción de prueba.
- Documentación: [31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md);
  [29](./29-temporary-shared-supabase-database.md) queda marcada como sustituida.
- Validación: lint limpio, **193 pruebas**, build en verde (el bundle de `main`
  sigue apuntando a producción).

## Actualización 21 de diciembre de 2026 (2) — `plist` 5.2.2: `npm audit` en 0

- `npm audit` reportó 5 alertas altas (una sola regla repetida) por
  `plist < 5.0.1`, transitiva desde `@capacitor/cli` (vía `native-run` y
  `xcode`/`simple-plist`). Es una dependencia de las herramientas de
  compilación, no del runtime de la app.
- Se añadió un `override` de `plist` a **5.2.2** en `package.json`
  (sección `overrides`, junto al de `tar`); `npm audit` queda en
  **0 vulnerabilidades**.
- Validación: `npx cap sync android` y `npx cap doctor` correctos, lint
  limpio, 193 pruebas y build en verde.
- Nota: `plist` 5 es ESM. El flujo Android (el único de este proyecto)
  funciona; si algún día se habilita iOS, revisar `cap sync ios` en esa
  etapa.

## Actualización 21 de diciembre de 2026 — Migración a signals + zoneless

- Rama `chore/signals-zoneless` creada desde `Integration` (`430b79e`).
  El registro paso a paso (15 commits, cada uno con lint, pruebas y build
  en verde) está en
  [30 - Migración a signals + zoneless](./30-signals-zoneless-migration.md).
- **Los 13 componentes** (11 páginas, `home` y `app.component`) usan
  signals para el estado que lee la plantilla. `NetworkService.online$` se
  consume con `toSignal()` y se eliminaron las suscripciones manuales,
  `ChangeDetectorRef`, `ngOnDestroy` y los `markForCheck`.
- Los formularios con `ngModel` pasaron a `[ngModel]` +
  `(ngModelChange)="signal.set($event)"`, con pruebas de enlace en
  `encuestas` y `simulaciones`.
- Arrays y objetos mutados en sitio (`wordSearchWords`, `crosswordAnswers`)
  se convirtieron a actualizaciones inmutables con signals.
- **Zoneless**: `main.ts` usa `provideZonelessChangeDetection()`;
  `zone.js` se quitó de `polyfills.ts`, de la configuración de pruebas en
  `angular.json` y de `package.json`/lockfile.
- Validación local: **193 pruebas**, cobertura de líneas **90.41 %**, lint
  limpio y build correcto. **Pendiente** la validación manual en web y APK
  (toasts, alerts, modales, teclado, conexión y sincronización) antes de
  promover la rama.

## Actualización 19 de diciembre de 2026 (2) — markForCheck en las suscripciones de conectividad

- En Angular 22 **OnPush es la estrategia por defecto** (`OnPush = 0`;
  `Eager` es opt-in). La app ya corre así en los 13 componentes desde
  `f92a8db`, que está en producción.
- Se corrigieron las 3 suscripciones a `NetworkService.online$` que
  actualizaban `isOnline` **sin** `markForCheck()` y cuya plantilla sí
  muestra ese estado: `recibir-pagos`, `pagar-servicios` y `certificados`.
  Sin la marca, el distintivo de conexión podía quedarse desactualizado
  cuando el sondeo (cada 20 s) cambiaba el estado fuera de un evento de la
  página.
- Se agregó una prueba por página: se emite un `Subject` de conectividad y
  se verifica que se llamó a `markForCheck`. **191 pruebas** en total.
- Lint limpio, build de producción correcto y cobertura de líneas
  90.96 %.
- La migración a **signals + zoneless** (que elimina la necesidad de marcar
  manualmente) queda documentada en el roadmap como siguiente etapa; no se
  aplicó aquí para no arriesgar el funcionamiento validado.

## Actualización 19 de diciembre de 2026 — Capacitor 9, Ionic 9 y logs con versión/commit

- Se promovió la cadena completa por PRs manuales: #72 a #76 a Integration,
  #78 Integration → Laboratory y #79 Laboratory → main. Jenkins Integration
  #37, Laboratory #5 y main #26 terminaron en **SUCCESS** y producción quedó
  desplegada en `43c18b7`.
- **Capacitor 9** (PR #73): `@capacitor/core/cli/android` 9.2.0, plugins
  oficiales 9.x y `@capacitor-community/sqlite` 9.0.0. En Android subieron
  `compileSdk`/`targetSdk` a 37 (Android 17), `minSdk` a 26, AGP a 9.4.1,
  Gradle a 9.8.2 y google-services a 4.5.0; `MainActivity` habilita
  edge-to-edge, R8 quedó activo en release y se eliminó el módulo Cordova.
  `@aparajita/capacitor-secure-storage` sigue en 8.0.1 (no hay versión 9)
  y fue validado en el dispositivo.
- **Ionic 9** (PR #77): Ionic 9 eliminó `IonicModule` y el punto de entrada
  `/standalone`. Se creó `src/app/ionic.imports.ts` con `IONIC_COMPONENTS`
  (los 19 componentes que usa la app) y las 12 páginas lo usan en sus
  `imports`; `app.component`, su spec y `main.ts` importan desde
  `@ionic/angular`. Ionic 9.1.1 y toolkit 13.
- **Logs** (PRs #75 y #76): interruptor «Eco de depuración en consola» en
  Configuración (reenvía debug/info a la consola nativa sin duplicar
  entradas y persiste la preferencia); `scripts/generate-build-info.mjs`
  genera `src/environments/build-info.ts` con versión, commit y rama antes
  de build/test/lint/start, y la cabecera TXT y la metadata JSON del log los
  incluyen. El Jenkinsfile pasa `GIT_COMMIT`/`GIT_BRANCH` como build-args al
  `docker build`, así que la web también muestra el commit real.
- **Herramienta** (PR #74): `scripts/run-with-answers.mjs` ejecuta comandos
  interactivos respondiendo prompts por tiempo o por texto de salida.
- **Dependencias** (#72 y #76): Angular 22.3.4, CLI/build 22.3.2, ionicons
  8.1.1, toolkit 12.3.0, Playwright 1.66.1. Quedan bloqueadas por peers del
  ecosistema: ESLint 10 (angular-eslint/typescript-eslint exigen 9),
  Vitest 5 (`@angular/build` 22 fija 4), TypeScript 7 y zone.js 0.16 (los
  fija Angular).
- Validación: **188 pruebas** en verde, cobertura de líneas 90.93 %,
  Quality Gate OK. En el dispositivo (web y APK) el log exportado mostró
  **0 errores**: login/registro con almacenamiento seguro, módulos, cola
  offline y sincronización (simulation, survey y certificate con HTTP 201),
  certificado PDF y la cabecera con commit real.
- SonarQube presentó cortes transitorios durante varios análisis; la
  pipeline esperó su recuperación, reintentó y terminó con el análisis
  cargado y el servidor apagado al final.

## Actualización 15 de diciembre de 2026 — Angular 22 en producción

- Se actualizó el proyecto a Angular 22.3.3, CLI 22.3.1, @angular-eslint
  22.8.0 y TypeScript 6.0.3 (PR #48). Un PR posterior migró la
  configuración de ESLint al formato flat y pasó el config de Vitest a
  `.mts` (PR #49).
- `npm audit` quedó en **0 vulnerabilidades** (antes 5 moderadas y 1 alta).
- La cadena completa se desplegó en verde: Integration #11, Laboratory #3
  y main #24, con un solo ambiente web activo en cada paso y el Quality
  Gate informativo (salió `ERROR` sin bloquear).
- Producción sirve `ova-nequi:main-e39086f…` con HTTP 200.

## Actualización 14 de diciembre de 2026 — Laboratory y producción desplegados

- Se creó el trabajo `OVA-Nequi-Laboratory` y su build #1 desplegó
  Laboratory (`ee5bc7a`, SUCCESS), deteniendo Integration.
- El build #22 de `OVA-Nequi-Pipeline` desplegó `main` en producción
  (`0050d8c`, SUCCESS), deteniendo Laboratory; `http://localhost:8080`
  respondió HTTP 200.
- El Quality Gate de main resultó `ERROR` sin bloquear el despliegue:
  confirma que es informativo.
- La promoción entre ambientes fue manual mediante PR (#43
  `Integration` → `Laboratory` y #44 `Laboratory` → `main`).
- Se aplicaron parches de dependencias y un override de `tar` 8.1.8 que
  eliminó la vulnerabilidad alta; quedan 5 moderadas de `css-what` hasta
  una actualización mayor de Angular.

## Actualización 14 de diciembre de 2026 — ciclo automático de SonarQube y despliegue de Integration

- Jenkins controla el ciclo de vida de SonarQube local: lo enciende al
  inicio, lo apaga tras exportar los reportes y verifica al final de la
  pipeline que quede apagado. Se corrigió el `post.always` anterior, que
  volvía a encenderlo.
- Se añadió un bloqueo compartido entre trabajos de Jenkins
  (`sonarqube-lock.ps1`) con identidad del build, espera acotada y
  recuperación de bloqueos abandonados.
- La exportación de hallazgos, métricas y Quality Gate se publica por
  ejecución en `OVA NEQUI\SonarQube-Reportes\<fecha>_<rama>_<commit>`,
  sin sobrescribir reportes anteriores, con el token de Jenkins
  Credentials.
- Las consultas de la API al exportar usan 60 s y tres intentos, después
  de que un timeout de 20 s hiciera fallar el build #3.
- El despliegue local verifica que `ova-nequi-app` quede detenido cuando
  la rama no es `main`.
- Build #4 de `OVA-Nequi-Integration`: **SUCCESS** completo (encender →
  analizar → exportar → apagar → Docker → desplegar Integration →
  HTTP 200), con `main` detenido.
- Se documentó la limitación temporal de Supabase compartida en
  [`29-temporary-shared-supabase-database.md`](./29-temporary-shared-supabase-database.md).
- Se corrigieron dos vulnerabilidades `typescript:S2245` en
  `logging.service.ts` usando `crypto.randomUUID()`.

## Actualización 6 de diciembre de 2026 — privacidad en el registro

- Se eliminaron los mensajes de depuración que imprimían el correo durante el
  registro.
- Los errores de registro ahora se registran sin detalles internos y muestran
  un mensaje de recuperación al usuario, sin dirigirlo a la consola.
- Se añadieron pruebas para el registro exitoso y el manejo seguro de errores.

## Actualización 5 de diciembre de 2026 — informe CI y entrega individual

- Se contrastó la consigna y la guía de Travis con la configuración Jenkins,
  Docker y la documentación de estado del repositorio.
- Se documentó que Travis no está configurado y que CloudBees CodeShip llegó
  al fin de vida en enero de 2026; no se afirmó una integración no ejecutada.
- Se justificó GitHub Actions como reemplazo de CodeShip por su fin de vida y
  por su gratuidad en runners estándar para repositorios públicos; se verificó
  que Travis sigue soportado, pero sus planes regulares son pagos.
- Se añadieron [`27-ci-platform-integration-report.md`](./27-ci-platform-integration-report.md)
  y su versión Word, con el plan, evidencias, diagnóstico, checklist y
  campos para completar la responsabilidad y opinión personal reales.
- Se adaptaron la responsabilidad, opinión y sustentación del informe a una
  entrega individual, sin inventar tareas u opiniones personales.
- Se añadió `.github/workflows/ci.yml` para ejecutar lint, pruebas, build
  Angular, validación Compose, build Docker y smoke test. La ejecución alojada
  pasó en las ramas `feature/entrega-semana5-jenkins` y
  `entrega-integracion-continua` (runs 47579271233 y 47580627707). Las
  limitaciones de validación local están documentadas en el informe.

## Actualización 5 de diciembre de 2026 — CI y sincronización documental

- Se configuró Jenkins para ejecutar CI con polling SCM cada cinco minutos y
  análisis SonarQube. La validación del scanner y del polling queda pendiente
  de una ejecución posterior.
- La ejecución Jenkins #8 previa a SonarQube confirmó lint, 17/17 pruebas,
  cobertura, build Angular y build Docker.
- El webhook de GitHub sigue pendiente hasta disponer de una URL HTTPS
  accesible. Publicación en registry y despliegue automatizado (CD) no están
  implementados.
- Se alineó la documentación con la sincronización Supabase REST, el
  almacenamiento seguro nativo y el estado actual de PWA.

## Actualización 14 de noviembre de 2026 — propuesta de contenido 3D

Se documentó una iniciativa futura para incorporar modelos educativos creados
en Blender. La propuesta contempla exportación `.glb`/`.gltf`, visor con
Three.js o Babylon.js, carga diferida, compatibilidad Offline First y
alternativas textuales/2D para accesibilidad.

La iniciativa no modifica el código actual ni introduce dependencias. Blender y
las librerías recomendadas pueden utilizarse sin costo obligatorio; el impacto
esperado es de rendimiento, tamaño, memoria, batería y pruebas adicionales.

## Actualización 14 de noviembre de 2026

Se completó la corrección de la auditoría avanzada de accesibilidad:

- Se eliminaron landmarks `main` duplicados entre el shell global y las páginas.
- El botón de salida conserva un nombre accesible coincidente con el texto
  visible y su icono decorativo no se anuncia al lector de pantalla.
- Se ajustaron los colores de enlaces y salida para cumplir contraste WCAG AA.
- axe-core 4.10.2 ejecutado en el navegador integrado terminó con cero
  violaciones en los criterios auditados.
- Se repitieron tests, lint, build y Docker: 17/17 tests, lint correcto, build
  correcto y login con HTTP 200.

Estos cambios están pendientes de aprobación para publicarse en la rama remota.

## Actualización 14 de noviembre de 2026 — observabilidad

Se completó el sistema gratuito de diagnóstico y observabilidad local:

- Logger centralizado con captura global de errores Angular, navegador,
  promesas rechazadas y errores HTTP.
- Persistencia local limitada a 200 registros, sanitización de datos sensibles,
  exportación manual y limpieza desde Configuración.
- Logs de Nginx enviados a stdout/stderr.
- Rotación Docker `json-file` configurada en 10 MB por archivo y 3 archivos por
  contenedor.
- Tests, lint, build y Docker validados; 17/17 tests exitosos y endpoints
  principales con HTTP 200.

La documentación de estado vigente se encuentra en
[`26-current-state-baseline.md`](./26-current-state-baseline.md).

## Actualización 13 de noviembre de 2026

Se consolidó la línea base técnica en
[`26-current-state-baseline.md`](./26-current-state-baseline.md). Se
documentaron como implementados y verificados:

- Tests unitarios, lint, build web y build Android.
- Registro, login, logout y protección de rutas.
- Aislamiento de progreso entre usuarios.
- Cola offline y conectividad nativa Android.
- Secure Storage con Keychain/Keystore.
- PWA habilitada en producción.
- Integración Supabase REST con proyecto gratuito configurado y validado.

Se añadió [`supabase/schema.sql`](../supabase/schema.sql), incluyendo permisos
SQL para los roles de inserción, y se actualizaron las instrucciones
reproducibles de prueba. Se validaron encuestas, simulaciones y certificados
online/offline. También se corrigieron duplicados mediante bloqueo de botones,
guardados protegidos y sincronización serializada. La autenticación remota,
autorización basada en identidad, idempotencia persistente, E2E y firma release
permanecen como trabajo futuro.



## Introducción



Este documento registra la evolución histórica del proyecto OVA Nequi desde su creación hasta la auditoría técnica completa realizada durante la rama:



```text

feature/entrega-semana3-docker

```



Su propósito es permitir comprender:



- Decisiones tomadas.

- Cambios implementados.

- Evolución de arquitectura.

- Incorporación de nuevas funcionalidades.

- Deuda técnica pendiente.



---



# Fase 0



## Proyecto Inicial



### Estado



Aplicación Ionic básica generada desde plantilla estándar.



### Tecnologías Iniciales



```text

Angular

Ionic

Capacitor

```



### Identificadores Iniciales



```text

io.ionic.starter

```



---



# Fase 1



## Construcción Académica Inicial



### Objetivo



Crear una plataforma educativa basada en Nequi.



---



## Implementaciones



### Login



Primer sistema de autenticación local.



---



### Registro



Primer flujo de usuarios.



---



### Home



Creación del dashboard principal.



---



### Rutas Angular



Configuración inicial mediante:



```text

app.routes.ts

```



---



# Fase 2



## Módulos Educativos



### Objetivo



Transformar la aplicación en un OVA.



---



## Módulo Enviar Dinero



Implementado:



- Guía educativa.

- Evaluación.

- Puntaje.

- Persistencia.



---



## Módulo Recibir Pagos



Implementado:



- Actividad Drag & Drop.

- Historial.

- Evaluación.



---



## Módulo Pagar Servicios



Implementado:



- Crucigrama.

- Sopa de letras.

- Sistema de puntuación.



---



# Fase 3



## Persistencia Local



### Objetivo



Permitir continuidad de uso.



---



## StorageService



Creación de:



```text

StorageService

```



como núcleo de persistencia.



---



## LocalStorage



Soporte para entorno Web.



---



## SQLite



Integración mediante:



```text

@capacitor-community/sqlite

```



---



# Fase 4



## Android



### Objetivo



Convertir OVA Nequi en aplicación móvil.



---



## Capacitor



Integración Android.



---



## MainActivity



Creación de:



```text

BridgeActivity

```



---



## Android Build



Configuración:



```text

minSdkVersion 24

compileSdkVersion 36

targetSdkVersion 36

```



---



# Fase 5



## Progreso Académico



### Objetivo



Medir el aprendizaje.



---



## UserProgressMap



Implementado.



---



## Progreso por módulo



Implementado:



```text

sendMoney

receivePayments

payServices

simulation

survey

certificate

```



---



## Progreso Global



Implementado.



---



# Fase 6



## Seguridad



### Objetivo



Eliminar almacenamiento inseguro.



---



## PBKDF2



Implementado.



---



## SHA-256



Implementado.



---



## Salt Aleatorio



Implementado.



---



## Migración Legacy



Implementada.



Usuarios antiguos pueden migrarse automáticamente.



---



## Expiración de Sesión



Implementada.



Duración:



```text

24 horas

```



---



# Fase 7



## Offline First



### Objetivo



Permitir funcionamiento sin Internet.



---



## NetworkService



Creado.



---



## Offline Queue



Implementada.



```text

pendingSyncQueue

```



---



## Sincronización



Implementada mediante:



```text

flushPendingSyncQueue()

```



---



## Operaciones soportadas



```text

survey

simulation

certificate

```



---



# Fase 8



## Certificados PDF



### Objetivo



Generar evidencia de aprendizaje.



---



## jsPDF



Integrado.



---



## Filesystem Android



Integrado.



---



## Impresión



Soporte añadido.



---



## Vista previa



Implementada.



---



# Fase 9



## Configuración de Usuario



### Objetivo



Mejorar accesibilidad.



---



## Modo Oscuro



Implementado.



---



## Tamaño de Texto



Implementado.



---



## Persistencia por Usuario



Implementada.



---



# Fase 10



## Dockerización



### Objetivo



Portabilidad y despliegue.



---



## Dockerfile



Implementación Multi Stage.



---



## Docker Compose



Implementado.



---



## Nginx



Configurado para SPA Routing.



---



## Exposición



```text

8080

```



---



# Fase 11



## PWA



### Componentes Implementados



- Manifest.

- Iconos.

- Service Worker.

- NGSW Config.



---



### Estado



Parcialmente configurada.



---



# Fase 12



## Testing



### Jasmine



Implementado.



---



### Karma



Implementado.



---



### Angular TestBed



Implementado.



---



### Estado



Pruebas básicas.



No existen pruebas funcionales completas.



---



# Fase 13



## Auditoría Técnica Completa



### Rama



```text

feature/entrega-semana3-docker

```



---



### Alcance



Auditoría de:



- Angular.

- Ionic.

- Capacitor.

- Android.

- Docker.

- Servicios.

- Persistencia.

- Seguridad.

- Assets.

- Testing.

- Documentación.



---



### Documentación Generada



#### Executive Summary



```text

01-executive-summary.md

```



---



#### Arquitectura



```text

04-system-architecture.md

```



---



#### Inventario



```text

05-repository-inventory.md

```



---



#### Frontend



```text

06-frontend-architecture.md

```



---



#### Servicios



```text

07-services-architecture.md

```



---



#### Persistencia



```text

08-storage-and-database.md

```



---



#### Offline First



```text

09-offline-first-strategy.md

```



---



#### Seguridad



```text

10-security-architecture.md

```



---



#### Módulos



```text

11-modules-detailed.md

```



---



#### Flujos



```text

12-user-flows.md

```



---



#### PWA



```text

13-pwa-architecture.md

```



---



#### Android



```text

14-android-platform.md

```



---



#### Docker



```text

15-docker-deployment.md

```



---



#### Testing



```text

16-testing-strategy.md

```



---



#### Deuda Técnica



```text

17-known-issues-and-tech-debt.md

```



---



#### Roadmap



```text

18-roadmap.md

```



---



# Hallazgos Relevantes



## Backend



Pendiente implementación.



---



## Secure Storage



Preparado pero no instalado.



---



## PWA



Parcial.



---



## Jenkins



No implementado.



---



## SonarQube



No implementado.



---



# Estado Actual



## Componentes Completos



✅ Autenticación



✅ Módulos educativos



✅ Simulación



✅ Encuesta



✅ Progreso



✅ Certificados



✅ Android



✅ Docker



✅ Offline First



✅ Seguridad básica



---



## Componentes Pendientes



⚠️ Backend



⚠️ Secure Storage



⚠️ PWA completa



⚠️ CI/CD



⚠️ E2E



---



# Conclusión



OVA Nequi evolucionó desde una aplicación Ionic básica hacia una plataforma educativa financiera con soporte Android, persistencia avanzada, funcionamiento Offline First, progreso académico y generación de certificados.



La auditoría realizada permitió documentar completamente la solución, proporcionando una base sólida para futuras mejoras, mantenimiento y evolución técnica del proyecto.
