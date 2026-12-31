# 35 - Prueba E2E de la APK Android (teléfono físico o emulador)

Complementa [33 - Prueba E2E del curso con navegador visible](./33-e2e-web-smoke.md).
El E2E web valida la aplicación Angular/Ionic desplegada en un navegador; esta
prueba valida **la APK real instalada** en Android, con la WebView de Capacitor y
el almacenamiento nativo de la aplicación (SQLite y Secure Storage).

> **A1 (28/12/2026)**: las suites E2E ejecutan los 40 pasos originales + checks
> A1 (JWT propio con `user_id = sub = remoteUserId`, negativas RLS incluido
> SELECT autenticado, todas las escrituras con JWT propio y 2 identidades,
> cambio de usuario W6, logout sin `sb-*-auth-token`). Corrida validada en
> Integration con la APK `1.0.319-integration` (commit `40aac51`): **44/44 OK**
> en TECNO KN8 y en emulador `Pixel_6`; después se añadieron W6, force-stop,
> logcat sin fatales, SELECT propio, C2 en dispositivo y cambio de contraseña/probe
> en dispositivo (**52 checks**; 51 sin el reboot opcional `E2E_APK_REBOOT=1`).
> Ver «Datos y archivos que deja la prueba».

Estado al **24 de diciembre de 2026**: validado en un teléfono físico **TECNO KN8**
(Android 16, SDK 36) con la APK `1.0.293-integration` (versionCode `293`, commit
`eb9cece` de `Integration`): **40/40 pasos OK**, `RESULTADO: OK`, código de salida
`0`, en **195 s**.

