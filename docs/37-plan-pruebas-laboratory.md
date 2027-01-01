# 37 - Plan de pruebas de Laboratory y pendientes de main

> **Estado:** 01/01/2027. Rama temporal `docs/plan-laboratory-y-pendientes-main`
> creada desde `origin/Integration` (PR #131 ya fusionado en Laboratory).
> Este documento es la lista de verificación completa para repetir en
> Laboratory la batería que se validó en Integration, y el recordatorio de
> lo que falta en main (producción).
> Contexto de la sesión: [docs/38-contexto-sesion.md](38-contexto-sesion.md).

## 1. Objetivo

Demostrar que Laboratory (8083) quedó idéntico en comportamiento a
Integration (8082) tras la promoción, antes de abrir el PR
`Laboratory → main`. Nada se promueve a main si falta un check obligatorio.

## 2. Criterios de entrada (todo debe cumplirse antes de probar)

| # | Requisito | Cómo verificarlo |
|---|---|---|
| 1 | Deploy de Laboratory en `http://laboratory.localhost:8083` con el commit del merge de #131 | Pipeline de GitHub Actions verde y `docker ps` con el contenedor de Laboratory |
| 2 | Los 3 navegadores instalados (Chrome, Edge, Firefox; Firefox de Playwright con `npx playwright install firefox`) | `npx playwright --version` y abrir la app en cada uno |
| 3 | Emulador Android encendido (`emulator-5554`) con la APK de Laboratory instalada | `adb devices`; `adb shell pm list packages io.github.gustavof16.ovanequi` |
| 4 | Cuenta E2E de Laboratory creada y confirmada en Supabase | Login manual con el correo E2E y la contraseña vigente |
| 5 | Brevo configurado en el proyecto Supabase de Laboratory (correo de recuperación) | Solicitar un enlace de recuperación y recibirlo |
| 6 | Credenciales en `~/.config/ova-e2e-credentials.env` (permisos 600), nunca en el chat | `ls -l ~/.config/ova-e2e-credentials.env` |
| 7 | Un solo ambiente local encendido a la vez (G4) | Detener Integration antes de arrancar Laboratory |

## 3. Preparación del entorno

```bash
cd "~/Documents/Politecnico Gran Colombiano Gustavo Forero/OVA NEQUI/Ova-nequi"
set -a; source ~/.config/ova-e2e-credentials.env; set +a
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
export E2E_ENVIRONMENT=Laboratory DISPLAY=:0
export ANDROID_HOME="$HOME/android-sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
```

Para la APK, indicar explícitamente el paquete del ambiente (el script lo
valida y rechaza una APK de otro ambiente):

```bash
export E2E_APK_SERIAL=emulator-5554
export E2E_APK_PATH=/ruta/a/app-laboratory-debug.apk   # descargada del run "Build debug APK"
```

## 4. Batería de pruebas

### 4.1 Web smoke (`scripts/e2e-web-smoke.mjs`) - 46 checks

Cubre el curso completo en la web (carga, login, encuesta, simulación,
certificado, perfil, navegación y persistencia). Se ejecuta en cada
navegador, primero headless y luego visible.

```bash
export E2E_BROWSER=chrome   # repetir con edge y firefox
node scripts/e2e-web-smoke.mjs
```

| Navegador | Headless | Visible | Obligatorio |
|---|---|---|---|
| Chrome | 46/46 | 46/46 | Sí |
| Edge | 46/46 | 46/46 | Sí |
| Firefox | 46/46 | 46/46 | Sí (con `slowMo` 800 automático en visible) |

### 4.2 Auth offline (`scripts/e2e-auth-offline.mjs`) - 5 checks

Registro y login sin red, perfil local, encuesta en cola y vaciado de la
cola al volver la conexión.

```bash
export E2E_BROWSER=chrome   # repetir con edge
node scripts/e2e-auth-offline.mjs
```

- Chrome y Edge: obligatorio 5/5.
- Firefox: **informativo**. Playwright no cambia `navigator.onLine` al
  emular "offline", así que la app no detecta el modo sin red. Es una
  limitación del entorno de prueba, no de la aplicación (documentado en
  [docs/33](33-e2e-web-smoke.md)).

### 4.3 Cambio de contraseña (`scripts/e2e-auth-password.mjs`) - 7 checks

W7 (cambio P→P2 y login), W8 (DESCONOCIDO con timeout), W9/W18 (estados
tras F5), W10 (`probe()` → IDLE), W11 (RESTRINGIDO sin sesión remota).
**La contraseña E2E se restaura al final**; si un run falla a medias,
comprobar el estado de la cuenta antes de repetir.

```bash
export E2E_BROWSER=chrome   # repetir con edge y firefox
node scripts/e2e-auth-password.mjs
```

### 4.4 Recuperación de contraseña web con Brevo (manual + E2E)

1. Abrir `/login` → "¿Olvidaste tu contraseña?" → enviar el correo E2E.
2. Confirmar que llega el correo de Brevo y que el enlace abre
   `/recuperar` con sesión de recuperación.
3. Cambiar la contraseña y volver a entrar con la nueva.
4. Restaurar la contraseña E2E vigente en
   `~/.config/ova-e2e-credentials.env`.
5. Registrar el resultado en la sección 6.

### 4.5 APK en el emulador (`scripts/e2e-apk-smoke.mjs`) - 51 checks

Cubre WebView por CDP, SQLite/Secure Storage, selector nativo del PDF,
negativas RLS, modo avión real, cambio de contraseña/probe en dispositivo
y logcat sin fatales. Con `E2E_APK_REBOOT=1` se añade el reboot completo
(52 checks).

```bash
node scripts/e2e-apk-smoke.mjs
```

Debe probar el paquete de Laboratory
(`io.github.gustavof16.ovanequi.laboratory`); el script falla si el
`applicationId` del APK no corresponde a `E2E_ENVIRONMENT`.

### 4.6 Deep link de recuperación desde la APK (punta a punta)

1. Con la APK de Laboratory abierta, solicitar el enlace de recuperación
   desde la app.
2. Abrirlo desde el correo: debe volver a la app (`ovanequi://recuperar`)
   y mostrar `/recuperar` con la sesión de recuperación.
3. Probar un enlace expirado: debe avisar y ofrecer pedir otro, sin
   descartar el intento en silencio.
4. Cambiar la contraseña, entrar de nuevo y restaurar la contraseña E2E.

> Este punto quedó pendiente en Integration (el deep link ya consume los
> tokens en el emulador, pero faltaba la prueba completa con correo real).
> En Laboratory debe cerrarse con evidencia.

## 5. Evidencias y registro

- Cada suite escribe sus capturas en `/tmp/ova-nequi-e2e-<suite>-<fecha>/`.
- El orquestador `scripts/e2e-todos.mjs` corre la matriz completa y guarda
  el log de cada corrida más un `resumen.json` **haya éxito o fallo**.
- Copiar el resumen y los resultados a [docs/36](36-pendientes-a1.md) o a
  una sección nueva de este documento con un commit separado.

```bash
node scripts/e2e-todos.mjs   # matriz completa (navegadores + APK)
```

## 6. Registro de ejecución en Laboratory (rellenar)

Fecha: ____  Commit desplegado: ____

| Suite | Navegador/Dispositivo | Resultado | Evidencia |
|---|---|---|---|
| Web smoke | Chrome | ☐ OK ☐ Fallo | |
| Web smoke | Edge | ☐ OK ☐ Fallo | |
| Web smoke | Firefox | ☐ OK ☐ Fallo | |
| Auth offline | Chrome | ☐ OK ☐ Fallo | |
| Auth offline | Edge | ☐ OK ☐ Fallo | |
| Cambio de contraseña | Chrome | ☐ OK ☐ Fallo | |
| Cambio de contraseña | Edge | ☐ OK ☐ Fallo | |
| Cambio de contraseña | Firefox | ☐ OK ☐ Fallo | |
| Recuperación web (Brevo) | - | ☐ OK ☐ Fallo | |
| APK | emulador `emulator-5554` | ☐ OK ☐ Fallo | |
| Deep link recuperación | APK + emulador | ☐ OK ☐ Fallo | |

## 7. Criterios de salida

- Todas las filas obligatorias en OK, o con una limitación del entorno
  documentada (caso Firefox/offline).
- Ningún check falla de forma reproducible por un defecto de la app.
- Contraseña E2E restaurada y verificada al terminar.
- Resultados registrados en docs con un commit separado.

## 8. Pendientes de main (producción)

Main es el ambiente productivo: **no se toca sin aprobación** (G1, G2, G3).

| # | Pendiente | Detalle | Estado |
|---|---|---|---|
| 1 | **Migración A1 de la base de datos de main** | Ejecutar el bloque de migración A1 de `supabase/schema.sql` (políticas/roles/índices) en el proyecto Supabase de main. Las políticas y roles que ya están en Integration **aún no están en main**. | Pendiente |
| 2 | **Brevo para main** | Configurar SMTP/Brevo en el proyecto Supabase de main para los correos de recuperación. | Pendiente |
| 3 | Cuenta E2E de main | Crear y confirmar la cuenta E2E en Supabase main; guardar su contraseña en `~/.config/ova-e2e-credentials.env`. | Pendiente |
| 4 | Despliegue en 8080 | Desplegar main en `http://main.localhost:8080` y verificar el pipeline. | Pendiente |
| 5 | Batería E2E completa en main | Repetir la sección 4 completa contra main antes de darlo por productivo. | Pendiente |
| 6 | PR `Laboratory → main` | Solo después de Laboratorio estable y con los pendientes 1–4 resueltos. | Pendiente |

> Main aún no es productivo en uso, pero es el ambiente de producción:
> cada migración o cambio de credenciales requiere aprobación explícita.
