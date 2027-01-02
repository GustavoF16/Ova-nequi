# 33 - Prueba E2E del curso (navegador visible y APK Android)

## Objetivo

Tener una prueba automatizada de extremo a extremo que recorra la aplicación
como un usuario real (registro, login, los cinco módulos obligatorios,
progreso local, logs internos y certificado) y muestre el proceso en el
navegador, además de validar que no haya errores en la aplicación web.

Incluye escenarios de duplicados con y sin conexión para comprobar la
idempotencia de la sincronización: encuesta y certificado no se insertan dos
veces, las simulaciones sí (son historial) y un elemento ya sincronizado no se
reenvía ni en petición HTTP.

Existen dos ejecutores que comparten los **mismos 40 pasos** y los mismos
criterios funcionales:

> **A1 (28/12/2026)**: desde la autenticación remota con Supabase Auth las
> suites ejecutan los 40 pasos originales + los checks A1 (JWT propio con
> `user_id = sub = remoteUserId`, negativas RLS incluido SELECT autenticado,
> todas las escrituras con JWT propio y 2 identidades, cambio de usuario W6,
> logout sin `sb-*-auth-token`). En la corrida validada del 28/12 fueron **44
> checks**; después se añadieron el check explícito W6 (45), el SELECT de filas
> propias T16 (46) y los scripts `scripts/e2e-auth-offline.mjs` (W1–W4, W13,
> W18) y `scripts/e2e-auth-password.mjs` (W7–W12, W18). Ver «Notas».

- `scripts/e2e-web-smoke.mjs` (`npm run test:e2e`): contra la **aplicación web
  desplegada** en Chrome/Chromium visible (`http://<ambiente>.localhost:<puerto>`).
  Es el que describe el cuerpo principal de este documento.