El **25 de diciembre de 2026** se repitió en el mismo TECNO KN8 con la APK
`1.0.296-integration` (versionCode `296`, commit `95a887a` de `Integration`)
ejecutando el lanzador `scripts/run-e2e-apk.ps1`: **40/40 pasos OK**,
`RESULTADO: OK`, código de salida `0`, en **204 s** (detalle en
[Corrida del 25/12/2026 con el lanzador](#corrida-del-25122026-con-el-lanzador-verde)).

La rama `fix/e2e-apk-findings` (PR #110, fusionado en `Integration` como
`ef47164`) corrigió los hallazgos con la APK local `1.0.992-local-integration`:
**40/40 pasos OK** en TECNO KN8 y en emulador, y 40/40 en el E2E web local.

Al validar el despliegue de `ef47164` se detectó un problema del Service Worker de
Angular al intentar cachear el video (`206 Partial Content`); se corrigió en la
rama `fix/ngsw-video-206` (`2f0eed2`) excluyendo el `mp4` del Service Worker. La
validación final con la APK local `1.0.993-local-integration` (versionCode 993):

- **TECNO KN8** (teléfono físico, Android 16 / SDK 36): **40/40 pasos OK**,
  `RESULTADO: OK`, 0 errores de página;
- **emulador** `emulator-5554` (Android 17 / SDK 37): **40/40 pasos OK**,
  `RESULTADO: OK`, 0 errores de página;
- **E2E web** contra el build local servido con soporte de `Range` (`206 Partial
  Content`): **40/40 pasos OK**, `RESULTADO: OK`, **0 errores de consola**.

Detalle en
[Corrida final con la APK `1.0.993-local-integration`](#corrida-final-con-la-apk-100993-local-integration-25122026),
[Service Worker y video (HTTP 206)](#service-worker-y-video-http-206) y
[Corrida final de la rama `fix/e2e-apk-findings`](#corrida-final-de-la-rama-fixe2e-apk-findings-25122026).

## Objetivo y alcance

Recorre con los **mismos 40 pasos** del E2E web todo el curso y los escenarios de
idempotencia, pero sobre la APK empaquetada:

- confirma que la aplicación arranca, se registra, inicia sesión y completa los
  cinco módulos en la WebView de Android (no en Chrome de escritorio);
- lee y verifica el almacenamiento **real de la APK**: SQLite
  (`@capacitor-community/sqlite`), Secure Storage
  (`@aparajita/capacitor-secure-storage`) y `localStorage` solo para los logs de
  diagnóstico;
- valida la **sincronización con Supabase** del ambiente de la APK (encuesta,
  simulación, certificado, duplicados con red, sin red y tras recargar) sin crear
  filas duplicadas por idempotencia;
- valida dos integraciones **exclusivas de Android** que en la web son distintas:
  - la descarga del certificado en PDF mediante el **selector de documentos del
    sistema** (`ACTION_CREATE_DOCUMENT`, paquete `documentsui`);
  - la exportación nativa de los logs de diagnóstico (`Filesystem` del plugin de
    Capacitor) en JSON, TXT y CSV;
- guarda capturas reales de la pantalla de la WebView, `resumen.json`, los logs
  internos de la app, el PDF descargado y **logcat**.

Qué NO es: no sustituye las pruebas unitarias (`npm test`, Vitest), no compila ni
firma la APK y no valida un build `release` (la depuración de WebView está
habilitada en la APK **debug**). Tampoco usa Appium/UIAutomator como motor
principal de la interfaz Angular: usa **Playwright sobre CDP** contra la WebView
(y UI nativa de Android con `uiautomator` + `input tap` únicamente para el diálogo
del sistema que guarda el PDF).

## Requisitos previos

### En el equipo que ejecuta la prueba (Windows)

- **Node.js >= 24** (`engines` de `package.json`, la versión de CI) y dependencias
  instaladas (`npm ci`); Playwright ya está en `devDependencies` (`^1.66.1`). No
  hace falta `playwright install` de navegadores: la prueba se conecta a la WebView
  que ya tiene el teléfono.
- **adb** del Android SDK. El script lo busca en:
  1. `ADB_PATH` (si está definido y existe);
  2. `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`;
  3. `adb` en el `PATH`.
- Driver USB del fabricante (para el TECNO KN8 se usa el `adb` del SDK estándar).

### En el teléfono o emulador

- **Depuración USB activada y autorizada** (huella RSA aceptada). Se comprueba con
  `adb devices -l`: debe aparecer como `device` (no `unauthorized`).
- **Pantalla encendida y sin bloqueo** (sin PIN/patrón mostrándose). El script
  `e2e-apk-smoke.mjs` no comprueba ni desbloquea la pantalla: si la pantalla está
  bloqueada la app puede arrancar detrás del lockscreen o quedarse en pausa. El
  lanzador `scripts/run-e2e-apk.ps1` sí lo comprueba antes de lanzar nada y aborta
  con código `3` sin tocar nada.
- **APK debug instalada** del ambiente que se quiera probar. Los `applicationId`
  por ambiente están definidos en [34 - applicationId por ambiente](./34-android-application-id.md):

  | Ambiente | Paquete instalado | Ejemplo de artefacto |
  | --- | --- | --- |
  | `Integration` | `io.github.gustavof16.ovanequi.integration` | `app-integration-debug.apk` (GitHub Actions del commit) |
  | `Laboratory` | `io.github.gustavof16.ovanequi.laboratory` | `app-laboratory-debug.apk` |
  | `main` (producción) | `io.github.gustavof16.ovanequi` | `app-main-debug.apk` (o la flavor `main` debug) |

- La **depuración de WebView** habilitada: Android la activa automáticamente cuando
  la aplicación es *debuggable* (`android:debuggable="true"` en el `AndroidManifest`
  del APK debug). No hay que activar nada manualmente en Chrome.
- Para ver la WebView localmente (el dispositivo abre `https://localhost`, servidor
  HTTP local de Capacitor) no hace falta Jenkins, Docker ni tener 8080/8082/8083
  encendidos: **la APK no depende de los contenedores locales**. Solo necesita
  salir a Internet para Supabase y para el video de prueba externo (mismo que en web).

Instalación manual de la APK (opcional, también se puede con `E2E_APK_PATH`):

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" -s <serial> install -r C:\ruta\app-integration-debug.apk
```

## Cómo detecta dispositivo y ambiente

1. Lee `adb devices -l` y toma los que están en estado `device`.
2. Selección de dispositivo:
   - si `E2E_APK_SERIAL` está definido, exige que ese serial esté conectado;
   - si solo hay uno conectado, lo usa;
   - si hay varios (por ejemplo teléfono + emulador a la vez) y no se definió
     `E2E_APK_SERIAL`, **falla con código de salida 1** listando los seriales
     disponibles, para no correr contra el dispositivo equivocado.
3. Si `E2E_APK_PATH` está definido, instala antes esa APK con `adb install -r`
   (timeout de 300 s).
4. Detecta el paquete a probar: mira cuáles de los tres `applicationId` están
   instalados con `pm list packages io.github.gustavof16.ovanequi`:
   - si `E2E_APK_PACKAGE` está definido, usa ese (debe estar instalado);
   - si hay **exactamente uno** instalado, usa ese;
   - si hay **varios** (`integration`, `laboratory` y/o `main`) y no se definió
     `E2E_APK_PACKAGE`, **falla con un error** que lista los paquetes instalados,
     para no probar el flavor equivocado por accidente;
   - si no hay ninguno, falla indicando cómo instalar la APK.
5. Con el paquete deduce todo lo demás a partir de `supabase/environments.json`
   (la misma fuente que usa la aplicación):

   | Paquete | `environment` | `baseUrl` | Prefijo (`expectedPrefix`) | BD SQLite | Supabase esperado |
   | --- | --- | --- | --- | --- | --- |
   | `io.github.gustavof16.ovanequi.integration` | `Integration` | `https://localhost` | `ova-nequi:integration:` | `ova_nequi_db_integration` | el host de `Integration` en `environments.json` |
   | `io.github.gustavof16.ovanequi.laboratory` | `Laboratory` | `https://localhost` | `ova-nequi:laboratory:` | `ova_nequi_db_laboratory` | el host de `Laboratory` en `environments.json` |
   | `io.github.gustavof16.ovanequi` | `main` | `https://localhost` | `ova-nequi:main:` | `ova_nequi_db_main` | el host de `main` en `environments.json` |

A diferencia del E2E web, aquí **no** se buscan puertos 8080/8082/8083 ni se usa
`E2E_ENVIRONMENT`: el ambiente lo determina el paquete instalado. El paso 3
("Supabase apunta solo a ...") comprueba además que durante toda la prueba solo se
contacte el host de Supabase del ambiente deducido.

Para ver la configuración resuelta **sin borrar datos, sin lanzar la app y sin
tocar Supabase**:

```powershell
$env:E2E_APK_SERIAL='<serial>'
$env:E2E_RESOLVE_ONLY='1'
npm run test:e2e:apk
```

## Uso

### Forma directa (equivalente a web `test:e2e`)

```powershell
# 1. Un solo dispositivo conectado y con la APK Integration instalada
npm run test:e2e:apk

# 2. Teléfono físico concreto (recomendado cuando hay emulador o varios teléfonos)
$env:E2E_APK_SERIAL='<serial>'
$env:E2E_APK_PACKAGE='io.github.gustavof16.ovanequi.integration'
npm run test:e2e:apk

# 3. Instalar además una APK concreta al empezar
$env:E2E_APK_SERIAL='emulator-5554'
$env:E2E_APK_PATH='C:\descargas\app-integration-debug.apk'
npm run test:e2e:apk
```

La prueba es **visible en el dispositivo**: lanza la app en primer plano (con
`monkey -p <paquete> -c android.intent.category.LAUNCHER 1`), navega las pantallas,
abre el selector de archivos/documentos de Android y escribe en la app. Conviene
no tocar el teléfono mientras corre (durante el paso del PDF sí interviene el script
sobre el diálogo nativo).

### Variables de entorno

Todas son opcionales:

| Variable | Default | Para qué |
| --- | --- | --- |
| `E2E_APK_SERIAL` | único dispositivo conectado | Serial de `adb` (`emulator-5554` o el serial físico). Obligatoria si hay varios. |
| `E2E_APK_PACKAGE` | único paquete instalado | Paquete (`applicationId`) de la APK a probar. Obligatorio si hay varios flavors instalados. Fuerza también el ambiente. |
| `E2E_APK_PATH` | vacío (no instala) | Ruta local de un `.apk` que se instala con `adb install -r` al inicio. |
| `E2E_APK_KEEP_DATA` | `0` | `1` omite el `pm clear` inicial (conserva sesión y datos locales). Por defecto limpia los datos locales de esa APK. |
| `E2E_CDP_PORT` | `9222` | Puerto local TCP para el `adb forward` de DevTools. Cambiarlo (p. ej. `9223`) si el 9222 está ocupado por otra sesión. |
| `E2E_KEEP_FORWARD` | `0` | `1` conserva el `adb forward tcp:<E2E_CDP_PORT>` al terminar (diagnóstico posterior de la WebView). Por defecto el script lo retira al salir. |
| `E2E_PAGE_TIMEOUT` | `45000` | Timeout en ms por defecto de las páginas y navegaciones (`page.goto`). |
| `E2E_LOG_TAIL` | `100` | Entradas finales del log interno de la app que se imprimen en consola; `0` imprime todas. |
| `E2E_BASE_URL` | `https://localhost` | Origen del servidor local de Capacitor (solo para casos excepcionales). |
| `E2E_STORAGE_PREFIX` | `ova-nequi:<namespace>:` | Prefijo local esperado de claves. |
| `E2E_SUPABASE_HOST` | host de `environments.json` | Host de Supabase esperado para el ambiente. |
| `E2E_RESOLVE_ONLY` | `0` | `1` imprime la configuración resuelta en JSON y termina con código `0` sin `pm clear`, sin lanzar la app y sin instalar nada. |
| `ADB_PATH` | autodetección (`LOCALAPPDATA` → `PATH`) | Ruta absoluta al ejecutable `adb` (o `adb.exe`). |

Notas de compatibilidad con variables del E2E web:

- `E2E_HEADLESS` no aplica: la WebView se muestra en la pantalla del dispositivo
  (sin ventana de Chrome en el PC).
- `E2E_SLOWMO` no se usa; las pausas entre pasos (`pauseMs`, por defecto 900 ms)
  están integradas en el script.
- `E2E_ENVIRONMENT` tampoco aplica: el ambiente lo fija el paquete instalado.

## Lanzador supervisado (`scripts/run-e2e-apk.ps1`)

Pensado para ejecución manual con seguimiento y para evitar dos problemas vistos al
automatizar corridas largas en un teléfono:

1. no ver qué está haciendo la prueba durante varios minutos;
2. quedarse esperando indefinidamente si el dispositivo no arranca o la conexión
   CDP se bloquea.

Qué hace, en orden:

1. **Resuelve adb y dispositivo**: usa `-Serial` o `E2E_APK_SERIAL`; si no se dio
   ninguno, exige que haya exactamente un dispositivo `device` en `adb devices`
   (con 0 sale con código `2`, con varios también sale con `2` indicando los
   seriales).
2. **Comprueba pantalla** (`dumpsys power` y `dumpsys window`): exige
   `mWakefulness=Awake` y que no esté mostrando el bloqueo. **No desbloquea la
   pantalla ni cambia ajustes del teléfono**: si está apagada o bloqueada termina
   con código `3` (salvo `-SkipScreenCheck`).
3. Propaga las variables (`E2E_APK_SERIAL`, `E2E_APK_PACKAGE`, `E2E_APK_PATH`,
   `E2E_APK_KEEP_DATA`) y lanza `node scripts/e2e-apk-smoke.mjs` en un proceso hijo
   redirigiendo toda la salida a un archivo de log (por defecto
   `%TEMP%\e2e-apk-<yyyyMMdd-HHmmss>.log`).
4. Cada `-HeartbeatSec` (15 s por defecto) imprime un latido con el tiempo
   transcurrido, cuántos pasos lleva `OK` y cuántos `FAIL`, y la última línea
   significativa (el paso en curso o el resultado), omitiendo el ruido de
   `[consola:...]`.
5. Aplica los **guardianes de suspensión**:
   - **Primer minuto sin salida**: si a los `-FirstOutputTimeoutSec` (60 s por
     defecto) el archivo de log sigue en 0 bytes, termina el árbol de procesos
     (`taskkill /PID <pid> /T /F`, que cierra `cmd`, `node` y sus hijos de
     Playwright) y sale con código **124** indicando `SUSPENDIDO_SIN_SALIDA_60S`.
     No reintenta solo.
   - **Silencio prolongado con avance previo**: si después de haber escrito salida
     pasan más de `-StallTimeoutSec` (330 s por defecto) sin que el log crezca,
     suspende igualmente (`SUSPENDIDO_SIN_AVANCE_330S`, código 124). El valor 330
     se eligió porque las esperas internas más largas del script son las de
     conexión a la WebView (`forwardDevtools` hasta 180 s y `waitForCdpEndpoint`
     hasta 120 s): 330 s no corta un reintento legítimo de conexión.
   - Cualquier guardián se puede desactivar poniéndolo a `0`.
6. Al final (normal o suspendido) imprime un resumen con todos los pasos
   `OK`/`FAIL`, dispositivo, paquete, evidencias, Supabase observado, escrituras
   API, intentos `POST`, envíos omitidos por idempotencia, `syncedOps`, errores de
   consola/página, peticiones fallidas, respuestas HTTP >= 400, avisos/incidencias
   de red y la línea `RESULTADO`. Retira además el forward
   `adb forward tcp:<E2E_CDP_PORT>` salvo que se pase `-KeepForward`.
7. Devuelve como código de salida **el mismo código del script Node** (`0` si
   `RESULTADO: OK`, `1` si hay fallos).

### Comandos del lanzador

```powershell
# Desde la raíz del repositorio
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/run-e2e-apk.ps1 -Serial <serial>

# Equivalente por npm (admite los parámetros con "--")
npm run test:e2e:apk:guard -- -Serial <serial>

# Solo detección (no lanza la app ni toca datos)
npm run test:e2e:apk:guard -- -Serial emulator-5554 -ResolveOnly -SkipScreenCheck

# Guardián solo del primer minuto, sin límite de silencio posterior
powershell -ExecutionPolicy Bypass -File scripts/run-e2e-apk.ps1 -Serial <serial> -StallTimeoutSec 0
```

| Parámetro | Default | Efecto |
| --- | --- | --- |
| `-Serial` | `$env:E2E_APK_SERIAL` (o único conectado) | Serial del teléfono/emulador. |
| `-Package` | `$env:E2E_APK_PACKAGE` (o autodetectado) | `applicationId` a probar. |
| `-ApkPath` | `$env:E2E_APK_PATH` (o vacío) | Instala antes esa APK (`E2E_APK_PATH`). |
| `-KeepData` | desactivado | Equivale a `E2E_APK_KEEP_DATA=1` (no hace `pm clear`). |
| `-ResolveOnly` | desactivado | Solo ejecuta `E2E_RESOLVE_ONLY=1` en primer plano y sale. |
| `-SkipScreenCheck` | desactivado | No comprueba que la pantalla esté despierta y sin bloqueo (útil en emuladores). |
| `-KeepForward` | desactivado | Deja abierto el `adb forward tcp:<puerto>` al terminar. |
| `-FirstOutputTimeoutSec` | `60` | Segundos máximos esperando la primera salida del script; `0` desactiva este guardián. |
| `-StallTimeoutSec` | `330` | Segundos máximos sin que crezca el log una vez iniciado; `0` desactiva este guardián. |
| `-HeartbeatSec` | `15` | Intervalo del latido con el paso actual; `0` desactiva los latidos. |
| `-LogFile` | `%TEMP%\e2e-apk-<timestamp>.log` | Ruta del archivo de log de la corrida. |

Códigos de salida del lanzador:

| Código | Significado |
| --- | --- |
| `0` | Corrida terminada con `RESULTADO: OK` (o `-ResolveOnly` OK). |
| `1` | La corrida terminó con pasos fallidos (`RESULTADO: FALLOS`) o el script lanzó una excepción no controlada. |
| `2` | Sin dispositivo conectado, varios sin serial o serial inexistente. |
| `3` | Pantalla apagada o bloqueada (no se lanzó nada). |
| `124` | Corrida suspendida por uno de los guardianes; no se hace ningún reintento. |

Limitaciones del lanzador: está pensado para **Windows con PowerShell** (usa
`cmd.exe` para la redirección de salida y `taskkill` para matar el árbol de
procesos). En Linux/macOS, o en CI Linux, ejecutar directamente `node
scripts/e2e-apk-smoke.mjs` (o portar el guardián a Node; ver Hallazgos).

## Cómo funciona por dentro

### Conexión a la WebView por CDP

1. Hace `pm clear <pkg>` (salvo `E2E_APK_KEEP_DATA=1`) y lanza la app con `monkey`.
2. `forwardDevtools()` (hasta 180 s):
   - obtiene el PID con `pidof <pkg>`;
   - comprueba en `cat /proc/net/unix` que exista `@webview_devtools_remote_<pid>`;
   - reenvía el socket al PC: `adb -s <serial> forward tcp:<cdpPort>
     localabstract:webview_devtools_remote_<pid>`.
3. `waitForCdpEndpoint()` (hasta 120 s): consulta
   `http://127.0.0.1:<cdpPort>/json/list` hasta que responda con al menos un target
   `page`.
4. `chromium.connectOverCDP('http://127.0.0.1:<cdpPort>')` y toma la primera
   página del primer contexto (`browser.contexts()[0].pages()[0]`).
5. Reconexión: `ensurePage()`/`ensureDevice()` vuelven a conectar si la WebView
   cambió de target o el proceso murió (relanzando la app con `monkey` y repitiendo
   el forward). `openPage()` reintenta una vez ante `ERR_CONNECTION_RESET`,
   `ERR_CONNECTION_REFUSED`, `ERR_EMPTY_RESPONSE` o `ERR_ABORTED`, y reconecta si
   el target se cerró durante la navegación.

Al final de los 40 pasos la prueba cierra el navegador CDP (`context.close()` y
`browser.close()`), **deja la app abierta en el teléfono** y retira el reenvío
`adb forward tcp:<cdpPort>` al salir (evento `exit`), salvo que se defina
`E2E_KEEP_FORWARD=1`. El lanzador `scripts/run-e2e-apk.ps1` también lo retira en
su bloque `finally` (salvo `-KeepForward`).

### Almacenamiento de la APK vs. navegador

En la web el script lee/escribe `localStorage` directamente. En la APK la app usa
`StorageService` (`src/app/services/storage.service.ts`), que en nativo reparte
así:

- **Secure Storage** (`shouldUseSecureStorage`):
  - claves con prefijo completo `ova-nequi:<namespace>:login` y `ova-nequi:<namespace>:user:*`;
- **localStorage**:
  - solo los logs de diagnóstico (`ova-nequi-diagnostic-logs` y
    `ova-nequi-diagnostic-session`) y el eco de depuración (`ova-nequi-dev-echo`),
    que ya viven en `localStorage` porque los escribe `LoggingService` sin pasar
    por el almacenamiento cifrado;
- **SQLite** (`table storage` de `ova_nequi_db_<namespace>`) para **todo lo demás**:
  `settings:<email>`, `progress:<email>`, `certificate:<email>`,
  `pendingSyncQueue`, `syncedOps` (donde viven las huellas `fp:survey:` y
  `fp:certificate:`), etc.

Cómo lo implementa el adaptador del script:

- **Secure Storage**: llama a los métodos nativos del plugin a través de
  `window.Capacitor.Plugins.SecureStorage`:
  - lectura: `internalGetItem({ prefixedKey: 'capacitor-storage_' + clave, sync: false })` → `result.data`;
  - escritura: `internalSetItem({ prefixedKey: 'capacitor-storage_' + clave, data: String(valor), sync: false, access: 0 })`
    (`access: 0` es `KeychainAccess.whenUnlocked`, usado en iOS; en Android el
    plugin ignora ese parámetro y cifra con Android Keystore);
  - el valor guardado es el **string tal cual**, exactamente como hacen
    `SecureStorage.setItem`/`getItem` de la app (a diferencia de `set()`/`get()`
    del plugin, que hacen `JSON.stringify`/`JSON.parse` adicional);
  - ojo: en nativo `logout()` **borra** la clave (`removeItem`) mientras que en web
    la deja en `""`. Por eso las comprobaciones aceptan `null`, `''` o `'""'`.
    Además `StorageService.loadValue` tiene un respaldo histórico: si Secure
    Storage devuelve `null` busca la clave antigua en SQLite y la migra a Secure
    Storage.
- **SQLite**: llama a `window.Capacitor.Plugins.CapacitorSQLite` con consultas SQL
  sobre la tabla `storage` de la BD del ambiente:
  - lectura: `query({ database, statement: 'SELECT value FROM storage WHERE key = ?', values: [key], readonly: false })`;
  - escritura: `run({ database, statement: 'INSERT OR REPLACE INTO storage (key, value) VALUES (?, ?)', values: [key, value], transaction: false, readonly: false })`;
  - listado de claves (paso 12): `SELECT key FROM storage ORDER BY key`.

Estas llamadas van sobre el plugin nativo de la propia aplicación, sin `sqlite3` en
el teléfono (los equipos Android normalmente no lo traen) y sin `run-as` (el
directorio `/data/data/...` no es legible por `adb shell` aunque la app sea debug,
salvo un puñado de comandos).

**Espera de conexión SQLite (`waitAppDatabase`)**: tras cada carga completa
(`openPage`), `DatabaseService.initDB()` crea/retoma la conexión y la abre de
forma asíncrona (`checkConnectionsConsistency` → `createConnection` → `isDBOpen`
→ `open`) mientras la interfaz ya está renderizando. Si la prueba consulta en ese
hueco, el plugin responde `Query: database ... not opened`. Por eso cada lectura o
escritura SQLite de la prueba llama antes a `waitAppDatabase()`, que consulta
`isDBOpen({ database })` cada 250 ms hasta 20 s y tolera que la WebView esté a mitad
de una recarga.

### Navegación y modo sin conexión

- `openPage(url)` usa `page.goto`: es una **recarga completa del documento** en la
  WebView (como pulsar recargar en un navegador), no una navegación interna de
  Angular. Por eso después de cada `openPage` la app vuelve a inicializarse
  (`✅ Base de datos inicializada` aparece en el log en cada carga).
- `navigateInApp(path)` (usado dentro del bloque offline) hace
  `window.history.pushState` y dispara `PopStateEvent`: Angular Router navega
  dentro de la SPA **sin pedir recursos por red**, imprescindible mientras
  `context.setOffline(true)` está activo (si se usara `page.goto` sin conexión, la
  WebView no podría ni pedir `https://localhost` a su servidor local porque el
  modo offline de CDP bloquea todo tráfico de red de la página).
- `context.setOffline(true/false)` usa emulación de red de CDP, que **sí funciona**
  en la WebView de Android: `@capacitor/network` y el banner `.offline-banner` de
  la app reflejan el cambio a "Sin conexión" / "En línea".

### Subida de archivo VTT sin ruta compartida

La WebView corre en el teléfono y Playwright en el PC: un `<input type="file">` de
la WebView no ve el disco del PC con `setInputFiles` (y abrir el selector de
archivos nativo de Android para un `.vtt` añadiría fragilidad). `chooseFile()`
construye el archivo en memoria dentro de la página (`new File([content], name,
{ type: mimeType })`), lo mete en un `DataTransfer`, lo asigna a `input.files` y
dispara `change`: la aplicación recibe exactamente un `File` del input, sin tocar
el selector del sistema.

### Paso 29: PDF con el selector nativo de documentos

En Android `CertificateDocumentPlugin.java` no dispara una descarga de navegador:
abre `ACTION_CREATE_DOCUMENT` para que el usuario elija dónde guardar el PDF. La
prueba hace lo que haría una persona:

1. Pulsa "Descargar certificado en PDF" en la WebView.
2. Espera (hasta 60 s) con `dumpsys activity activities` a que
   `topResumedActivity` sea de `documentsui`.
3. Lee la jerarquía de la UI del sistema con
   `uiautomator dump /data/local/tmp/ova-e2e-window.xml` (3 intentos por si Android
   no entrega el primer dump) y borra el archivo temporal tras cada lectura.
4. Busca el botón Guardar (`resource-id="android:id/button1"` o texto
   `SAVE`/`Save`/`Guardar`) **sondeando hasta 25 s** (en emuladores lentos la barra
   inferior del selector tarda en aparecer) y toca el centro de sus coordenadas
   (`bounds`) con `adb shell input tap x y`. Si tras el plazo no aparece, pulsa
   Atrás para cerrar el selector y falla el paso (sin bloquear los siguientes).
5. Espera a que el selector se cierre o, si aparece un diálogo de "archivo
   existente", busca `REPLACE`/`Replace`/`OK`/`Reemplazar` durante hasta 5 s y lo
   toca.
6. Espera en la app el mensaje `PDF guardado correctamente` (60 s) y verifica que
   **ni siquiera se hizo un intento de `POST`** a Supabase.
7. Busca el PDF más reciente en `/sdcard/Download/certificado-nequi*.pdf` (o
   `/sdcard/Documents/`), comprueba cabecera `%PDF-` (`head -c 5`) y tamaño
   `> 1000` bytes (`stat -c %s`), y lo copia a las evidencias del PC con
   `adb exec-out cat`.

### Paso 32: exportación nativa de logs

Al exportar JSON/TXT/CSV la app llama a `LoggingService.saveNative`, que escribe
con el plugin `Filesystem` en `Documents/OVA-Nequi/<archivo>` (o en caché). La
prueba pulsa los botones de exportación y lee el archivo generado **desde la
WebView con el mismo `Filesystem.readFile`** (codificación UTF-8), buscando primero
`OVA-Nequi/<nombre>` en `DOCUMENTS` y después `<nombre>` en `CACHE`. Comprueba que
el JSON es válido y trae las entradas esperadas, que el TXT contiene las cabeceras
esperadas y que el CSV tiene cabecera y filas (`timestamp,level,source,route,message,details`).

### Service Worker y video (HTTP 206)

El `<video>` educativo (`assets/video/video-educativo.mp4`) **no** se incluye en los
grupos de `ngsw-config.json`. Motivo: el Service Worker de Angular
(`@angular/service-worker` 22.3.4) intenta cachear los recursos que sirve cualquier
grupo `assets`, y cuando el `<video>` pide el archivo con `Range: bytes=...` nginx
responde `206 Partial Content`. La Cache API del navegador rechaza guardar respuestas
parciales:

```text
Failed to update the caches for request to '.../assets/video/video-educativo.mp4'
(fetchAndCacheOnce): Failed to execute 'put' on 'Cache': Partial response
(status code 206) is unsupported
```

Ese error deja el Driver del Service Worker en `EXISTING_CLIENTS_ONLY` (degradado);
desde ese momento las navegaciones offline reciben un `504 Gateway Timeout` sintético
del propio SW (`ngsw-worker.js`) y fallan con `net::ERR_HTTP_RESPONSE_CODE_FAILURE`.
La app funciona igual con el video fuera del SW: en la APK va dentro del APK y lo sirve
el servidor local de Capacitor; en la PWA web el navegador pide el MP4 directamente al
servidor.

Por eso `ngsw-config.json` mantiene el patrón original sin `mp4`:
`/**/*.(svg|cur|jpg|jpeg|png|apng|webp|avif|gif|otf|ttf|woff|woff2|vtt)`.

## Diferencias de los 40 pasos respecto al E2E web

Los **40 pasos son los mismos**, en el mismo orden y con los mismos títulos salvo el
29. Solo cambian los mecanismos de lectura/escritura y algunas esperas por la
asincronía de nativo:

| Paso | En web | En APK |
| --- | --- | --- |
| 2, 12, 33, 40 (claves, sesión) | `localStorage` con prefijo del ambiente | Secure Storage (`login`, `user:*`), SQLite (resto de datos) y `localStorage` (logs) según corresponda. |
| 16 (subtitulos VTT) | `setInputFiles` | `File` + `DataTransfer` dentro de la página. |
| 27 (modo sin conexión) | Navegación por la app | Igual, navegando con `navigateInApp` dentro del bloque sin red y **esperando** (hasta 15 s) a que Progreso muestre `83 %` cargado desde SQLite. |
| 28 (certificado duplicado tras recargar) | Huella `fp:certificate:` en `localStorage` | Huella en `syncedOps` dentro de **SQLite** (mismo mecanismo de la app en nativo). |
| 29 (PDF) | Descarga de navegador (`%PDF-`) | Selector nativo `documentsui` + `uiautomator` + toque SAVE; verifica archivo en el teléfono y lo copia con `exec-out`. Título del paso: `Certificado: PDF nativo (selector de documentos) sin escribir en Supabase`. |
| 32 (exportar logs) | Descargas de navegador | Lectura con el plugin `Filesystem` de los archivos exportados en el dispositivo. |
| 33 (reintento de ID) | Escribe en `localStorage` y recarga | Escribe `pendingSyncQueue` en SQLite y recarga esperando la conexión abierta. |
| 40 (sesión expirada) | Escribe `login` con `expires = Date.now() - 1000` en `localStorage` | Escribe `login` en Secure Storage con `expires = reloj de la WebView - 60 s` (evita el desfase entre el reloj del PC y el del teléfono). |

## Cómo decide `RESULTADO: OK` y qué cuenta como fallo

Como en el E2E web, cada paso se envuelve en `check(nombre, fn)` que captura el
error y sigue con el siguiente (no se detiene en el primer fallo), y el veredicto
final se calcula al terminar:

```text
fallos = pasos con ok=false
       + pageErrors.length              (excepciones JS no capturadas en la WebView)
       + unexpectedFailed.length        (peticiones fallidas no clasificadas)
       + unexpectedHttp.length          (HTTP >= 400 no esperadas)
       + unexpectedConsole.length       (errores de consola no esperados)
```

Clasificación de errores de consola/red que **no** cuentan como fallo (se listan
aparte con su cantidad):

1. **Sondeo de conectividad**: la app actual sondea
   `HEAD https://<proyecto>.supabase.co/storage/v1/version?probe=<nonce>`
   (`NetworkService`) con `mode: 'cors'`; el endpoint responde **200** sin
   credenciales y con `Access-Control-Allow-Origin: *`, por lo que el estado HTTP
   es legible (200 = en línea, 5xx = servicio no disponible) y no deja errores en
   consola. El script acepta además los `401`/`504` de sondeo de las APK anteriores
   (que sondeaban `/rest/v1/?probe=...`) y los `504` transitorios del gateway en
   cualquiera de las dos rutas (`expectedHttp` / `probeConsole`), contándolos aparte
   en `Mensajes de consola del sondeo de conectividad (esperados): N`.
2. **Cancelaciones por recarga** (`net::ERR_ABORTED` en `failedRequests`): al
   recargar completa la página (`openPage`) se abortan chunks o imágenes en vuelo.
3. **Cortes transitorios de conexión** (`ERR_CONNECTION_RESET`,
   `ERR_CONNECTION_REFUSED`, `ERR_EMPTY_RESPONSE`, `ERR_INTERNET_DISCONNECTED`,
   `ERR_SOCKET_NOT_CONNECTED` en peticiones fallidas, y los de consola
   equivalentes): se reportan como "Incidencias de red transitorias" y no cuentan
   como fallo.
4. **Avisos de portada por defecto de `<video>` en la WebView de Android (ya no
   se eximen)**: cuando un `<video>` no tiene `poster`, la WebView pide la imagen
   interna `android-webview-video-poster:default_video_poster/...` desde el origen
   `https://localhost` y Chromium la bloquea por CORS, dejando un error de consola
   `Access to image at 'android-webview-video-poster:...' ... blocked by CORS
   policy`, un `Failed to load resource: net::ERR_FAILED` y una petición fallida.
   La app ya define `poster="assets/video-poster.svg"` en el `<video>` de Módulos
   (rama `fix/e2e-apk-findings`), así que estos avisos **deben ser 0**: desde esa
   rama ya no se eximen y, si reaparecen, cuentan como fallo (útil para detectar
   regresiones). Una APK anterior sin `poster` (1.0.293/1.0.296) mostraría 15
   avisos por corrida y fallaría con este criterio.

## Evidencias generadas

Cada corrida crea `%TEMP%\ova-nequi-e2e-<fecha-iso>\` en el equipo que ejecuta la
prueba, con las mismas capturas del E2E web (más las del modo offline
`10-offline-sincronizado.png` y `10a-offline-encolado.png` cuando el paso offline
completa) y:

- `resumen.json`: los 40 `results` (`name`, `ok`, `detail`), `apiWrites`
  (respuestas `POST` con su HTTP), `apiRequests` (intentos `POST`), `syncedOps` al
  final, `skippedSyncLogs` (omisiones por idempotencia con `id`, `tipo`, `usuario`),
  `logsClearedAfterCapture: true`, consola/errores/peticiones/HTTP y además
  específicos de APK:
  - `device`: `serial`, `kind` (`physical`/`emulator`), `manufacturer`, `model`,
    `android`, `sdk`, `package`, `environment`, `installedVersionName` e
    `installedVersionCode` (leídos de `dumpsys package` al final);
  - `database`: nombre de la BD SQLite;
  - `logcat`: ruta de `logcat.txt`.
  - Nota: `memory` (`totalMb`/`freeMb`) mide la **RAM del PC** que ejecuta Node
    (`node:os`), no la memoria del teléfono.
- `logs-aplicacion.json`: todos los logs internos (`LoggingService`) capturados en
  el paso 37, **antes** de que el paso 38 ("Limpiar registros") los borre en el
  dispositivo.
- `certificado-nequi.pdf`: copia exacta del PDF guardado en el teléfono.
- Las exportaciones de logs en JSON, TXT y CSV de los pasos 32 se copian también a
  la carpeta de evidencias cuando se leen desde el dispositivo.
- `logcat.txt`: volcado reciente de `adb logcat -d -t 4000` filtrado por líneas que
  mencionan el paquete de la app o `Capacitor`, `chromium`, `FATAL`,
  `AndroidRuntime` (para descartar crashes nativos).

## Registro de las corridas de validación (24 y 25 de diciembre de 2026)

### Corrida final con la APK `1.0.993-local-integration` (25/12/2026)

APK local `1.0.993-local-integration` (versionCode 993) compilada con
`:app:assembleIntegrationDebug` desde la rama `fix/ngsw-video-206` (que parte de
`origin/Integration` `ef47164`, merge del PR #110).

| Entorno | Comando | Pasos | Errores de consola | Errores de página | HTTP >= 400 | Duración | Evidencias |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TECNO KN8 (Android 16, SDK 36) | `npm run test:e2e:apk:guard -- -Serial <serial>` | **40/40 OK** (`RESULTADO: OK`, exit 0) | 1 (`504` transitorio del sondeo `/storage/v1/version`, clasificado) | 0 | 1 (el mismo `504`) | 205 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-09-16-432Z` · log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-150914.log` |
| Emulador `emulator-5554` (Android 17, SDK 37) | `npm run test:e2e:apk:guard -- -Serial emulator-5554 -SkipScreenCheck` | **40/40 OK** (`RESULTADO: OK`, exit 0) | 1 (`504` transitorio del sondeo, clasificado) | 0 | 1 (el mismo `504`) | 559 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-13-01-166Z` · log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-151258.log` |
| Web (servidor estático local con soporte de `Range`, `206 Partial Content`, `http://127.0.0.1:8090`) | `E2E_ENVIRONMENT=Integration E2E_BASE_URL=http://127.0.0.1:8090 node scripts/e2e-web-smoke.mjs` | **40/40 OK** (`RESULTADO: OK`, exit 0) | **0** | 0 | 0 | ~185 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T20-04-03-348Z` · log `%LOCALAPPDATA%\Temp\opencode\e2e-web-integration.log` |

- En las tres: 9 `POST` HTTP 201, 9 intentos, 5 omisiones de idempotencia,
  `syncedOps` 18.
- TECNO KN8: logs internos 1105 entradas (`info=53`, `debug=1052`) sin `error`;
  28 `ERR_ABORTED`; 0 avisos de portada de video; PDF nativo de 4710 bytes;
  exportaciones JSON 989 / TXT 214 205 / CSV 990; sesión expirada OK en ambas
  variantes (recarga y página abierta).
- Emulador: logs internos 1205 entradas (`info=52`, `debug=1153`) sin `error`;
  153 `ERR_ABORTED`; 0 avisos de portada de video; PDF nativo de 4710 bytes;
  exportaciones JSON 1078 / TXT 239 767 / CSV 1080.
- Web local: 5 peticiones fallidas `ERR_ABORTED` (video local al navegar); el
  Service Worker quedó en `Driver state: NORMAL` (comprobado con `/ngsw/state`).
- Tras las corridas: `adb forward --list` vacío en ambos dispositivos;
  `/sdcard/window.xml` y `/data/local/tmp/ova-e2e-window.xml` inexistentes;
  archivos de prueba de las corridas borrados en teléfono y emulador.
- La corrida del E2E web contra `Integration` `ef47164` (antes de este fix) falló
  2/2 en el paso 27 por el hallazgo Q; queda pendiente repetirla cuando este PR se
  fusione y Jenkins despliegue.

### Corrida final de la rama `fix/e2e-apk-findings` (25/12/2026)

APK local `1.0.992-local-integration` (versionCode 992) compilada con
`:app:assembleIntegrationDebug` tras aplicar los hallazgos K, L, M y O:

| Entorno | Comando | Pasos | Errores de consola | Errores de página | HTTP >= 400 | Duración | Evidencias |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TECNO KN8 (Android 16, SDK 36) | `npm run test:e2e:apk:guard -- -Serial <serial>` | **40/40 OK** (`RESULTADO: OK`, exit 0) | **0** | 0 | 0 | 200 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-19-08-975Z` · log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-131907.log` |
| Emulador `emulator-5554` (Android 17, SDK 37) | `npm run test:e2e:apk:guard -- -Serial emulator-5554 -SkipScreenCheck` | **40/40 OK** (`RESULTADO: OK`, exit 0) | **0** | 0 | 0 | 569 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-22-42-265Z` · log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-132238.log` |
| Web (build local en `http://127.0.0.1:8090`) | `E2E_ENVIRONMENT=Integration E2E_BASE_URL=http://127.0.0.1:8090 node scripts/e2e-web-smoke.mjs` | **40/40 OK** (`RESULTADO: OK`, exit 0) | 1 (`504` transitorio del sondeo, clasificado) | 0 | 1 (el mismo `504` del sondeo) | 208 s | `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-32-19-775Z` · log `%LOCALAPPDATA%\Temp\opencode\e2e-web-integration.log` |

- En las tres corridas: 9 `POST` HTTP 201 (`surveys=3`, `simulations=4`,
  `certificates=2`), 9 intentos `POST`, 5 omisiones de idempotencia y `syncedOps`
  con 18 entradas.
- TECNO KN8: logs internos 1112 entradas (`info=53`, `debug=1059`) sin `error`;
  PDF `/sdcard/Download/certificado-nequi (19).pdf` (4710 bytes, `%PDF-`) sin
  escrituras en Supabase; exportaciones JSON 996 entradas, TXT 215 600 caracteres y
  CSV 997 filas; 25 peticiones `ERR_ABORTED` por recargas.
- Emulador: logs internos 1193 entradas (`info=52`, `debug=1141`) sin `error`;
  PDF `/sdcard/Download/certificado-nequi (1).pdf` (4710 bytes); exportaciones JSON
  1059 entradas, TXT 234 555 caracteres, CSV 1060 filas; 149 `ERR_ABORTED`.
- Web local: 5 peticiones fallidas `ERR_ABORTED` (incluye el video local al navegar);
  el único error de consola fue
  `504 HEAD https://veuiarvqulhtufdedbay.supabase.co/storage/v1/version?probe=...`
  (respuesta transitoria del gateway de Supabase, clasificada como sondeo esperado).
- Tras las corridas: `adb forward --list` vacío en ambos dispositivos
  (`E2E_KEEP_FORWARD` no se definió), `/sdcard/window.xml` y
  `/data/local/tmp/ova-e2e-window.xml` no existen en ninguno, y se borraron los
  archivos de prueba que estas corridas dejaron en `Download` y `Documents/OVA-Nequi`
  (PDF `(19)` y 3 logs en el teléfono; PDF `(1)` y 3 logs en el emulador).
- La corrida con la APK `1.0.991-local-integration` (sección siguiente) fue la
  validación intermedia; en una de sus corridas apareció el hallazgo J (selector de
  documentos lento), corregido en `a9982d0`.

### Corrida del 25/12/2026 con el lanzador (verde)

- Dispositivo: **TECNO KN8**, serial `<serial>`, tipo `physical`, Android
  **16** (SDK 36).
- APK: `io.github.gustavof16.ovanequi.integration`,
  `versionName=1.0.296-integration`, `versionCode=296` (GitHub Actions run #296
  del commit `95a887a` de `Integration`), *debuggable*.
- Comando: `npm run test:e2e:apk:guard -- -Serial <serial>`
  (`scripts/run-e2e-apk.ps1`).
- Duración: **204 s**. Salida: **`RESULTADO: OK`**, código `0`, **40/40 pasos OK**.
  El lanzador imprimió un latido cada 15 s, no tuvo que suspender la corrida y
  retiró el `adb forward` al terminar (`adb forward --list` quedó vacío).
- Escrituras HTTP 201: **9** (`surveys=3`, `simulations=4`, `certificates=2`);
  intentos `POST`: **9**; omisiones de idempotencia: **5**; `syncedOps`: 18.
- Errores de página: **0**. Logs internos de la app: **1103 entradas**
  (`info=52`, `debug=1051`), 0 de nivel `error`.
- PDF nativo: `/sdcard/Download/certificado-nequi (21).pdf` (4710 bytes, cabecera
  `%PDF-`), sin escrituras en Supabase. Exportaciones nativas: JSON 987 entradas,
  TXT 215 068 caracteres y CSV 988 filas.
- Clasificados aparte: 62 mensajes/HTTP `401` del sondeo de conectividad, 15
  avisos de la WebView por la portada por defecto de los videos (10 de consola + 5
  peticiones fallidas), 0 incidencias de red transitorias.
- Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T15-32-46-136Z` (33
  archivos) y log completo `%LOCALAPPDATA%\Temp\e2e-apk-20261225-103244.log`.
- Nota: esta corrida se hizo con la versión anterior del script, que eximía los 15
  avisos de portada de video de la APK `1.0.296-integration` (sin `poster`). Desde
  la rama `fix/e2e-apk-findings` esos avisos ya cuentan como fallo.

### Corrida del 24/12/2026 sin lanzador (verde)

- Dispositivo: **TECNO KN8**, serial `<serial>`, tipo `physical`, Android
  **16** (SDK 36), WebView 159, batería 74 %, pantalla despierta y desbloqueada.
- APK: `io.github.gustavof16.ovanequi.integration`, `versionName=1.0.293-integration`,
  `versionCode=293`, compilada desde `Integration` (`eb9cece`), *debuggable*.
- Duración total de la corrida: **195 s**. Salida: **`RESULTADO: OK`**, código `0`.
- Pasos: **40 OK / 40** (tabla resumida de lo más representativo):

| Bloque | Resultado obtenido |
| --- | --- |
| Ambiente y claves | `ova-nequi:integration:`; Supabase solo `veuiarvqulhtufdedbay.supabase.co`; localStorage solo sesión/logs de diagnóstico; SecureStorage `login, user`; SQLite 1 clave al inicio de sesión. |
| Guards, registro y login | Las 8 rutas privadas redirigen a `/login` sin sesión; validaciones de registro y login OK; correo en mayúsculas normalizado; sesión persiste tras recargar. |
| PWA y navegación | Service worker `https://localhost/ngsw-worker.js` activo; manifest con 8 iconos; 6 tarjetas del menú navegan. |
| Módulos | VTT válido aceptado y no-VTT rechazado; enviar dinero, recibir pagos (3 intentos) y pagar servicios (crucigrama y sopa) completados; progreso del bloque al 100 %. |
| Simulación, encuesta e idempotencia con red | Simulación válida e historial duplicado permitido; encuesta duplicada omitida sin `POST` y con log `Envío omitido, ya sincronizado`. |
| Modo sin conexión (paso 27) | Cola de 6 elementos offline → al reconectar insertados `encuesta=1, simulaciones=2, certificado=1` y **2 duplicados omitidos**; banner/chip "Sin conexión" → "En línea" y toast `Conexión restaurada`. |
| Certificados y PDF | Certificado duplicado tras recargar omitido sin `POST` nuevo; PDF nativo guardado en `/sdcard/Download/certificado-nequi (20).pdf` (**4710 bytes**, `%PDF-`) y copiado al PC, **sin escrituras en Supabase**; certificado con otro nombre/fecha insertado (`certificates 1 → 2`, 2 huellas `fp:certificate`). |
| Progreso y preferencias | 83 % antes del certificado, 100 % y 7/7 bloques al final. Modo oscuro, tamaños `text-large`/`text-small`/`text-medium` y eco on/off persistidos. Exportados JSON (**980 entradas**), TXT (**213 142 caracteres**) y CSV (**981 filas**). |
| Reintento de ID | Elemento `be1f87ff…` reintroducido en la cola: omitido sin `POST` nuevo y cola vacía. |
| Segundo usuario | Preferencias propias, progreso aislado 0 %, vista previa editable, certificado bloqueado sin `POST` ni descarga; otro usuario con el mismo contenido sí se inserta (3 `POST` de surveys acumulados, 3 huellas `fp:survey`). |
| Logs internos y cierre | Logs internos: **1097 entradas (`info=52`, `debug=1045`), 0 de nivel `error`**. Limpieza de registros OK. Logout con cancelar/confirmar OK. Sesión expirada redirige a `/login` y deja `login` vacío. |
| Totales finales | Escrituras HTTP 201: **9** (`surveys=3`, `simulations=4`, `certificates=2`); intentos `POST`: **9** (ningún intento desperdiciado en duplicados); `syncedOps`: 18; omisiones por idempotencia: **5**; errores de página: **0**. |
| Clasificados aparte | Sonda 401: 59 consola / 59 HTTP >= 400. Avisos de la WebView por portada de video: **15** (10 consola + 5 peticiones fallidas). Peticiones fallidas totales: 23 (5 portada + 18 `ERR_ABORTED`). |

Evidencias locales de esa corrida (en la máquina donde se ejecutó):
`%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-24T19-40-53-471Z` (33 archivos) y
`%LOCALAPPDATA%\Temp\opencode\e2e-apk-tecno.log`.

### Corrida del 25/12/2026 en emulador con la rama `fix/e2e-apk-findings` (verde)

Validación de todas las correcciones de los hallazgos con una APK compilada
localmente desde la rama:

- Dispositivo: `emulator-5554`, `Google sdk_gphone16k_x86_64`, Android **17**
  (SDK 37), tipo `emulator`.
- APK: `io.github.gustavof16.ovanequi.integration`,
  `versionName=1.0.991-local-integration`, `versionCode=991` (compilada con
  `:app:assembleIntegrationDebug` tras aplicar los commits de la rama).
- Comando: `npm run test:e2e:apk:guard -- -Serial emulator-5554 -SkipScreenCheck`.
- Duración: **705 s** (emulador más lento). **40/40 pasos OK**, `RESULTADO: OK`,
  exit `0`.
- **0 avisos** de la WebView por portada de video (antes 15): confirma la portada
  local `poster="assets/video-poster.svg"` y que el aviso ya no se exime.
- 0 errores de página, 0 `warn`/`error` en los logs internos (1221 entradas:
  `info=52`, `debug=1169`), `logcat` (1180 líneas) sin `FATAL`/`AndroidRuntime`.
- 9 `POST` HTTP 201, 9 intentos, 5 omisiones de idempotencia, `syncedOps` 18.
- 1 error de consola/HTTP: un `504 (Gateway Timeout)` transitorio del gateway de
  Supabase sobre el sondeo `/storage/v1/version?probe=...`; 141 `ERR_ABORTED` por
  recargas (emulador lento). Todos clasificados, 0 incidencias no esperadas.
- El paso 40 validó las dos variantes: expiración detectada al recargar `/home`
  (guarda) y expiración detectada con la página de Configuración ya abierta sin
  navegar (interruptor de modo oscuro) → `/login` y toast "Sesión expirada".
- Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T17-40-14-255Z` y log
  `%LOCALAPPDATA%\Temp\e2e-apk-20261225-124010.log`.

Corridas intermedias de la misma rama:

- Con la APK local `1.0.990-local-integration` (versionCode 990), antes de ampliar
  el paso 40 y quitar la exención del poster: **40/40 OK**, 628 s, 0 avisos de
  portada de video. Evidencias:
  `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T16-37-14-715Z`.
- Una corrida con `1.0.991-local-integration` falló en el paso 29 porque la barra
  inferior del selector de documentos (`SAVE`) tardó en renderizarse y el dump se hizo
  demasiado pronto; el selector quedó abierto tapando la WebView y los pasos siguientes
  se bloquearon hasta que el guardián de silencio (330 s) suspendió la corrida con
  código 124. Se corrigió en el script (`a9982d0`): el paso 29 sondea la jerarquía
  hasta 25 s y, si no encuentra Guardar, pulsa Atrás para cerrar el selector antes de
  fallar. Evidencias: log `%LOCALAPPDATA%\Temp\e2e-apk-20261225-122341.log`.

E2E web contra el build local de la rama (`www` servido en `http://127.0.0.1:8090`,
`E2E_ENVIRONMENT=Integration E2E_BASE_URL=http://127.0.0.1:8090`): **40/40 pasos OK**,
`RESULTADO: OK`, exit 0, 198 s, **0 errores de consola**, 0 errores de página, 0
respuestas HTTP >= 400, 9 `POST` HTTP 201, 8 peticiones fallidas `ERR_ABORTED`.
Evidencias: `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T17-52-18-945Z` y log
`%LOCALAPPDATA%\Temp\opencode\e2e-web-integration.log`.

### Primera corrida (35/40) y causa de los fallos

La primera corrida completa en el TECNO KN8 terminó con 35/40 pasos OK y
`RESULTADO: FALLOS (21)`. Conviene documentar qué pasó para no confundir un fallo
de *harness* con un fallo de la app:

| Paso que falló | Lo que mostró | Causa real (en la prueba, no en la app) | Corrección aplicada al script |
| --- | --- | --- | --- |
| 27 Modo sin conexión | `el progreso sin conexión debería ser 83%: 0%` | Leía `.progress-value` inmediatamente; en APK el mapa llega asíncronamente desde SQLite. | Esperar hasta 15 s a que el texto valga `83%` (`waitForCondition`). |
| 28 Certificado duplicado con red | `se reenvió el certificado duplicado: certificates 0 → 1` | **Fallo en cascada del 27**: al abortar el offline antes de guardar el certificado en cola, no existía el certificado original; el primer guardado del 28 sí era legítimo. | Ninguno específico: quedó corregido al arreglar el 27. |
| 33 Reintento de un ID ya sincronizado | `page.evaluate: Query: database ova_nequi_db_integration not opened` | Justo tras recargar (`openPage`), `waitForCondition` consultó `pendingSyncQueue` antes de que la app terminara `initDB()`/`open()`. | `waitAppDatabase()` en `readSqlite`, `writeSqlite` y `listSqliteKeys`. |
| 37 Logs internos sin errores | `errores en el log: Mensaje de consola` | La única entrada `error` del log de la app era el `console.error` que el puente de Capacitor hizo al rechazar la consulta fallida del paso 33 (`{message: Query: database ... not opened}`). El mismo intento fallido de la prueba contaminó el log interno. | Se resolvió con `waitAppDatabase()` (en la corrida verde: 1097 entradas, 0 errores). |
| 40 Sesión expirada (24 h) | `Timeout 15000ms` esperando `**/login`; URL quedó en `/home` | El reloj del teléfono está **1,54 s atrasado** respecto al PC (medido con `date` del teléfono). La prueba escribió `expires = reloj_PC - 1 s` y la app lo comparó con `Date.now()` **del teléfono**: en el instante de la guarda la sesión seguía "vigente". Más tarde otra llamada a `loadLogin()` (por ejemplo al sincronizar o cargar la bienvenida) sí la vio vencida y la borró, pero sin redirigir. | Calcular `expires` con el `Date.now()` de la WebView menos 60 s. |

Desglose de `FALLOS (21)` de aquella corrida: 5 pasos fallidos + 11 errores de
consola no excluidos (5 CORS de portada + 5 `ERR_FAILED` de portada + 1 `Query:
database ... not opened` del paso 33) + 5 peticiones fallidas `ERR_FAILED` de la
portada de video = **21**.

## Datos y archivos que deja la prueba (y limpieza segura)

Cada corrida escribe **datos ficticios reales en el Supabase del ambiente de la
APK** (en las corridas citadas, Integration `veuiarvqulhtufdedbay`), con datos
ficticios y RLS intacto:

- dos usuarios de prueba: la cuenta Gmail E2E del ambiente
  (`ovanequi.integration.e2e@gmail.com` en Integration) y su alias `+usuario2`
  (`ovanequi.integration.e2e+usuario2@gmail.com`), más su perfil local/nativo y
  registro de usuario asociado. La contraseña vigente de Supabase Auth se
  suministra por `OVA_E2E_PASSWORD_<AMBIENTE>` y nunca se guarda en el repo ni
  en evidencias;
- **3 filas en `surveys`** (A `si/si`, A `no/no` y B `si/si`);
- **4 filas en `simulations`** (dos de `50000` y dos de `25000`: las simulaciones
  son historial y a propósito no se deduplican por contenido);
- **2 filas en `certificates`** (original y con nombre/fecha editados).

Los checks A1 de la APK verifican además que cada `POST` lleva Bearer JWT (no la
clave publishable), que `user_id` = `sub` = `remoteUserId`, que INSERT/SELECT
anónimos, SELECT autenticado e INSERT con `user_id` ajeno son rechazados, que el
cambio de usuario registra `auth: sesion-anterior-cerrada` (W6), que la sesión
local y remota persiste tras `force-stop` y relanzamiento, que el `logcat` no
contiene `FATAL EXCEPTION` de la APK y que tras el logout no queda
`sb-*-auth-token` en la WebView. Antes de escribir `resumen.json` y
`logs-aplicacion.json` se verifica P8 (sin contraseña, clave publishable, JWT ni
tokens).

Nunca se usa ni se guarda en el repo la Secret Key de Supabase: la aplicación usa
sus credenciales públicas (`anon` / publishable) y las políticas RLS habituales.

En el **teléfono**, además:

- Al empezar cada corrida ejecuta `pm clear <pkg>`: **borra los datos locales de
  esa APK** (usuarios locales, progreso y sesión de ese `applicationId` en ese
  dispositivo). No toca otros paquetes (`main` o `laboratory` si están instalados
  aparte) ni la memoria interna compartida (`Download`, `Documents`).
- En `/sdcard/Download/` queda cada PDF guardado (`certificado-nequi (N).pdf` con
  numeración incremental). La prueba no lo borra después porque el archivo lo creó
  el selector del sistema y puede ser útil como evidencia.
- En `/sdcard/Documents/OVA-Nequi/` quedan los `.json`, `.txt` y `.csv` exportados
  (`ova-nequi-logs-<marca>.json|txt|csv`).
- El `adb forward tcp:9222` se retira al terminar (salvo `E2E_KEEP_FORWARD=1` o
  `-KeepForward`), así que no queda túnel abierto.
- La app queda abierta en la última pantalla (`/login` tras el paso de sesión
  expirada).

Para limpiar **solo los archivos de nuestras corridas** del teléfono (ejemplo con
las del 24 y 25/12/2026: PDF `(19)`, `(20)` y `(21)`, y exportaciones con marcas
UTC `2026-12-24T19-31-*`, `2026-12-24T19-43-*` y `2026-12-25T15-35-*`), sin tocar
PDF ni logs anteriores:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
$s = '<serial>'
# OJO: toda la orden remota entre comillas dobles y el nombre del PDF entre
# comillas simples DENTRO de ellas (el nombre tiene espacios y paréntesis).
& $adb -s $s shell "rm -f '/sdcard/Download/certificado-nequi (19).pdf' '/sdcard/Download/certificado-nequi (20).pdf' '/sdcard/Download/certificado-nequi (21).pdf'"
& $adb -s $s shell "rm -f /sdcard/Documents/OVA-Nequi/ova-nequi-logs-2026-12-24T19-31-* /sdcard/Documents/OVA-Nequi/ova-nequi-logs-2026-12-24T19-43-* /sdcard/Documents/OVA-Nequi/ova-nequi-logs-2026-12-25T15-35-*"
# Comprobar qué queda y retirar el reenvío CDP si existe
& $adb -s $s shell "ls /sdcard/Download/ | grep certificado-nequi"
& $adb -s $s shell "ls /sdcard/Documents/OVA-Nequi/"
& $adb -s $s forward --remove tcp:9222
```

En Windows PowerShell, escribir la orden remota como `adb shell rm -f
'/sdcard/Download/certificado-nequi (19).pdf'` **no funciona**: PowerShell
consume las comillas simples antes de pasar los argumentos a `adb` y el shell del
teléfono recibe el nombre sin comillas y responde
`/system/bin/sh: syntax error: unexpected '('`. La forma validada es la de
arriba (comillas dobles exteriores, simples interiores).

No uses `rm -f /sdcard/Download/certificado-nequi*` a ciegas en un teléfono de
desarrollo/personal: ahí pueden estar PDF generados manualmente en otras fechas.
Las filas de prueba de Supabase se pueden borrar desde el **dashboard de Supabase**
del ambiente (tablas `surveys`, `simulations`, `certificates`), filtrando por la
columna `user_email` con los correos `e2e.*@example.com` de las corridas
anteriores, o con las cuentas A1 `ovanequi.integration.e2e@gmail.com` y
`ovanequi.integration.e2e+usuario2@gmail.com` en Integration.

## Solución de problemas

| Síntoma | Causa probable | Qué hacer |
| --- | --- | --- |
| `Hay varios dispositivos conectados; define E2E_APK_SERIAL...` (exit 1 del `.mjs`) o `ESTADO=VARIOS_DISPOSITIVOS` (exit 2 del lanzador) | Hay teléfono y emulador encendidos a la vez. | Definir `$env:E2E_APK_SERIAL='...'` o pasar `-Serial`. |
| `El dispositivo ... no está conectado` / `SERIAL_NO_CONECTADO` (exit 2) | Se desconectó el USB, el teléfono pasó a `unauthorized` o el serial cambió. | `adb devices -l`, reconectar y aceptar el aviso de depuración USB en la pantalla del teléfono. |
| `No está instalada ninguna APK de OVA Nequi...` o `La APK ... no está instalada` | La APK debug no está instalada o se instaló otra flavor. | Instalar con `adb install -r` o `$env:E2E_APK_PATH='...'`; comprobar `E2E_APK_PACKAGE`. |
| `Hay varias APK de OVA Nequi instaladas (...)` | Conviven varios flavors en el dispositivo y no se indicó cuál probar. | Definir `$env:E2E_APK_PACKAGE='io.github.gustavof16.ovanequi.integration'` (o el flavor deseado) o usar el lanzador con `-Package`. |
| `ESTADO=TELEFONO_BLOQUEADO_O_APAGADO` (exit 3 del lanzador) | Pantalla apagada o lockscreen activo. | Encender y desbloquear el teléfono a mano (el script no lo hace por seguridad); en emuladores, `-SkipScreenCheck`. |
| `No apareció el socket webview_devtools_remote_... de ...` (tras hasta 180 s) | APK **release** (no debuggable), app que se cierra sola (crash nativo), u otra app en primer plano. | Usar la APK **debug** del ambiente; revisar `logcat` (`adb -s <serial> logcat -d \| Select-String AndroidRuntime`); comprobar que la app abre normalmente a mano. |
| `El endpoint CDP http://127.0.0.1:9222/json/list no respondió` | Puerto local 9222 ocupado por otro forward o proceso, o target aún no creado. | `$env:E2E_CDP_PORT='9223'` y volver a lanzar; revisar `adb forward --list`. |
| `La app no abrió la base de datos ... en 20 s` | La WebView no llegó a ejecutar `initDB()` (por ejemplo, app bloqueada en una pantalla nativa o recargándose en bucle). | Revisar qué pantalla tiene el teléfono (o la captura en evidencias); probar `E2E_APK_KEEP_DATA=1` para observar el estado conservado. |
| Falla el paso 29: `no se encontró el botón Guardar del selector` | El diálogo de Android tiene otro idioma o layout (p. ej. tablet/versión distinta de DocumentsUI), o el dispositivo es muy lento. | El paso sondea la jerarquía hasta 25 s (y pulsa Atrás para cerrar el selector si no lo encuentra, para no bloquear el resto). El mensaje de error lista los textos visibles del selector en ese teléfono; ajustar las expresiones de `findSaveNode` en `scripts/e2e-apk-smoke.mjs` si el layout es distinto. |
| Falla el paso 29 por reemplazo de archivo | No apareció el diálogo esperado o el botón tiene otro rótulo. | Revisar `13-final.png`/captura y `logcat`; el paso acepta `REPLACE/Replace/OK/Reemplazar`. |
| Falla el paso offline por timeout de "Sin conexión" | El dispositivo tardó en propagar el `setOffline` de CDP. | Normalmente es transitorio; comprobar Wi‑Fi/datos del teléfono y repetir la corrida. |
| Paso 40 falla intermitentemente con URL `/home` | Reloj del teléfono muy desfasado respecto al reloj de la WebView (no debería pasar desde que `expires` usa el reloj de la WebView). | Verificar hora automática en el teléfono (`date`) y que no se haya modificado el cálculo de `deviceNow`. |
| La corrida queda sin avanzar | Silencio por espera CDP o diálogo nativo inesperado tapando la WebView. | Usar `scripts/run-e2e-apk.ps1`: muestra el paso actual cada 15 s y suspende sola tras 60 s sin salida inicial o 330 s sin avance. |

## Análisis estático (SonarQube)

`sonar-project.properties` analiza únicamente `src` (`sonar.sources=src`,
`sonar.tests=src`). Los scripts de prueba de este documento
(`scripts/e2e-apk-smoke.mjs`), el E2E web (`scripts/e2e-web-smoke.mjs`) y el
lanzador (`scripts/run-e2e-apk.ps1`) no forman parte del bundle que se despliega y
quedan fuera del análisis de SonarQube; se validan con `node --check`, la ejecución
real de la suite y las corridas E2E en web, teléfono y emulador.

En el último análisis de Integration (`95a887a`, build Jenkins #55) el Quality Gate
quedó en **OK** con 0 incidencias abiertas: el export contiene 37 incidencias y las
37 están `CLOSED/FIXED`, ninguna en los scripts nuevos.

## Hallazgos y decisiones pendientes (para discutir después)

Ninguno de estos puntos impide que el E2E pase (40/40 en TECNO KN8 y 40/40 en
emulador). Estado tras la rama `fix/e2e-apk-findings`: los puntos 1, 2, 4, 5, 6, 8
y 9 quedaron corregidos o limpiados/validados; 3, 7 y 10 son informativos o
decisiones futuras. Los hallazgos adicionales A-P están en la sección siguiente: A-E,
G-J y K-P resueltos; F queda para limpieza manual del usuario.

### Lista original (corrida del 24/12/2026)

1. **Portada por defecto de `<video>` en la WebView (avisos CORS / `ERR_FAILED`) —
   resuelto (`461f7fb`).** El `<video>` de `src/app/pages/modulos/modulos.page.html`
   tiene `poster="assets/video-poster.svg"` (`src/assets/video-poster.svg`). En la
   APK local `1.0.992-local-integration` las corridas 40/40 en TECNO KN8 y emulador
   mostraron **0 avisos** (antes, 15 en TECNO KN8). El E2E ya no exime estos avisos
   (ver hallazgo I).
2. **Comportamiento cuando expira la sesión con la página ya abierta — resuelto
   (`b85944a`).** `StorageService.loadLogin()` emite `sessionExpired$` al cerrar una
   sesión vencida (además de registrarlo en el log como `login: Sesión expirada; se
   cierra la sesión`) y `AppComponent` muestra el aviso "Sesión expirada. Inicia
   sesión de nuevo." y navega a `/login` con `replaceUrl` si no está ya allí.
   Cubierto por pruebas unitarias y por el paso 40 ampliado (ver hallazgo H).
3. **Desfase de reloj entre PC y teléfono.** Medido el 24/12 y de nuevo el 25/12:
   el TECNO KN8 iba **−1,489 s / −1,586 s / −1,572 s** respecto al PC y el
   emulador `emulator-5554` **−38,791 s**. Para el paso 40 ya se calcula `expires`
   con el reloj de la WebView del dispositivo menos 60 s. No requiere cambios en la
   app; si se añaden pruebas que comparen fechas entre PC y dispositivo, usar
   `page.evaluate(() => Date.now())` o márgenes holgados.
4. **Estado inicial durante la apertura de SQLite — resuelto (`e1d824d`,
   `812c301`).** (a) `StorageService.init()` comparte la promesa de inicialización en
   curso (`initPromise` + `runInit()`), de modo que una segunda operación espera en
   vez de usar `DatabaseService` antes de `createConnection`/`open()`. (b)
   `ProgresoPage` muestra "Cargando tu progreso…" hasta terminar de leer SQLite, en
   lugar del `0 %` / "No iniciado" transitorio. Con pruebas unitarias nuevas para
   ambos.
5. **Acumulación de archivos en el teléfono de pruebas — limpiado.** Se borraron
   los 12 archivos generados por nuestras corridas en el TECNO KN8: PDF `(19)`,
   `(20)` y `(21)` en `Download`, y 9 exportaciones en `Documents/OVA-Nequi`
   (marcas `2026-12-24T19-31-*`, `2026-12-24T19-43-*` y `2026-12-25T15-35-*`).
   Se conservaron los 19 PDF anteriores (`certificado-nequi.pdf` y `(1)`…`(18)`).
   También se corrigió el comando de limpieza de este documento (`da22eca`). No se
   implementó una opción de limpieza automática en el lanzador.
6. **Validación en emulador — hecha el 25/12/2026.** APK local
   `1.0.992-local-integration` (versionCode 992) en `emulator-5554` (Android 17, SDK
   37), con el lanzador y `-SkipScreenCheck`: **40/40 OK**, `RESULTADO: OK`, exit 0,
   569 s, **0 avisos de portada de video**, 0 errores de página, logs internos sin
   errores y `logcat` sin `FATAL`/`AndroidRuntime`. Evidencias:
   `%LOCALAPPDATA%\Temp\ova-nequi-e2e-2026-12-25T18-22-42-265Z` y log
   `%LOCALAPPDATA%\Temp\e2e-apk-20261225-132238.log`. La misma APK se validó en el
   TECNO KN8 (40/40, 200 s, 0 errores de consola).
7. **Lanzador multiplataforma y CI — sin cambios (opcional).**
   `scripts/run-e2e-apk.ps1` sigue siendo específico de Windows (`cmd.exe`,
   `taskkill`) y el E2E no se ejecuta en Jenkins ni en GitHub Actions. No es un fallo
   (el Jenkins de este proyecto corre en Windows). Si se quisiera ejecutar el E2E en
   CI: llevar los guardianes al `.mjs` en Node y decidir qué dispositivo/emulador
   usaría el pipeline.
8. **Cierre del `adb forward` al acabar — resuelto (`30d4535`, `f0c53a5`).** El
   `.mjs` registra el cierre al salir cuando crea el reenvío y ejecuta
   `adb forward --remove tcp:<cdpPort>`; con `E2E_KEEP_FORWARD=1` se conserva.
   El lanzador sigue retirándolo también en su bloque `finally`. Validado con un
   forward ficticio: `E2E_RESOLVE_ONLY=1` lo conserva, una corrida real lo retira
   al salir y `E2E_KEEP_FORWARD=1` lo conserva.
9. **Prioridad de paquete cuando conviven varios flavors instalados — resuelto
   (`e16ebdb`).** Sin `E2E_APK_PACKAGE` y con más de un paquete de OVA Nequi
   instalado (`integration`, `laboratory`, `main`), el script falla indicando los
   instalados en lugar de elegir Integration en silencio.
10. **Qué guarda la APK al borrar `login` (Secure Storage vs SQLite) — sin cambios
    (decisión).** Al leer `login` en nativo, si Secure Storage no tiene la clave la
    app consulta la fila histórica en SQLite y la migra. Hoy los datos van
    directamente a Secure Storage y no hubo `login` residual en SQLite; el respaldo
    es una migración intencional para usuarios que actualicen desde versiones
    previas y conviene conservarlo.

### Hallazgos adicionales revisados el 25/12/2026

| Id | Hallazgo | Estado |
| --- | --- | --- |
| A | El video educativo apuntaba a `https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4` (dependencia externa; sin Internet no se reproduce y el Service Worker no cacheaba `mp4`) | **Resuelto (`cc1af74`)**: copia local en `src/assets/video/video-educativo.mp4` (1 128 375 bytes), `<source src="assets/video/video-educativo.mp4">` y se quitó `crossorigin="anonymous"`. El `mp4` queda **fuera** del Service Worker (ver hallazgo Q). Validado en Chrome: `currentSrc` local, `readyState=4`, 0 peticiones externas |
| B | El sondeo de conectividad a `/rest/v1/?probe=...` devolvía 401 cada 20 s y dejaba errores en consola | **Resuelto (`f3986f3`)**: sondea `HEAD /storage/v1/version?probe=<nonce>`, que responde 200 sin credenciales. Validado: 0 errores de consola en el E2E web local; en el emulador solo un 504 transitorio del gateway. El E2E sigue aceptando los 401/504 de la ruta antigua para APK previas |
| C | El serial real del teléfono aparecía en 14 lugares de docs y ejemplo del lanzador | **Resuelto (`85c5c34`)**: reemplazado por `<serial>` |
| D | Ejemplos de `adb logcat` sin `-s <serial>` (fallan si hay teléfono y emulador conectados) | **Resuelto (`5c1c6c7`)**: ejemplos con `adb -s <serial> logcat` en `docs/33` y `docs/35` |
| E | SonarQube no analiza `scripts/` (`sonar.sources=src`) | **Decisión documentada (`6b5a9de`)**: los scripts de E2E no forman parte del bundle; se validan con `node --check` y ejecuciones reales. Quality Gate de `95a887a`: OK, 37 incidencias exportadas y 37 `CLOSED/FIXED`, 0 abiertas |
| F | Filas ficticias en Supabase (`e2e.*@example.com`): según los `resumen.json` locales, Integration 276 filas / 46 corridas (`surveys=97`, `simulations=115`, `certificates=64`), Laboratory 24 / 4 y main 18 / 3 (318 en total; no incluye la corrida fallida del 25/12 que no llegó a guardar `resumen.json`) | **Integration LIMPIO (31/12/2026)**: el conteo en el SQL Editor dio **0** filas `e2e.*@example.com` (las cifras anteriores venían de los `resumen.json` locales, no de la base) y **36** filas E2E con correo Gmail (13 surveys + 16 simulations + 7 certificates; sin correos reales) → borradas con `supabase/limpieza-filas-e2e.sql` (bloque 3b), conteo final **0/0/0**; las 2 cuentas Auth E2E se **conservan** en Integration (infraestructura de desarrollo, decisión del usuario). **Laboratory y main: pendientes**, paso a paso cuando Integration esté estable (revisar siempre el bloque 2 por si hay correos reales) |
| G | Estado de dispositivos tras las pruebas | **Limpiado**: teléfono TECNO KN8 con APK local `1.0.992-local-integration` (versionCode 992) y emulador `emulator-5554` con la misma APK; sin archivos de prueba nuestros en ninguno (se conservan los PDF previos del teléfono y el `certificado-nequi.pdf` de 9 bytes del emulador). Sin `adb forward` abiertos |
| H | El E2E no comprobaba el aviso de sesión expirada ni la redirección con la página ya abierta | **Resuelto (`dec55b2`)**: el paso 40 de `e2e-web-smoke.mjs` y `e2e-apk-smoke.mjs` verifica el toast "Sesión expirada" y repite el caso con Configuración abierta (interruptor de modo oscuro, sin navegar) → `/login`. Validado 40/40 en web local y emulador |
| I | El E2E de APK eximía los avisos `android-webview-video-poster:` | **Resuelto (`8ee7593`)**: la exención se retiró; si los avisos reaparecen, cuentan como fallo |
| J | El paso 29 (selector nativo del PDF) leía la jerarquía una sola vez: en emulador lento el botón `SAVE` apareció después, el selector quedó abierto tapando la WebView y la corrida se colgó hasta el guardián de 330 s (código 124) | **Resuelto (`a9982d0`)**: el paso 29 sondea la jerarquía hasta 25 s en busca de Guardar, espera hasta 5 s el diálogo de reemplazo y, si no encuentra Guardar, pulsa Atrás para cerrar el selector antes de fallar. Validado en emulador: paso 29 OK en las corridas finales |
| K | `E2E_RESOLVE_ONLY=1` borraba un `adb forward` ajeno al salir (el cierre se registraba antes del retorno temprano) | **Resuelto (`f0c53a5`)**: el cierre del forward se registra solo cuando `forwardDevtools()` crea el reenvío. Validado: con un forward ficticio, `E2E_RESOLVE_ONLY=1` lo conserva; una corrida real lo retira al salir (`adb forward --list` vacío) |
| L | El sondeo `mode: 'no-cors'` devolvía respuestas opacas (`status 0`) en la WebView y la rama de 5xx casi no se evaluaba | **Resuelto (`d58c08d`)**: `NetworkService` sondea con `mode: 'cors'` (el endpoint responde `Access-Control-Allow-Origin: *`). Validado en Chrome (`type: cors`, `status 200`, 0 errores de consola) y en las corridas finales de APK (0 errores de consola) |
| M | El resumen del lanzador omitía errores de consola/página, peticiones fallidas, HTTP >= 400, intentos POST, envíos omitidos y `syncedOps` | **Resuelto (`e9772db`)**: el filtro imprime todas esas líneas y se quitó la cláusula muerta `'conexion'`; validado en las corridas finales |
| N | Documentación con cifras/estado E2E desactualizados (README, docs/16, docs/17, tabla F) | **Resuelto en el commit de documentación**: README 249 pruebas / 95.97 % líneas / 95.11 % sentencias; docs/16 actualizado (82 Pester, E2E implementado); docs/17 249/95.97 %; tabla F con los totales actuales |
| O | `dumpUi()` dejaba `/sdcard/window.xml` en el dispositivo | **Resuelto (`29c6776`)**: usa `/data/local/tmp/ova-e2e-window.xml` y lo borra tras cada lectura; validado: no existe en teléfono ni emulador tras las corridas finales; se borraron los `/sdcard/window.xml` previos |
| P | Faltaba validar la APK final en el teléfono físico | **Hecho (25/12/2026)**: APK local `1.0.992-local-integration` en TECNO KN8 y en emulador: **40/40 OK** en ambos, 0 errores de consola y 0 errores de página; E2E web local **40/40 OK** (detalle en la corrida final) |
| Q | Añadir `mp4` al grupo `assets` de `ngsw-config.json` hacía que el Service Worker intentara cachear el video; con nginx (respuesta `206 Partial Content` a `Range`) la Cache API lanzaba `Partial response (status code 206) is unsupported`, el SW quedaba en `EXISTING_CLIENTS_ONLY` y fallaban las navegaciones offline con `504` sintético (E2E web contra Integration `ef47164`: 2/2 fallos en el paso 27) | **Resuelto (`2f0eed2`)**: se retira `mp4` del patrón de `assets`; validado con servidor local con soporte de `Range` (`206`): E2E web **40/40 OK, 0 errores de consola**, `/ngsw/state` en `NORMAL`; APK local `1.0.993-local-integration` **40/40 OK** en TECNO KN8 y emulador |
