# 36 - A1 (Supabase Auth): pendientes y próximos pasos

> **Estado:** 28/12/2026. Lista detallada para retomar en otra rama temporal
> cuando los cambios estén desplegados en Integration.
> Diseño de referencia: `diseno-a1-supabase-auth-v10.md`.
> Rama temporal: `feat/supabase-auth` (`origin/feat/supabase-auth` en `6f083ac`),
> PR hacia `Integration` abierto (el merge lo hace el usuario).

## 0. Estado actual (resumen)

- **Commits nuevos en la rama temporal (aún no en Integration):**
  - `1b7f0f6` feat(auth): A1 validado en Integration (C1 en dos etapas y E2E
    web/APK con JWT) y documentación actualizada
  - `cba582c` test(e2e): amplía cobertura A1 (W1-W4, W6, W13, W18, SELECT,
    force-stop, logcat)
  - `6f083ac` docs(auth): documenta decisión de contraseña E2E y validación de
    email existente
- **Integration (`8082`, proyecto `veuiarvqulhtufdedbay`):** desplegado en
  `40aac51` (PR #118). Los 3 commits nuevos NO están desplegados hasta que se
  fusione el PR y se ejecute Jenkins.
- **Base de datos Integration:** SQL 6.1 **ampliado** aplicado y verificado
  (G2, 28/12/2026):
  - 3 políticas `Users insert own surveys|simulations|certificates` con
    `(auth.uid() = user_id)`, 0 anónimas.
  - `anon` sin privilegios sobre las 3 tablas; `authenticated` solo `INSERT`.
  - RLS `true` en las 3 tablas; `user_id uuid` en las 3 tablas.
  - `supabase/schema.sql` **ya está alineado** con esa migración (bloque
    `begin; … commit;`).
- **Cuentas Gmail E2E (confirmadas):**
  - `ovanequi.integration.e2e@gmail.com` (UID `6f576503-32bd-4f56-ac3f-0a1d3bce2127`)
  - `ovanequi.integration.e2e+usuario2@gmail.com` (UID `beb7d018-b8fd-4997-8964-9cfffeb005d`)
- **Validado en Integration:** C1 Etapas A y B, E2E web (44/44), E2E APK
  teléfono (44/44) y emulador (44/44).
- **Pruebas locales:** 119 de scripts + 344 de Angular = **463**; lint limpio;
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

> Docker Desktop estaba detenido al cerrar esta etapa. Encenderlo (un solo
> ambiente a la vez) y confirmar que Integration está arriba en 8082.

- [ ] Confirmar que Jenkins desplegó el merge del PR en 8082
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
- Limpieza cuando se decida (Guion B filtrado, diseño §15.3.2):
  ```sql
  -- Antes: conteo
  select 'surveys' t, count(*) from public.surveys
  union all select 'simulations', count(*) from public.simulations
  union all select 'certificates', count(*) from public.certificates;
  -- Limpieza SOLO de las filas de las cuentas E2E de Integration
  delete from public.surveys      where user_email in ('ovanequi.integration.e2e@gmail.com','ovanequi.integration.e2e+usuario2@gmail.com');
  delete from public.simulations  where user_email in ('ovanequi.integration.e2e@gmail.com','ovanequi.integration.e2e+usuario2@gmail.com');
  delete from public.certificates where user_email in ('ovanequi.integration.e2e@gmail.com','ovanequi.integration.e2e+usuario2@gmail.com');
  ```
  Las cuentas Auth se eliminan aparte: Supabase → Authentication → Users → buscar
  el correo → eliminar (tablas ≠ cuentas).
- Registro local: `evidencias/e2e-auth-users-pending-cleanup.json` (contiene la
  cuenta principal y la histórica; el alias está en
  `evidencias/e2e-web-preparacion-usuario2-2026-12-28.md`).
- Archivos en dispositivos (opcional): `/sdcard/Download/certificado-nequi*.pdf`
  y `/sdcard/Documents/OVA-Nequi/*` en teléfono y emulador.
- Filas históricas con correos `e2e.*@example.com` de corridas anteriores:
  documentadas en `docs/35` (hallazgo F).

## 3. Laboratory y main (promoción G5 — no iniciado)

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

## 4. Cobertura de pruebas todavía no automatizada en E2E

Ver el catálogo con `cobertura` por escenario en `scripts/e2e-auth-steps.mjs`.

- **W7–W12** (cambio de contraseña normal/timeout/recarga/probe/RESTRINGIDO/perfil
  previo): cubiertos por unitarias (`storage.service.spec.ts`) y C1 Etapa B real
  (`updateUser` con/sin sesión). Automatizarlos en E2E exige rotar la contraseña
  real e inyectar fallos de red.
- **W16** SELECT por usuario: Fase 2 (no hay política SELECT; la negativa ya se
  verifica).
- **W18** C2 en todos los estados: unitarias; en E2E solo F5 tras vincular.
- **A-P1..A-P5** parcial: force-stop cubierto; revisar resto.
- **A-OF1/2** con modo avión real (los scripts usan `context.setOffline`).
- **A-T14** y **Suite M**: checklist manual (`docs/35`).
- **C1:** `signup-existente` validado en real el 28/12 (HTTP 200, usuario ofuscado,
  `identities: []`); `idempotencia-signup` confirmado (`count = 1`); el HTTP 429
  real no se provoca a propósito (la 1.ª corrida observó
  `over_email_send_rate_limit`; hay pruebas unitarias y simulación para 429).

## 5. Decisiones vigentes y avisos

- **Confirm email ON en Integration** (el diseño v10 D4 asumía OFF): no se
  desactiva; C1 va en dos etapas (`--etapa A` registro, `--etapa B`
  autenticación).
- **Contraseña E2E:** decisión del usuario (28/12/2026) de **no cambiarla**
  mientras la app esté en desarrollo. Se suministra por
  `OVA_E2E_PASSWORD_<AMBIENTE>`, nunca en Git/logs/evidencias. Nota: el valor
  actual coincide con `CONTRASENAS_CAPTURA.nueva` de
  `scripts/lib/auth-probe-flow.mjs`; **rotarla antes de abrir el repositorio o
  pasar a producción**.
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
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run-e2e-apk.ps1 -Serial <serial> -Package io.github.gustavof16.ovanequi.integration
```