- `scripts/e2e-apk-smoke.mjs` (`npm run test:e2e:apk`): contra la **APK Android
  instalada** en un teléfono físico o emulador conectado por `adb`, controlando la
  WebView por CDP y validando SQLite, Secure Storage, el selector nativo del PDF
  y la exportación nativa de logs. Resumen en [E2E sobre la APK Android](#e2e-sobre-la-apk-android)
  y documentación completa en [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md).

A diferencia de las pruebas unitarias (`npm test`, Vitest), esta prueba:

- se ejecuta contra la aplicación **desplegada** y detecta sola el ambiente
  encendido (solo hay uno a la vez): lee `supabase/environments.json` y
  `scripts/environment-ports.ps1`, comprueba los puertos 8080/8082/8083 y usa el
  que responde;
- abre **Chrome visible** con cámara lenta configurable;
- escribe datos ficticios reales en Supabase (encuestas, simulaciones y
  certificados), porque completa los módulos.

## Uso

```bash
npm run test:e2e
# o directamente
node scripts/e2e-web-smoke.mjs

# elegir navegador del E2E web: chrome (por defecto), edge o firefox
E2E_BROWSER=firefox npm run test:e2e

# compatibilidad en los 3 navegadores (solo carga /login, no escribe datos)
node scripts/e2e-navegadores.mjs

# batería COMPLETA: todas las suites web × 3 navegadores + APK en el emulador,
# guardando el log de cada corrida y un resumen.json (siempre, haya o no fallos)
E2E_ENVIRONMENT=Integration node scripts/e2e-todos.mjs

# para la APK instalada en un teléfono o emulador (ver sección siguiente):
E2E_APK_SERIAL='<serial>' npm run test:e2e:apk
```

Requisitos del E2E web: la aplicación del ambiente desplegada y el navegador
instalado (Chrome, Edge o Firefox; para Firefox, `npx playwright install firefox`).

### Compatibilidad de navegadores

- **Chrome y Edge:** las 3 suites web pasan completas.
- **Firefox:** `context.setOffline(true)` cambia `navigator.onLine`, pero no
  garantiza por sí solo el bloqueo de las peticiones del Service Worker. Las
  suites smoke y auth offline ejecutan Firefox en un namespace de red aislado y
  cortan su proxy al simular la desconexión, manteniendo el Service Worker
  activo y el acceso al servidor local de la aplicación. No alteran la red
  del equipo. Requieren Linux con `unshare`, `ip` y namespaces de usuario
  habilitados; la URL de la aplicación debe ser HTTP en `localhost`,
  `*.localhost` o `127.0.0.1`. Si faltan estos requisitos, la prueba falla
  explícitamente en vez de simular un aislamiento incompleto. La prueba
  específica del aislamiento se ejecuta con
  `E2E_FIREFOX_ISOLATION_TEST=1 npx vitest run --config vitest.scripts.config.mts scripts/lib/e2e-firefox-network.spec.mjs`.
- El cambio de contraseña reconoce el error de red provocado por W8 solo cuando
  corresponde al PUT abortado; los demás errores CORS siguen siendo fallos.
- Firefox puede cerrar un canal de video con `NS_ERROR_PARSED_DATA_CACHED`
  al abandonar el recurso. El smoke conserva la incidencia en la evidencia y
  solo la clasifica como esperada si el video realmente se reprodujo; el
  mensaje del Service Worker debe corresponder al mismo recurso y a una
  cancelación cercana. Los demás errores siguen contando como fallos. Véase
  [ChannelMediaResource.cpp de Firefox](https://searchfox.org/firefox-main/source/dom/media/ChannelMediaResource.cpp).
- **APK:** el E2E corre en el emulador/dispositivo (WebView), independiente
  del navegador. La ventana del emulador se trae al frente automáticamente
  si existen `wmctrl`/`xdotool`.

Para el E2E de la APK no hace falta ambiente desplegado (usa el servidor local de
Capacitor `https://localhost`), solo `adb`, una APK **debug** instalada y el
teléfono con la depuración USB autorizada y la pantalla desbloqueada.

No hace falta recordar variables al promover: si Integration está desplegado
prueba Integration, si está Laboratory prueba Laboratory, y si está main prueba
producción, con su URL (`http://<ambiente>.localhost:<puerto>`), su prefijo local
(`ova-nequi:<ambiente>:`) y su Supabase. Para saber qué usaría sin ejecutar:

```powershell
$env:E2E_RESOLVE_ONLY='1'; node scripts/e2e-web-smoke.mjs
```

Los títulos de los pasos y el resumen muestran el **ambiente en prueba**, para
que la misma prueba sirva en los tres ambientes sin textos fijos.

| Variable | Default | Para qué |
| --- | --- | --- |
| `E2E_ENVIRONMENT` | detectado | Fuerza el ambiente (`main`, `Integration` o `Laboratory`) |
| `E2E_BASE_URL` | `http://<ambiente>.localhost:<puerto>` | URL del ambiente |
| `E2E_STORAGE_PREFIX` | `ova-nequi:<ambiente>:` | Prefijo local esperado |
| `E2E_SUPABASE_HOST` | host de `environments.json` | Host remoto esperado |
| `E2E_HEADLESS` | `0` | `1` para ejecución sin ventana (CI) |
| `E2E_SLOWMO` | 350 (visible) / 0 (headless) | Pausa entre acciones, en ms |
| `E2E_LOG_TAIL` | `100` | Entradas finales del log de la app que se imprimen; `0` = todas |
| `E2E_RESOLVE_ONLY` | `0` | `1` imprime la configuración resuelta y no ejecuta |

Las variables de URL/prefijo/host son opcionales: solo para forzar un valor
concreto (por ejemplo, probar un puerto distinto).

## E2E sobre la APK Android

Además del E2E web existe `scripts/e2e-apk-smoke.mjs` (`npm run test:e2e:apk`),
que recorre los **mismos 40 pasos** en la **APK debug instalada** (teléfono físico
o emulador conectado por `adb`) en lugar de en Chrome.

- Cómo se controla: lanza la app con `monkey` (tras un `pm clear` salvo
  `E2E_APK_KEEP_DATA=1`) y se conecta a la **WebView por CDP**
  (`adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` +
  `chromium.connectOverCDP`, reconectando si cambia el target).
- Qué almacenamiento toca: en la APK los datos de la app no están en
  `localStorage`, sino en **SQLite** (`CapacitorSQLite`, tabla `storage` de
  `ova_nequi_db_<namespace>`) y **Secure Storage** (`login` y `user:*`). La
  prueba lee y escribe con los propios plugins de la app desde la página
  (`Capacitor.Plugins.CapacitorSQLite` y `Capacitor.Plugins.SecureStorage`) y
  solo usa `localStorage` para los logs de diagnóstico y el eco de depuración.
- Qué es distinto al verlo correr: el PDF del certificado abre el **selector de
  documentos de Android** (`documentsui`); la prueba hace `uiautomator dump`,
  toca **Guardar** (y Reemplazar si aplica) con `input tap` y verifica el archivo
  real (`%PDF-` y tamaño) copiándolo del teléfono a las evidencias. La exportación
  de logs de Configuración lee los archivos generados con el plugin `Filesystem`.
- Ambiente: se deduce del **paquete instalado** (`.integration` → Integration,
  `.laboratory` → Laboratory, `io.github.gustavof16.ovanequi` → main); `baseUrl`
  es `https://localhost` (no hacen falta los contenedores Docker encendidos).
  Requiere `E2E_APK_SERIAL` cuando hay más de un dispositivo conectado y la
  pantalla del teléfono encendida y desbloqueada.

Uso rápido y lanzador supervisado:

```powershell
# Corrida directa (mismo formato de salida y evidencias que el E2E web)
$env:E2E_APK_SERIAL='<serial>'
npm run test:e2e:apk

# Solo ver qué dispositivo, paquete y ambiente resolvería (no toca nada)
$env:E2E_RESOLVE_ONLY='1'
npm run test:e2e:apk
Remove-Item Env:E2E_RESOLVE_ONLY

# Lanzador con latido cada 15 s y guardián: suspende solo (exit 124) si en el
# primer minuto no hay salida o si pasa >330 s sin avance. Retira el forward al salir.
npm run test:e2e:apk:guard -- -Serial <serial>
```

La documentación completa de este ejecutor (variables, variables que NO aplican
respecto al E2E web, detalles de cada paso, criterio exacto de `RESULTADO: OK` con
los avisos de portada de `<video>` de la WebView, datos que deja en el teléfono y
en Supabase, comandos de limpieza y solución de problemas) está en
[35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md).

## Qué valida

1. Carga inicial y redirección al login.
2. Claves de `localStorage` con el namespace del ambiente.
3. Que solo se hable con el Supabase del ambiente.
4. Guard de `/home` sin sesión.
5. Guard de `/certificados` sin sesión.
6. Guard del resto de rutas privadas (`/modulos`, `/enviar-dinero`, `/recibir-pagos`, `/pagar-servicios`, `/simulaciones`, `/encuestas`, `/configuracion`, `/progreso`).
7. Registro: validaciones de campos vacíos, faltantes de correo/contraseña, correo inválido, cédula inválida (5 y 11 dígitos), contraseña débil (7 caracteres, sin mayúscula, sin dígito) y contraseñas distintas.
8. Registro de una cuenta de prueba.
9. Registro: un correo ya existente no crea otra cuenta (con cédula de 6 dígitos y contraseña de 8 caracteres válidos).
10. Inicio de sesión: validaciones (campos vacíos y correo inválido), usuario inexistente y contraseña incorrecta.
11. Inicio de sesión con la cuenta creada usando el correo en mayúsculas (se normaliza a minúsculas).
12. Claves del usuario en el namespace del ambiente.
13. La sesión persiste tras recargar la página.
14. PWA: service worker (`ngsw-worker.js`) controlando la página y `manifest.webmanifest` con iconos.
15. Menú principal: las seis tarjetas navegan a su sección (`/simulaciones`, `/encuestas`, `/configuracion`, `/progreso`, `/certificados`, `/modulos`).
16. Módulos educativos: reproducción del video, subtítulos VTT propios, rechazo de archivo no VTT y los 3 enlaces de módulo navegan a su lección.
17. Módulo enviar dinero: sin respuestas, respuesta parcial (1 de 3), intento fallido (0 %) y 3 respuestas correctas (100 %).
18. Módulo recibir pagos: sin selección, dos opciones incorrectas (50 %) y opción correcta (100 %, historial de 3 intentos).
19. Módulo pagar servicios: crucigrama 75 % → 100 %, sopa de letras 2/4 (con desmarcar y volver a marcar) → 4/4 e historial de 4 intentos.
20. Módulos educativos: progreso del bloque al 100 %.
21. Módulo simulación: formulario vacío, sin número, monto 0 y monto negativo rechazados, envío (1 `POST /simulations`) y precarga tras recargar.
22. Módulo encuesta: sin responder, respuesta parcial (solo pregunta1 y solo pregunta2) rechazadas sin guardar, envío (1 `POST /surveys`) y precarga tras recargar; guarda su ID y su huella `fp:survey:` en `syncedOps`.
23. Encuesta duplicada con red: mismo contenido y nuevo guardado → sin `POST` nuevo (ni intento), log `Envío omitido, ya sincronizado`.
24. Simulación duplicada con red: mismo contenido → sí se inserta (historial) y no se guarda huella `fp:simulation:`.
25. Progreso local del curso al 100 % en los 5 módulos.
26. Progreso parcial: 83 %, 6 bloques completados y el certificado pendiente.
27. Modo sin conexión: banner global y chip "Sin conexión"; la página de progreso avisa y muestra 83 %; se encolan dos encuestas, dos simulaciones y dos certificados (6 elementos, mismo contenido y distinto ID); no sale ningún `POST` sin red; al reconectar se insertan 1 encuesta, 2 simulaciones y 1 certificado y se omiten 2 duplicados; el banner desaparece, el chip vuelve a "En línea" y se muestra el toast "Conexión restaurada".
28. Certificado duplicado con red tras recargar la página: sin `POST` nuevo (la huella persiste en `localStorage`); la vista previa muestra nombre y `C.C.` del perfil.
29. Certificado: descarga del PDF (cabecera `%PDF-` y tamaño mayor a 1000 bytes) sin escribir en Supabase.
30. Certificado con otro nombre/fecha: contenido distinto sí se inserta (nueva huella `fp:certificate:`).
31. Progreso del curso: 100 % y los 7 bloques completados.
32. Configuración: modo oscuro on/off con persistencia tras recargar, tamaño de texto grande/pequeño/medio con las clases CSS reales (`text-large`/`text-small`/`text-medium`) sin acumularse, persistencia tras recargar, exportación de logs en JSON, TXT y CSV con contenido íntegro, y eco de depuración on/off.
33. Reintento de un ID ya sincronizado (corte entre el HTTP 201 y el vaciado de la cola): sin `POST` nuevo.
34. Usuario nuevo: preferencias propias (modo oscuro y texto grande) sin tocar las del primero, progreso aislado (0 %, 7 bloques no iniciados), vista previa del certificado editable (nombre/fecha) y certificado bloqueado (sin `POST` ni descarga).
35. Otro usuario con el mismo contenido: sí se inserta (la huella incluye el correo).
36. Monitoreo de 22 s (un ciclo del sondeo de conectividad).
37. Logs internos sin entradas de nivel `error`.
38. Configuración: limpiar registros de diagnóstico (los anteriores desaparecen y la app vuelve a registrar actividad después, sin errores).
39. Cerrar sesión: cancelar mantiene la sesión; confirmar deja `login` vacío, muestra "Sesión cerrada" y redirige a `/login`; el guard vuelve a proteger `/home`.
40. Sesión expirada (24 h): con `expires` vencido la app cierra la sesión, muestra el aviso "Sesión expirada. Inicia sesión de nuevo." y redirige a `/login`, tanto al recargar una ruta privada (guarda) como con la página ya abierta sin navegar (se vence la sesión y se pulsa un interruptor de Configuración).

> Diferencias de estos pasos al ejecutarlos en la APK (`scripts/e2e-apk-smoke.mjs`):
> los pasos 2 y 12 verifican las claves en su destino real (SQLite / Secure
> Storage / `localStorage`); en el 16 el archivo `.vtt` se inyecta como `File`
> sobre el `<input>`; en el 27 la navegación entre secciones sin red se hace dentro
> de la SPA (`history.pushState` + `popstate`) y el `83 %` se espera porque se
> lee de SQLite de forma asíncrona; en el 28 (y 35) las huellas `fp:*` viven en
> `syncedOps` dentro de SQLite; el 29 se titula **"Certificado: PDF nativo
> (selector de documentos) sin escribir en Supabase"**; en el 32 los ficheros de
> exportación se leen con `Filesystem` en vez de descargarse en Chrome; en el 33 y
> el 40 se escribe en SQLite / Secure Storage y el `expires` vencido del 40 se
> calcula con el reloj de la WebView del dispositivo (el teléfono puede tener una
> hora distinta al PC).

## Logs que muestra

- **Consola del navegador en vivo**: cada mensaje de la página se imprime
  como `[consola:<tipo>] ...` mientras se ejecuta.
- **Logs internos de la aplicación** (los de `LoggingService`): al final se
  imprimen las últimas `E2E_LOG_TAIL` entradas (100 por defecto; `0` imprime
  todas) y se guardan completas en `logs-aplicacion.json` dentro de la carpeta
  de evidencias.
- En la APK el equivalente nativo de la consola es **logcat**:
  ```powershell
  adb -s <serial> logcat -v time | Select-String -Pattern 'chromium|Capacitor|console'
  ```
  y los logs exportables de la app están en **Configuración → Exportar JSON /
  TXT / CSV** (o "Limpiar registros" para vaciarlos).

## Evidencias

Cada ejecución crea una carpeta en `%TEMP%\ova-nequi-e2e-<fecha>` con:

- capturas de cada módulo y escenario (`01-login.png` … `13-final.png`,
  incluidas `02b-registro-validaciones.png`, `03b-registro-duplicado.png`,
  `04b-modulos.png`, `04c-modulos-vtt.png`,
  `09b-encuesta-duplicada-omitida.png`,
  `09c-simulacion-duplicada-historial.png`, `10a-offline-encolado.png`,
  `12a-progreso-100.png`, `12b-reintento-mismo-id.png`,
  `12c-usuario-nuevo-certificado-bloqueado.png`,
  `12d-modo-oscuro.png`, `12e-configuracion.png` y
  `12f-segundo-usuario-encuesta.png`);
- `resumen.json` (pasos, hosts, escrituras API, intentos POST, `syncedOps`,
  omisiones por idempotencia, `logsClearedAfterCapture` y errores de
  consola/red) y los archivos descargados (PDF del certificado y exportaciones
  JSON, TXT y CSV de logs);
- `logs-aplicacion.json` (todos los logs internos hasta antes de la prueba de
  "Limpiar registros");
- `certificado-nequi.pdf`.

En la ejecución sobre la **APK** (`scripts/e2e-apk-smoke.mjs`) la carpeta tiene la
misma estructura y añade:

- `resumen.json` con `device` (`serial`, `kind`, `manufacturer`, `model`,
  `android`, `sdk`, `package`, `environment`, `installedVersionName` e
  `installedVersionCode`), `database` y la ruta de `logcat`;
- `logcat.txt`: las últimas 4000 líneas de `adb -s <serial> logcat -d` filtradas
  por el paquete de la app y por `Capacitor`/`chromium`/`FATAL`/`AndroidRuntime`;
- `certificado-nequi.pdf` es la copia (`adb exec-out cat`) del PDF que quedó
  guardado en el teléfono tras el diálogo nativo de Android.

Además de las evidencias en el PC, en el teléfono quedan el PDF guardado en
`Download` (`certificado-nequi (N).pdf`) y las exportaciones en
`Documents/OVA-Nequi`. La prueba no los borra para no tocar archivos generados
manualmente; en [35](./35-e2e-apk-smoke.md#datos-y-archivos-que-deja-la-prueba-y-limpieza-segura)
está cómo borrar de forma selectiva solo los de una corrida concreta.

## Validación contra un build local

Para probar un cambio antes de que `deploy.yml` lo despliegue se puede servir el
build de producción del ambiente en un puerto local y apuntar el E2E allí
(mismo Supabase y mismo prefijo local del ambiente):

```powershell
$env:OVA_ENVIRONMENT='Integration'
npm run build          # genera www/ con service worker y el entorno pedido
# servir www/ en http://127.0.0.1:8090 (con fallback a index.html)
$env:E2E_ENVIRONMENT='Integration'
$env:E2E_BASE_URL='http://127.0.0.1:8090'
node scripts/e2e-web-smoke.mjs
```

La corrida del 24/12/2026 contra ese build local con el fix de Configuración
cerró **40/40 pasos OK** (`RESULTADO: OK`), con 9 escrituras HTTP 201, 9
intentos `POST` y 5 omisiones de idempotencia sin petición.

## Diagnóstico de incidencias de red

Cada error de consola, petición fallida y respuesta HTTP `>= 400` se guarda con
su marca de tiempo ISO, y `resumen.json` incluye la memoria libre al inicio y
al final de la corrida. Con eso se puede correlacionar una caída con:

- la RAM de la máquina (Chrome + Docker + buildkit corren a la vez);
- el access log de nginx del contenedor (`docker logs ova-nequi-<ambiente>`);
- logcat en la APK (`adb -s <serial> logcat`, porque con teléfono y emulador
  conectados a la vez `adb logcat` sin `-s` falla por ambigüedad).

Si nginx sirve las peticiones con 200 y el navegador reporta
`ERR_CONNECTION_RESET`, el corte está en la capa de conexión local (Docker
Desktop/WSL2 o reutilización de keep-alive), no en la aplicación.

## Notas

- Cada corrida completa usa la cuenta Gmail E2E del ambiente definida en
  `scripts/lib/e2e-accounts.mjs` (`ovanequi.integration.e2e@gmail.com` en
  Integration) y su alias `+usuario2` para el segundo usuario local. La
  contraseña vigente de Supabase Auth se suministra por la variable de entorno
  `OVA_E2E_PASSWORD_<AMBIENTE>` (p. ej. `OVA_E2E_PASSWORD_INTEGRATION`) y nunca
  se guarda en el repo ni en evidencias. En Supabase Integration crea datos
  ficticios: 3 filas en `surveys` (usuario A `si/si`, usuario A `no/no` y
  usuario B `si/si`), 4 en `simulations` (dos de 50000 y dos de 25000,
  historial) y 2 en `certificates` (certificado original y certificado con
  nombre/fecha editados). La limpieza es manual y posterior.
- Checks A1 añadidos (además de los 40 originales): cada `POST /rest/v1/...`
  debe llevar `Authorization: Bearer <JWT>` (no la clave publishable) y
  `user_id` del body = `sub` del JWT = `remoteUserId`; negativas RLS (INSERT y
  SELECT anónimos rechazados; SELECT autenticado rechazado; INSERT autenticado
  con `user_id` ajeno rechazado); todas las escrituras con JWT propio y 2
  identidades distintas; cambio de usuario con `auth: sesion-anterior-cerrada`
  y sesión activa del nuevo usuario (W6); tras el logout no queda
  `sb-*-auth-token`. Antes de escribir `resumen.json` y `logs-aplicacion.json` se
  verifica P8 (sin contraseña, clave publishable, JWT ni tokens).
- **`scripts/e2e-auth-offline.mjs`** (W1–W4, W13 y W18 parcial, web): en un
  contexto limpio, con `E2E_ENVIRONMENT` y `OVA_E2E_PASSWORD_<AMBIENTE>`:
  1. Con red: carga `/register`, espera el precache del Service Worker y
     solicita el favicon para incorporarlo a su caché diferida. Después simula
     la desconexión; en Firefox además corta el proxy aislado.
  2. Registro offline → perfil local `PENDIENTE` sin `remoteUserId`; login offline OK;
     encuesta guardada en cola local (`userEmail` = cuenta E2E) sin intentar POST.
  3. Logout sin red → limpia `login` y vuelve a `/login` sin errores.
  4. `context.setOffline(false)` + login → `signIn` real → `VINCULADA` con
     `remoteUserId` real → vaciado de la cola (R2) → POST con Bearer JWT y
     `user_id = sub = auth.uid()` (R4). Se exige exactamente un POST exitoso.
  5. F5 → la vinculación persiste y la encuesta no se reenvía.
  6. Logout con red → sin `sb-*-auth-token`.
- Los pasos de duplicados cuentan intentos de `POST` y respuestas `2xx` a
  `/rest/v1/surveys|simulations|certificates`, y verifican el registro
  `syncedOps` y el log `Envío omitido, ya sincronizado`; requieren un build
  con la idempotencia de sincronización (`src/app/services/sync-idempotency.ts`,
  Integration en adelante).
- Las simulaciones no se deduplican por contenido: un guardado idéntico
  produce una fila nueva a propósito (historial).
- El paso de Configuración valida las clases CSS reales de `global.scss`
  (`text-small`, `text-medium`, `text-large`) y que al cambiar el tamaño se
  reemplace la clase anterior. La expansión de la prueba detectó que
  `ConfiguracionPage` agregaba `text-pequeno/medio/grande` (sin CSS) y nunca
  limpiaba la clase previa; se corrigió en `configuracion.page.ts`.
- `logs-aplicacion.json`, `syncedOps` y `skippedSyncLogs` se capturan **antes**
  de la prueba de "Limpiar registros", que vacía los logs del navegador; el
  resumen lo marca con `logsClearedAfterCapture: true`.
- Los pasos marcados como "sin POST" verifican tanto respuestas `2xx` como
  intentos de petición registrados por Playwright (`apiRequests`).
- El sondeo de conectividad actual usa `HEAD /storage/v1/version?probe=...` de
  Supabase, que responde 200 sin credenciales: no deja errores en consola. Los
  `401`/`504` de sondeo de versiones anteriores (`/rest/v1/?probe=...`) y las
  peticiones `ERR_ABORTED` por navegación son esperados y se clasifican aparte.
- Los cortes de red transitorios (`ERR_CONNECTION_RESET`) se reportan como
  incidencias de entorno y no como fallo, siempre que ningún paso de la prueba
  falle: si un módulo no cargara, su paso correspondiente fallaría igualmente.
- El script está pensado para ejecutarse manualmente o desde GitHub Actions con
  `E2E_HEADLESS=1`; no se ejecuta en cada build para no escribir filas de
  prueba en cada corrida.
- Para la **APK** (`npm run test:e2e:apk`) se aplican las mismas exclusiones del
  sondeo (`401`/`504` en `?probe=`) y de los `ERR_ABORTED` al recargar. Los avisos
  de la WebView por la portada por defecto de los `<video>`
  (`android-webview-video-poster:`) ya **no** se eximen: la app define
  `poster="assets/video-poster.svg"` en el `<video>` de Módulos y, si esos avisos
  reaparecen, cuentan como fallo. El criterio y su justificación están en
  [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md#cómo-decide-resultado-ok-y-qué-cuenta-como-fallo).
- La corrida completa de la APK en TECNO KN8 (24/12/2026, APK Integration
  `1.0.293-integration` de `eb9cece`) cerró **40/40 pasos OK** (`RESULTADO: OK`,
  exit `0`) en 195 s, con 9 `POST` HTTP 201, 9 intentos `POST` y 5 omisiones de
  idempotencia. Detalle completo en
  [35](./35-e2e-apk-smoke.md#registro-de-las-corridas-de-validación-24122026).
