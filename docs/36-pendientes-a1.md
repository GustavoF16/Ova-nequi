# 36 - A1 (Supabase Auth): pendientes y próximos pasos

> **Estado:** 29/12/2026. Lista detallada para retomar en otra rama temporal.
> Diseño de referencia: `diseno-a1-supabase-auth-v10.md`.
> Integration está desplegado con `5c1fbce` (merge del PR #119, 29/12/2026 02:59 UTC;
> Jenkins #63 `SUCCESS`).
> **31/12/2026:** la Fase 2 ya está promovida a `Integration` y desplegada
> (PRs #121, #122 y #124; pipeline completo verde en GitHub Actions: CI,
> APK, Deploy y SonarQube Local). Las notas de esta sección sobre
> `feat/a1-fase2` describen su desarrollo y se conservan como registro.

## Fase 2 implementada en `feat/a1-fase2` (29/12/2026)

| Item | Implementación | Commit |
|---|---|---|
| 4. Módulo compartido `e2e-auth-steps.mjs` | `ejecutarNegativasRls`, `ejecutarLecturaPropia`, `resumirEscriturasA1` + catálogo con cobertura; importado por web y APK; 12 pruebas | `303a0d3` |
| 6. SELECT por usuario (T16) | `supabase/schema.sql`: `grant select` + políticas `Users select own …` (`using (auth.uid() = user_id)`); el E2E verifica que A y B solo leen sus filas | `184c493` |
| 5. Recuperación de contraseña (A4) | `/recuperar` (`RecuperarPage`), enlace en login, `resetPasswordForEmail`, `updateUser` + hash local (`actualizarPasswordLocalTrasRecuperacion`), cierre de sesión; SMTP se configura en Supabase Dashboard (externo) | `f3d0a49` |
| 7. CAPTCHA opcional | `src/app/utils/captcha.ts` (`window.__OVA_CAPTCHA_TOKEN__`) → `options.captchaToken` en signUp/signIn/reset; sin token, comportamiento idéntico | `5da9ef7` |
| 1 y 2. E2E W7–W12 + W18 (C2) | `scripts/e2e-auth-password.mjs`: **ejecutado OK (7/7)** en Integration; W8 DESCONOCIDO, W10 probe→IDLE, W7 P→P2 + login, W7b restauración, W9/W18 estados tras F5, W11 RESTRINGIDO | `7a47672` |
| 3. Suite APK ampliada | C2 en dispositivo, cambio de contraseña/probe en dispositivo, reboot completo opcional (`E2E_APK_REBOOT=1`), modo avión real, logcat sin fatales, W6; **52 checks** (51 sin reboot opcional) | `f5bcbec` |
| Mejora previa | Cherry-pick de `1e9cc14` (robustez de los E2E offline/APK y resultados de validación) | `7781075` |

Validación local: **131 pruebas de scripts + 375 de Angular = 506**, lint limpio.
`e2e-auth-password.mjs` ejecutado OK contra Integration (7/7, `RESULTADO: OK`; evidencias
`%TEMP%\ova-nequi-e2e-password-2026-12-29T11-53-59-076Z`; contraseña E2E restaurada).
Pendientes de ejecutar: web (46 checks), offline (5) y APK (52) — requieren aplicar antes la
migración SELECT en Integration y actualizar la APK al commit con los cambios.

## 0. Estado actual (resumen)

- **Integration (`8082`, proyecto `veuiarvqulhtufdedbay`):** desplegado con
  `5c1fbce` (merge del PR #119; Jenkins #63 `SUCCESS`).
  Incluye C1 en dos etapas, E2E web/APK A1, `schema.sql` con el SQL 6.1 ampliado y
  la corrección del gateway.
  La Fase 2 ya está desplegada en Integration (31/12/2026, pipeline en GitHub Actions).
- **Base de datos Integration:** SQL 6.1 **ampliado** aplicado y verificado
  (G2, 28/12/2026):
  - 3 políticas `Users insert own surveys|simulations|certificates` con
    `(auth.uid() = user_id)`, 0 anónimas.
  - `anon` sin privilegios sobre las 3 tablas; `authenticated` solo `INSERT`
    (y `SELECT` de filas propias tras aplicar la migración SELECT de Fase 2).
  - RLS `true` en las 3 tablas; `user_id uuid` en las 3 tablas.
  - `supabase/schema.sql` **ya está alineado** con esa migración (bloque
    `begin; … commit;`) e incluye ya las políticas `Users select own …` +
    `grant select` de Fase 2 (pendientes de ejecutar en Integration).
- **Cuentas Gmail E2E (confirmadas):**
  - `ovanequi.integration.e2e@gmail.com` (UID `6f576503-32bd-4f56-ac3f-0a1d3bce2127`)
  - `ovanequi.integration.e2e+usuario2@gmail.com` (UID `beb7d018-b8fd-4997-8964-9cfffeb005d`)
- **Validado en Integration:** C1 Etapas A y B, E2E web (44/44), E2E APK
  teléfono (44/44) y emulador (44/44).
- **Pruebas locales:** 131 de scripts + 375 de Angular = **506**; lint limpio;
  simulación C1 (7 escenarios × 10 casos) OK.

## Resultados de la validación tras desplegar `5c1fbce` (29/12/2026)

- Limpieza previa ejecutada por el usuario: `surveys` 11 · `simulations` 16 ·
  `certificates` 8 → **0/0/0**; los 2 usuarios Auth siguen confirmados.
- `scripts/e2e-auth-offline.mjs` (5 checks: W1/W2, W13, W3/W4, W18 parcial,
  W13b): **RESULTADO: OK**. Evidencias:
  `%TEMP%\ova-nequi-e2e-offline-2026-12-29T04-38-07-346Z`.
  - Ajustes hechos durante la validación: esperar el precacheado completo del
    Service Worker (`ngsw.json` → grupo `app`, 37 URLs) antes de pasar a offline;
    definir `testCedula`; clasificar como esperadas las respuestas HTTP recibidas
    durante la fase offline simulada (el proxy responde 504).
- `scripts/e2e-web-smoke.mjs` (45 checks): **RESULTADO: OK**. Evidencias:
  `%TEMP%\ova-nequi-e2e-2026-12-29T04-38-46-110Z`. Incluye `A1/W6` y
  `SELECT autenticado HTTP 403` en las negativas RLS.
- `scripts/e2e-apk-smoke.mjs` en **TECNO KN8** (47 checks): **46/47**. Único fallo:
  `Sesión expirada (24 h): se cierra y se pide login :: Timeout esperando: toast
  de sesión expirada` (el toast dura 2 s y el script empezaba a observarlo después
  de la navegación). Se ajustó el script para observarlo en paralelo con la
  recarga/navegación (`Promise.all`) sin quitar aserciones. El teléfono quedó
  bloqueado (PIN) y falta re-ejecutar.
- `scripts/e2e-apk-smoke.mjs` en **emulador Pixel_6**: no completado por recursos
  del host (el selector nativo `documentsui` se quedó colgado en un intento;
  timeouts lentos tras un reinicio del servidor en otro). El 28/12 la versión de
  44 checks pasó 44/44 en el emulador.
- Filas creadas en Integration durante estas corridas (sin borrar): **29**
  (`surveys` 11 · `simulations` 13 · `certificates` 5). Los 2 usuarios Auth no
  cambiaron.

## 1. Primero al desplegar en Integration

> Docker estaba detenido al cerrar esta etapa. Encenderlo (un solo
> ambiente a la vez) y confirmar que Integration está arriba en 8082.

- [ ] Confirmar que `deploy.yml` desplegó el merge del PR en 8082
      (`docker ps` → `ova-nequi-integration`, `http://integration.localhost:8082/login`).
- [ ] Paso 0 (K1–K5) sobre Integration:
      `node scripts/e2e-check-projects.mjs --project Integration`
- [ ] **E2E web con los checks nuevos (45 checks)** — aún no ejecutados:
      ```powershell
      cd Ova-nequi
      $secure = Read-Host -AsSecureString "Contraseña E2E de Integration"
      $env:OVA_E2E_PASSWORD_INTEGRATION = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
      $env:E2E_ENVIRONMENT = 'Integration'
      node scripts/e2e-web-smoke.mjs
      ```
      Novedades respecto a la corrida 44/44: check explícito `A1/W6` (cambio de
      usuario con `auth: sesion-anterior-cerrada`) y SELECT autenticado rechazado
      en las negativas RLS.
- [ ] **E2E offline/pre-vinculación (5 checks)** — nuevo script, aún no ejecutado:
      ```powershell
      $env:E2E_ENVIRONMENT = 'Integration'
      $env:OVA_E2E_PASSWORD_INTEGRATION = <contraseña vigente>
      node scripts/e2e-auth-offline.mjs
      ```
      Cubre W1/W2 (registro y login offline → cola con dueño original y perfil
      `PENDIENTE`), W13 (logout sin red), W3/W4 (login online → `VINCULADA` +
      vaciado R2 con JWT propio y `user_id = sub`), W18 parcial (F5) y W13b.
- [ ] **E2E APK en teléfono TECNO KN8 (47 checks)** — la APK del commit fusionado
      se descarga del artefacto de GitHub Actions (`ova-nequi-debug-apk-integration-<sha>`);
      si el `versionCode` es menor que la instalada (995 local), usar `adb install -r -d`.
      ```powershell
      $env:OVA_E2E_PASSWORD_INTEGRATION = <contraseña vigente>
      powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-e2e-apk.ps1 -Serial 171961563R003168 -Package io.github.gustavof16.ovanequi.integration
      ```
      Novedades: W6, force-stop/relanzamiento, logcat sin `FATAL EXCEPTION`,
      SELECT autenticado rechazado.
- [ ] **E2E APK en emulador Pixel_6 (47 checks)** — mismo comando con
      `-Serial emulator-5554` (si el emulador está colgado, relanzar el AVD;
      desbloquear la pantalla).
- [ ] Confirmar SonarQube apagado al final del pipeline.

## 2. Datos de prueba y limpieza (manual, con autorización)

- **Integration tiene actualmente** (no se ha borrado nada):
  - **35 filas** en las tablas: `surveys` 11 · `simulations` 16 · `certificates` 8
    (corrida web fallida 8, web OK 9, teléfono 9, emulador 9).
  - **2 usuarios Auth** (los dos E2E de arriba), en Authentication → Users.
- **No borrar** los usuarios Auth si se quiere volver a ejecutar el E2E (ambos
  deben existir y estar confirmados).
- **Limpieza de filas E2E HECHA (31/12/2026)** con
  `supabase/limpieza-filas-e2e.sql` (SQL Editor del Dashboard): el conteo
  previo dio **0** filas `e2e.*@example.com` (las cifras del hallazgo F
  venían de los `resumen.json` locales, no de la base) y **36** filas con
  correo Gmail E2E (13 surveys + 16 simulations + 7 certificates, ninguna
  con correo real) → borradas con el bloque 3b; conteo final **0/0/0** en
  las tres tablas. **Las cuentas Auth E2E se conservan en Integration**
  (infraestructura activa de los E2E en desarrollo; decisión del usuario:
  se eliminarán en producción). Los suites vuelven a insertar filas en cada
  corrida: la limpieza es un mantenimiento periódico, no única.
- Registro local: `evidencias/e2e-auth-users-pending-cleanup.json` (contiene la
  cuenta principal y la histórica; el alias está en
  `evidencias/e2e-web-preparacion-usuario2-2026-12-28.md`).
- Archivos en dispositivos (opcional): `/sdcard/Download/certificado-nequi*.pdf`
  y `/sdcard/Documents/OVA-Nequi/*` en teléfono y emulador.

## 3. Laboratory y main (promoción G5 — no iniciado)

**Estrategia acordada (31/12/2026): estrictamente paso a paso.** Primero dejar
Integration **estable y 100 % funcional**; solo entonces se replica TODO lo
aprobado en Integration en Laboratory; con Laboratory estable se avanza a main.
Y una brecha clave: **las políticas/roles del esquema aplicados en la base de
datos de Integration todavía NO están en Laboratory ni main** — el SQL 6.1
ampliado de `supabase/schema.sql` (paso 2 de abajo) debe ejecutarse en cada
proyecto ANTES de promover código allí.

Por cada ambiente, con su propio pre-check y aprobación G2:
1. Pre-check C3 (diseño §6.0) y revisión de roles/permisos.
2. Aprobación G2 → ejecutar el SQL 6.1 ampliado de `supabase/schema.sql`
   (proyecto por proyecto) → post-check.
3. C1 Etapa A con la cuenta del ambiente (confirmar el correo en su Gmail) →
   C1 Etapa B.
4. Preparar alias `+usuario2` (`--preparar-segundo-usuario`) y confirmar su correo.
5. E2E web, APK teléfono y emulador con la cuenta del ambiente.
6. Limpieza manual.

Cuentas ya creadas:
- Laboratory: `ovanequi.laboratory.e2e@gmail.com`
- main: `ovanequi.main.production.e2e@gmail.com`

## 4. Cobertura de pruebas

Ver el catálogo con `cobertura` por escenario en `scripts/e2e-auth-steps.mjs`.

- **W1–W4, W13, W18 parcial (offline/pre-vinculación)**: automatizado en
  `scripts/e2e-auth-offline.mjs` (ejecutado OK el 29/12: 5/5).
- **W7–W12 + W18 (C2 tras F5)**: automatizado en `scripts/e2e-auth-password.mjs`
  (ejecutado OK el 29/12: 7/7). Incluye W8 (timeout → `DESCONOCIDO`), W10
  (`probe()` → reconciliación → `IDLE`), W7 (P→P2 + login), W7b (restauración
  P2→P), W9/W18 (estados C2 tras F5) y W11 (`RESTRINGIDO` sin sesión remota).
  El contexto de ese script bloquea el Service Worker (`serviceWorkers: 'block'`)
  para que `page.route` intercepte `PUT /auth/v1/user` en W8.
- **W5, W6, W14, W15, W19, W20 y T16**: automatizado en `e2e-web-smoke.mjs` (46
  checks) y `e2e-apk-smoke.mjs` (52 checks).
- **Suite APK ampliada**: C2 en dispositivo (SecureStorage), cambio de contraseña/probe
  en dispositivo con restauración, reboot completo opcional (`E2E_APK_REBOOT=1`),
  modo avión real (`adb cmd connectivity airplane-mode`), logcat sin fatales.
- **A-T14** y **Suite M**: checklist manual (`docs/35`).
- **HTTP 429 real**: no se provoca a propósito (solo documentado). La 1.ª corrida
  de C1 observó `over_email_send_rate_limit`; la lógica 429/rate-limit está
  cubierta por unitarias y simulación.

## 5. Decisiones vigentes y avisos

- **Confirm email ON en Integration** (el diseño v10 D4 asumía OFF): no se
  desactiva; C1 va en dos etapas (`--etapa A` registro, `--etapa B`
  autenticación).
- **Contraseña E2E:** se suministra por `OVA_E2E_PASSWORD_<AMBIENTE>`, nunca en
  Git/logs/evidencias. **Rotada el 31/12/2026 (B1):** ya no existe ninguna
  contraseña en el código — la captura C1 la resuelve del entorno y deriva la
  temporal/errónea con PBKDF2 (`derivarContrasenasCaptura`), y la Etapa B la
  restaura tras cada cambio (más auto-recuperación si una corrida quedó
  interrumpida). Valor vigente solo en `~/.config/ova-e2e-credentials.env`
  (permisos 600) de cada máquina; Laboratory y main tienen contraseñas
  distintas (no expuestas).
- **Login no espera a Supabase (D6):** los scripts usan
  `esperarVinculacionRemota`; si la contraseña no es la vigente, el login local
  funciona pero no se sincroniza nada (la cola espera).
- **Corrección `SupabaseAuthGateway.signUp`** (usuario ofuscado → `user_already_exists`
  → `RESTRINGIDO`): incluida en el PR; requiere redeploy de Integration para estar
  viva (el E2E pasa igual porque el login corrige el vínculo transitorio).
- **Límites de Supabase:** no reintentar automáticamente ante 429 /
  `over_email_send_rate_limit`; esperar y revisar Authentication → Rate Limits.
- **Un solo ambiente encendido a la vez** (8080 main / 8082 Integration /
  8083 Laboratory).
- **No usar `--preparar-segundo-usuario` si el alias ya está confirmado:** con
  Confirm email ON y cuenta existente devuelve usuario ofuscado y no revela la
  confirmación (verificar con SQL en `auth.users`).

## 6. Comandos rápidos de referencia

```powershell
cd Ova-nequi

# Pruebas locales y simulación
npm test
npx ng lint
node scripts/simulate-auth-probe.mjs

# Paso 0 (solo lectura)
node scripts/e2e-check-projects.mjs --project Integration

# C1 (dos etapas)
node scripts/auth-probe-capture.mjs --project Integration --etapa A --run
node scripts/auth-probe-capture.mjs --project Integration --etapa B --run

# E2E web, offline y APK (requieren OVA_E2E_PASSWORD_INTEGRATION vigente)
node scripts/e2e-web-smoke.mjs
node scripts/e2e-auth-offline.mjs
node scripts/e2e-auth-password.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-e2e-apk.ps1 -Serial <serial> -Package io.github.gustavof16.ovanequi.integration
```

## 7. Configuración externa pendiente en Supabase Dashboard (no está en el repo)

### SMTP gratuito para recuperación de contraseña (A4)

> **Hecho el 31/12/2026 (Integration):** SMTP configurado en Supabase con
> Brevo, Redirect URL `http://integration.localhost:8082/recuperar` y
> template «Reset password» con `{{ .ConfirmationURL }}`. Recuperación
> validada de punta a punta: correo recibido, el enlace abrió `/recuperar`
> con la sesión de recuperación, contraseña restablecida y login con la
> nueva contraseña verificado (HTTP 200). La contraseña E2E nueva quedó
> solo en `~/.config/ova-e2e-credentials.env` (600; nunca en el repo).
> Esto cubre el test C2 de Brevo en Integration.

1. Supabase → proyecto → **Project Settings → Authentication → SMTP Settings** →
   activar **Custom SMTP** (p. ej. Resend: host `smtp.resend.com`, puerto `465`/
   `587`, usuario `resend`, contraseña = API key, remitente verificado).
   La API key del SMTP **no** se guarda en este repo.
2. **Authentication → URL Configuration**: añadir la URL de la app del ambiente
   (p. ej. `http://integration.localhost:8082/recuperar`) en **Redirect URLs**.
3. **Authentication → Email Templates → Reset password**: conservar el enlace
   `{{ .ConfirmationURL }}` (redirige a `/recuperar` con la sesión de recuperación).
4. Mantener **Confirm email ON**.
5. Probar manualmente desde el login con «¿Olvidaste tu contraseña?» y el correo de la cuenta E2E.

### CAPTCHA opcional (solo si aparece spam)
1. Supabase → **Authentication → Attack Protection** → activar **CAPTCHA**
   (hCaptcha o Cloudflare Turnstile) e introducir la **Secret Key** en Supabase.
2. En el frontend, el widget debe publicar el token en
   `window.__OVA_CAPTCHA_TOKEN__` antes de enviar el formulario; el gateway lo
   reenvía como `options.captchaToken` en `signUp`, `signInWithPassword` y
   `resetPasswordForEmail`, y el signUp/2.0 se verifica en el servidor de Supabase.
3. Sin token configurado, el comportamiento actual no cambia (no hay CAPTCHA por ahora).

### Límite HTTP 429 (solo documentación)
No se provoca a propósito. Supabase → Authentication → **Rate Limits** muestra los límites
configurados; la lógica de la app para `429` / `over_request_rate_limit` / 
`over_email_send_rate_limit` está cubierta por pruebas unitarias y la simulación C1.
