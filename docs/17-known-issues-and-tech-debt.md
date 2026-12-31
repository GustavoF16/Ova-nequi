# 17 - Known Issues and Technical Debt

> **Estado CI/CD y calidad (23 de diciembre de 2026, con la rama
> `chore/tech-debt-batch`):** la cadena Integration → Laboratory → main se
> promovió con PRs manuales (#102, #104, #105) y producción quedó en
> `5cbc893` (Laboratory `b8565da`; pipelines Laboratory #12 y
> OVA-Nequi-Pipeline #33 `SUCCESS`; GitHub Actions ci.yml #360 y
> android-apk.yml #276). **246 pruebas**, cobertura de líneas **95.93 %**
> (meta ≥ 95 %), lint limpio, `npm audit` en **0 vulnerabilidades** y
> 82/82 pruebas Pester. E2E web completo **40/40 pasos** con fase sin red,
> escenarios de duplicados/idempotencia y validaciones funcionales,
> ejecutado y validado en los tres ambientes para la versión de 19 pasos
> (evidencias en producción);
> pruebas manuales de la APK en TECNO KN8 (Android 16) con y sin conexión:
> OK, 0 errores funcionales, 0 crashes. Quality Gate informativo y
> SonarQube apagado al final de cada pipeline.
>
> **Incidencias resueltas:** 03 (Secure Storage), 05 (package ID
> `io.github.gustavof16.ovanequi`), 06 (testing), 07 (E2E) y 08 (CI/CD),
> además de las deudas A/B/C/E (appName, engines, polyfills, box-shadow).
> En esta misma rama se cerró la **idempotencia de sincronización** y se
> trató la **apertura lenta inicial** (detalles más abajo); esta última
> queda pendiente de revalidación en APK.
>
> **E2E sobre la APK Android (24 de diciembre de 2026, rama
> `test/e2e-apk-android`):** se añadió `scripts/e2e-apk-smoke.mjs`
> (`npm run test:e2e:apk`), que reutiliza los **40 pasos** del E2E web sobre la
> APK debug instalada controlando la WebView por CDP (`adb forward` +
> `chromium.connectOverCDP`), con adaptadores a SQLite (tabla `storage`) y Secure
> Storage (`internalGetItem`/`internalSetItem`) y manejo nativo del PDF
> (`documentsui` + `uiautomator` + toque) y de la exportación de logs
> (`Filesystem`). Se añadió además el lanzador supervisado
> `scripts/run-e2e-apk.ps1` (`npm run test:e2e:apk:guard`) con guardián de 60 s
> sin primera salida y de 330 s sin avance (código de salida `124` al suspender).
> Validado en TECNO KN8 (Android 16, SDK 36) con APK Integration
> `1.0.293-integration` (`eb9cece`): **40/40 pasos OK, `RESULTADO: OK`, exit 0**,
> 9 `POST` HTTP 201 y 5 omisiones de idempotencia sin petición. Quedan abiertos
> como decisiones (no como fallos del E2E) los hallazgos listados en Incidencia 07
> y en [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md#hallazgos-y-decisiones-pendientes-para-discutir-después):
> avisos de la WebView por la portada por defecto de los `<video>` (excluidos del
> veredicto y contados aparte; opción de corregirlos poniendo `poster` en los
> videos), ausencia de redirección automática cuando la sesión se borra por
> expiración dentro de una página ya abierta (solo redirige la guarda al navegar),
> UX del valor inicial de progreso mientras SQLite abre, acumulación de PDF/logs
> en el teléfono, validación E2E completa en emulador y portabilidad del guardián
> a Node/Linux para CI.
>
> **Deuda restante vigente:** **A1 (autenticación remota con Supabase Auth)** implementado y validado en Integration el 28/12/2026 (ver sección A1 al final); quedan: recuperación de contraseña (10, Fase 2), resolución de conflictos offline (12), firma release para Play Store, Quality Gate bloqueante, dependencias bloqueadas por peers y `npm ci` lento.
> Incidencias abiertas conocidas de este ciclo:
> - Aviso cosmético del builder de pruebas de Angular 22 sobre
>   `polyfills.ts`/`zone-flags.ts` (resuelto el 23/12/2026) (el archivo sí entra en el bundle).
> - WARN de resaltado SCSS (resuelto el 23/12/2026) de `home.page.scss` en Sonar (no impide el
>   análisis) y aviso de browserslist fuera del soporte de Angular.
> - Dependencias bloqueadas por peers del ecosistema: ESLint 10, Vitest 5,
>   TypeScript 7 y zone.js 0.16; se actualizarán cuando el ecosistema lo
>   permita.
> - `npm ci` puede ser muy lento según la red (hasta 49 min en
>   Laboratory); los cortes transitorios de SonarQube se absorben con
>   reintentos.
> - **Deuda tratada (23/12/2026, rama `chore/tech-debt-batch`):
>   apertura lenta la primera vez tras instalar una APK nueva.** Causa
>   raíz verificada: al confirmar la actualización de la PWA,
>   `AppComponent` recarga la página (`location.reload()`); ese nuevo
>   contexto de la WebView vuelve a inicializar el diagnóstico (una vez
>   por contexto, con el mismo `sessionId` conservado en localStorage) y
>   la conexión SQLite anterior quedaba abierta solo en el lado nativo,
>   con lo que `createConnection` respondía `Connection <base> already
>   exists`. Fix aplicado: `initDB` cierra las conexiones huérfanas con
>   `checkConnectionsConsistency()` antes de crear la nueva (el flujo de
>   recuperación existente se conserva como respaldo). El comportamiento
>   y la espera del Service Worker **no se tocaron**. Queda **pendiente
>   la revalidación en APK** (TECNO KN8) para confirmar que el mensaje ya
>   no aparece. Evidencias previas: exportación de diagnóstico y captura
>   de logcat del 23/12/2026 (0 errores funcionales, 0 crashes).
> - OnPush es el default de Angular 22. Las 3 suscripciones a `online$`
>   sin `markForCheck()` (recibir-pagos, pagar-servicios y certificados) se
>   corrigieron con pruebas en la rama `fix/onpush-mark-for-check`
>   (191 pruebas, cobertura de líneas 90.96 %).
> - La migración a signals + zoneless está implementada en la rama
>   `chore/signals-zoneless` (los 13 componentes con signals y sin
>   zone.js; 193 pruebas, cobertura de líneas 90.41 %). Queda pendiente la
>   validación manual en web y APK antes de promoverla. Detalle en
>   [`30-signals-zoneless-migration.md`](./30-signals-zoneless-migration.md).
> - En la rama `feat/per-environment-supabase` (22 de diciembre) la suite
>   subió a **222 pruebas** con **96.36 %** de cobertura de líneas y
>   **95.46 %** de sentencias; se corrigieron además dos bugs detectados
>   con pruebas (IDs `NaN` en `LoggingService` y escuchas de red que no se
>   daban de baja en `NetworkService`).
> Consultar [`26-current-state-baseline.md`](./26-current-state-baseline.md)
> y [`24-ci-cd-strategy.md`](./24-ci-cd-strategy.md).

> Estado CI vigente (31 de diciembre de 2026): GitHub Actions es el pipeline
> único (`ci.yml`, `android-apk.yml`, `deploy.yml` y `sonar-local.yml` en el
> runner self-hosted `ubuntu-katana`); SonarQube local analiza las 3 ramas y
> Cloud `main`. Jenkins fue retirado el 31/12/2026 (`Jenkinsfile` en `legacy/`).
> Las incidencias 02, 03, 04 y 08 y el resumen final conservan hallazgos
> históricos, no describen el estado actual. Consultar
> [`26-current-state-baseline.md`](./26-current-state-baseline.md).
> La ejecución Jenkins #8 también reportó vulnerabilidades de dependencias y
> una discrepancia entre la versión Node del Dockerfile y el requisito de
> Capacitor CLI; estos hallazgos deben revalidarse y no se consideran
> corregidos por la integración de CI.

> Dependencias antes del corte a Vitest (9 de diciembre de 2026): se aplicaron overrides para actualizar
> `http-proxy-middleware` 3.0.7 a 3.0.11 y `terser` 5.43.1 a 5.51.4 en
> `@angular-devkit/build-angular`, conservando `http-proxy-middleware` 2.0.12
> para `webpack-dev-server`. Además, se actualizó `websocket-driver` de 0.7.5
> a 0.8.3 solo bajo `sockjs`, fuera del rango declarado por este último; deben
> verificarse los transportes WebSocket y XHR al modificar esa cadena.
> También se aplicaron overrides fuera de rango para `uuid` 11.1.1 en
> `sockjs`, y para `glob` 14.0.9 y `minimatch` 11.0.12 bajo `@angular/cli`.
> En esa auditoría previa se registraron 7 alertas moderadas vinculadas a la
> cadena de pruebas de Karma y una alta para `tar`. Estos resultados pueden
> cambiar con nuevos avisos.
> Revisar los overrides al actualizar Angular y retirarlos cuando ya no sean
> necesarios. Las alertas restantes requieren evaluación y validación antes de
> actualizar dependencias fuera de sus rangos compatibles.

> **Deuda tratada (23/12/2026, rama `chore/tech-debt-batch`):
> idempotencia de sincronización.** Cada guardado crea un solo ítem de
> cola con ID estable (`crypto.randomUUID()`) y el envío consulta un
> registro local de confirmaciones antes de mandar: por ID (reintento
> tras un corte entre el 201 y vaciar la cola) y, para encuesta y
> certificado, por huella de contenido del mismo usuario (re-guardado
> idéntico). Las simulaciones se conservan como historial, tal como se
> acordó. La clave publicable no puede leer (GET responde 401), así que
> la deduplicación es **100 % cliente**: no se modificó ningún esquema ni
> política RLS. **Sigue pendiente** el upsert por usuario en Supabase
> (requiere identidad remota verificada, incidencias 02/11) y no se han
> borrado ni modificado los registros duplicados existentes.

> Deuda aceptada temporalmente: el Quality Gate de SonarQube será informativo
> en Integration, Laboratory y main durante el desarrollo. Antes de pasar a un
> esquema productivo debe evaluarse convertirlo en un control bloqueante. Esto
> es distinto de un fallo del análisis: el despliegue no debe continuar si no
> se completa el análisis de SonarQube.

> Corte a Vitest (9 de diciembre de 2026): `npm test` ejecuta 14 suites y
> 34 pruebas en Chrome mediante Playwright; la cobertura Istanbul se conserva
> en `coverage/app/lcov.info` para Sonar. El corte quitó dos alertas moderadas
> de desarrollo; la auditoría actual registra 5 moderadas y 1 alta, sin
> vulnerabilidades de producción. Las alertas restantes pertenecen a la
> cadena de herramientas Angular y a `tar`; deben revisarse por separado antes
> de actualizar versiones mayores. Angular 21 no soporta las versiones
> configuradas Chrome/Edge 107-110, Firefox 106-111 y Safari/iOS 16.1-16.3:
> comprobar los dispositivos destinatarios antes de promover.

> Estado CI verificado (14 de diciembre de 2026, build #4 de Integration:
> SUCCESS): Jenkins enciende y apaga SonarQube automáticamente con un bloqueo
> compartido entre trabajos; el Quality Gate sigue siendo informativo. Imagen
> Docker, despliegue de Integration y HTTP 200 quedaron demostrados con `main`
> detenido. Consultar
> [`26-current-state-baseline.md`](./26-current-state-baseline.md) y
> [`24-ci-cd-strategy.md`](./24-ci-cd-strategy.md).
>
> Incidencias abiertas conocidas:
> - `npm ci` reportaba 6 vulnerabilidades (5 moderadas y 1 alta); tras
>   Angular 22 y el override de `tar` quedan **0**.
> - El builder de pruebas de Angular 22 emite WARN de `polyfills.ts` y
>   `zone-flags.ts` «not found in TypeScript compilation»: el archivo se
>   incluye igual en el bundle y solo se omite su comprobación de tipos.
> - El scanner registra WARN de resaltado en `home.page.scss`
>   (`IllegalArgumentException: ... is not a valid line offset`). No impide el
>   análisis.
> - El trabajo `OVA-Nequi-Laboratory` ya existe y está validado (build #1).
> - Las ramas locales `Integration`, `Laboratory` y `main` están atrasadas
>   respecto a `origin`; actualizarlas con `git pull --ff-only`.
> - Si la conversación donde se inspeccionó la configuración de Jenkins puede
>   salir del equipo, rotar `github-token` y `sonarqube-token`.



# Problemas Conocidos y Deuda Técnica

> Este inventario conserva hallazgos históricos. Los estados de los hallazgos
> deben contrastarse con [`26-current-state-baseline.md`](./26-current-state-baseline.md).
> Secure Storage, PWA, conectividad nativa, tests unitarios y build Android ya
> fueron corregidos o verificados; permanecen como deuda la autenticación
> remota, E2E, idempotencia del backend y firma release. El contenido 3D es
> una mejora futura propuesta, no un defecto del estado actual.



## Introducción



Este documento centraliza todos los problemas identificados durante la auditoría completa de OVA Nequi.



Incluye:



- Errores funcionales.

- Inconsistencias.

- Componentes incompletos.

- Riesgos técnicos.

- Funcionalidades pendientes.

- Mejoras recomendadas.



---



# Clasificación



Las observaciones se clasifican según prioridad:



## Crítica



Impacta funcionalidad o seguridad.



---



## Alta



Impacta escalabilidad o mantenibilidad.



---



## Media



Mejoras importantes.



---



## Baja



Mejoras estéticas o menores.



---



# Incidencia 01



## Configuración apunta a Encuestas



### Prioridad



Alta



---



### Estado

Resuelto y verificado. La tarjeta de configuración navega a
`/configuracion`; la navegación a encuestas permanece en la tarjeta de
encuestas correspondiente.



---



### Ubicación



```text

home.page.html

```



---



### Observación



Existe una tarjeta visual que muestra:



```text

Configuración

Personaliza la aplicación

```



pero aparentemente navega a:



```text

/encuestas

```



en lugar de:



```text

/configuracion

```



---



### Impacto



Confusión del usuario.



---



### Recomendación



Validar:



```html

routerLink="/configuracion"

```



---



# Incidencia 02



## API Real No Implementada



### Prioridad



Alta



---



### Estado



Pendiente en la parte remota.
Supabase REST está configurado y la app inserta encuestas, simulaciones y certificados (`ApiService`).
Desde A1 (28/12/2026, Integration) sí existe autenticación remota con Supabase Auth: las escrituras se firman con el JWT de la sesión y llevan `user_id = auth.uid()`; `supabase/schema.sql` aplica RLS con `auth.uid() = user_id` para `authenticated` y retira todos los permisos a `anon` (ver la sección A1 al final).
La lectura multiusuario (`SELECT` por usuario) y la recuperación de contraseña quedan para Fase 2.



---



### Archivos



```text

environment.ts

environment.prod.ts

```



---



### Situación Actual



Configuran:



```text

Supabase REST configurado y validado con proyecto Free; la autenticación
remota y la autorización por identidad siguen pendientes

```



---



### Consecuencia



Existe un backend Supabase funcional para la recepción de datos académicos.
Desde A1 (28/12/2026, Integration) existe autenticación remota (Supabase Auth) y
autorización por identidad (`auth.uid() = user_id` con RLS): las escrituras van
firmadas con el JWT de la sesión. En Fase 2 (rama `feat/a1-fase2`, 29/12/2026) se
añadieron la política SELECT de filas propias, la recuperación de contraseña por
email y el soporte opcional de CAPTCHA.



---



### Impacto



Las llamadas:



```text

survey

simulation

certificate

```



se envían a las tablas `surveys`, `simulations` y `certificates`.



---



### Recomendación



Implementar backend:



```text

Node.js

NestJS

Spring Boot

Firebase

Supabase

```



---



# Incidencia 03



## Secure Storage No Operativo



### Prioridad



Alta



---



### Estado



Resuelto: el almacenamiento seguro opera con
`@aparajita/capacitor-secure-storage` en `StorageService` (prefijo de
ambiente `ova-nequi:*`), con pruebas unitarias y validación manual en la
APK del 23/12/2026.



---



### Servicio



```text

StorageService

```



---



### Métodos



```text

secureSet()

secureGet()

```



---



### Problema



No existe plugin instalado.



---



### Riesgo



Información sensible almacenada fuera del Keystore.



---



### Recomendación



Integrar:



```text

Android Keystore

iOS Keychain

```



---



# Incidencia 04



## PWA Parcialmente Configurada



### Prioridad



Alta



---



### Estado



Resuelta: `angular.json` (producción) tiene `"serviceWorker": "ngsw-config.json"`,
`main.ts` provee `ngsw-worker.js` (`provideServiceWorker`, `!isDevMode()`),
`public/manifest.webmanifest` incluye 8 iconos y el nombre "OVA Nequi" (25/12/2026),
y el Service Worker quedó validado por el E2E (paso 14) en Integration, Laboratory
y main el 25/12/2026. La afirmación histórica de `serviceWorker: false` ya no
describe la configuración actual.



---



### Situación



Existe:



```text

manifest.webmanifest

ngsw-config.json

provideServiceWorker()

```



---



### Problema



angular.json contiene:



```json

serviceWorker: false

```



---



### Consecuencia



La PWA no se encuentra completamente habilitada.



---



### Recomendación



Validar estrategia final de Service Worker.



---



# Incidencia 05



## Package Android Genérico



### Prioridad



Media



---



### Estado



Resuelto (PR #102, 23/12/2026): `io.github.gustavof16.ovanequi` como
namespace y applicationId de producción, con flavors
`.integration`/`.laboratory`, deep link y etiquetas «OVA Nequi»/
«OVA Nequi Dev»/«OVA Nequi Lab».



---



### Valor Actual



```text

io.github.gustavof16.ovanequi

```



---



### Ubicaciones



```text

capacitor.config.ts

strings.xml

build.gradle

MainActivity

```



---



### Riesgo



Problemas durante publicación.



---



### Recomendación



Definir App ID definitivo.



---



# Incidencia 06



## Testing Funcional Insuficiente



### Prioridad



Alta



---



### Estado



Resuelto y verificado por GitHub Actions (CI 48171040965): lint, 30 pruebas,
build de producción y Docker smoke test pasaron. Se agregaron pruebas de inicio
de sesión, generación de certificados y acceso SQL; las suites existentes cubren
registro, redacción de datos sensibles, sesiones y sincronización offline.
Actualizado el 28/12/2026: la suite tiene **463 pruebas** (119 de scripts + 344
Angular; última corrida local: 93.41 % sentencias, 86.41 % ramas, 89.36 %
funciones y 94.04 % líneas), lint limpio y `npm audit` en 0. Incluye las pruebas
de A1 (Supabase Auth, JWT, RLS, cola por identidad), idempotencia de
sincronización y cierre de conexiones SQLite; en `test/e2e-idempotency` se
añadió la prueba de reemplazo de clase de tamaño de texto en Configuración.



---



### Cobertura incorporada



- Login: validación, normalización, usuario inexistente, verificación de hash
  y migración de contraseñas heredadas.

- Certificados: carga de datos del usuario, requisito de completar actividades
  y persistencia del certificado y su progreso.

- SQLite: inicialización de tablas, consultas parametrizadas y progreso vacío,
  con el plugin nativo aislado mediante mocks.

- Registro, almacenamiento seguro de sesión, aislamiento por usuario y cola
  de sincronización offline: cubiertos por las suites existentes.



---



### Límite de validación



Estas pruebas son unitarias; no sustituyen pruebas end-to-end ni la validación
del plugin SQLite en un dispositivo Android real. La cobertura end-to-end quedó
resuelta en la Incidencia 07 (E2E web 40/40 con y sin red, duplicados y
validaciones funcionales); la validación en dispositivo real se hizo con
pruebas manuales de la APK (23/12/2026).



---



# Incidencia 07



## Falta de Pruebas End To End



### Prioridad



Media



---



### Estado



Resuelto (23/12/2026): `scripts/e2e-web-smoke.mjs` ejecuta un recorrido
completo en Chromium (registro/login, guardas, módulos, simulación,
encuesta, progreso, certificado y descarga del PDF) con dos fases —con red y
sin red (`context.setOffline(true)`) con resincronización de la cola—,
detecta automáticamente el ambiente (producción usa
`http://main.localhost:8080`) y guarda screenshots y un resumen de
evidencias. Se ejecutó en los tres ambientes; en producción cerró **19/19**
con 0 errores de página y escrituras HTTP 201. Disponible como
`npm run test:e2e`.

Ampliado (24/12/2026): 40 pasos con escenarios de duplicados para la
idempotencia de la sincronización (encuesta duplicada con red, simulación
duplicada como historial, seis elementos con duplicados encolados sin
conexión y sincronizados al reconectar, certificado duplicado tras recargar,
reintento de un mismo ID, segundo usuario con el mismo contenido y certificado
editado con contenido distinto que sí se inserta) y de funcionalidades (guards
de todas las rutas privadas, validaciones de registro y login con casos límite
(cédula de 5/11 dígitos, contraseña de 7/8 y composición), login con correo
en mayúsculas, persistencia de sesión, PWA con service worker y manifest,
navegación por las seis tarjetas del menú y los 3 enlaces de módulo, video y
subtítulos VTT, respuestas parciales e incorrectas de los módulos, simulación
con monto negativo y sin número, persistencia de simulación y encuesta, PDF con
cabecera `%PDF-` sin escrituras en Supabase, progreso parcial 83 % y final
100 %, configuración de accesibilidad con exportación JSON/TXT/CSV, eco de
depuración, persistencia de modo oscuro y limpieza de registros,
preferencias propias por usuario en el registro, aislamiento de progreso por
usuario, vista previa y bloqueo del certificado sin curso completo, toast de
conexión restaurada, cierre de sesión y expiración de sesión a 24 h). La nueva
corrida destapó que `ConfiguracionPage` agregaba clases CSS inexistentes
(`text-pequeno/medio/grande`) y no reemplazaba la anterior; se corrigió en
`configuracion.page.ts` para usar `text-small/text-medium/text-large` de
`global.scss`. Corrida local del build con el fix (servido en 8090 contra
Supabase de Integration, navegador visible): **40/40 OK**, 0 errores de página.

**E2E sobre la APK Android (24/12/2026, Incidencia 07 en nativo):**
`scripts/e2e-apk-smoke.mjs` (`npm run test:e2e:apk`) ejecuta los mismos **40 pasos**
sobre la APK **debug** instalada, conectándose a la WebView por CDP
(`webview_devtools_remote_<pid>` + `adb forward` + `chromium.connectOverCDP`).
Adapta el almacenamiento a lo real de la APK: Secure Storage
(`internalGetItem`/`internalSetItem`, `login` y `user:*`), SQLite
(`CapacitorSQLite` sobre la tabla `storage` de `ova_nequi_db_<namespace>` con
espera `isDBOpen` antes de cada consulta) y `localStorage` solo para logs de
diagnóstico. El PDF del certificado se guarda con el selector nativo de documentos
(`documentsui` + `uiautomator` + `input tap`) y las exportaciones de logs se leen
con `Filesystem.readFile`. Incluye lanzador `scripts/run-e2e-apk.ps1`
(`npm run test:e2e:apk:guard`) con latido de progreso cada 15 s y guardián de 60 s
sin primera salida (además de 330 s de silencio máximo), que suspende la corrida
con código `124` en lugar de quedarse esperando.

Corrida validada en TECNO KN8 (Android 16, SDK 36) con la APK Integration
`1.0.293-integration` (versionCode 293, commit `eb9cece`): **40/40 pasos OK**,
`RESULTADO: OK`, exit `0`, 195 s, 9 `POST` exitosos (3 surveys, 4 simulations,
2 certificates), 9 intentos `POST`, 5 omisiones de idempotencia, 0 errores de
página, PDF nativo de 4710 bytes (`%PDF-`) sin escrituras en Supabase y 1097
registros internos (`info`/`debug`) sin ninguno de nivel `error`. La primera
corrida había dado 35/40 por condiciones de carrera del script (lectura offline
antes de leer SQLite, consulta antes de `open()` tras recargar —que a su vez
registró un error en el log interno de la app—, cascada del certificado y desfase
de 1,54 s entre el reloj del teléfono y el del PC en el paso de expiración). Todo
está detallado en [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md).

**Correcciones derivadas de esos hallazgos (rama `fix/e2e-apk-findings`, 25/12/2026):**

- **Portada del `<video>`:** `src/app/pages/modulos/modulos.page.html` añade
  `poster="assets/video-poster.svg"` (`src/assets/video-poster.svg`) y el video pasa
  a ser local (`src/assets/video/video-educativo.mp4`, ya no el host de MDN). El
  `mp4` queda **fuera** del Service Worker (`ngsw-config.json` sin `mp4`). En la APK
  local `1.0.992-local-integration` los avisos CORS/`ERR_FAILED` de
  `android-webview-video-poster:` pasaron de 15 a **0**.
- **Sesión expirada:** `StorageService` emite `sessionExpired$` al cerrar una sesión
  vencida en `loadLogin()` y `AppComponent` muestra "Sesión expirada. Inicia sesión
  de nuevo." y redirige a `/login` (con `replaceUrl`). El paso 40 del E2E web y del
  E2E APK verifica el aviso y repite el caso con la página ya abierta (sin navegar).
- **SQLite asíncrono:** `StorageService.init()` comparte la promesa en curso
  (`initPromise`/`runInit`) para que otra operación espere en vez de usar SQLite antes
  de `open()`; `ProgresoPage` muestra "Cargando tu progreso…" hasta leer el progreso.
- **Sondeo de conectividad:** `NetworkService` sondea
  `HEAD /storage/v1/version?probe=<nonce>` con `mode: 'cors'` (HTTP 200 sin
  credenciales; el endpoint responde `Access-Control-Allow-Origin: *`) en lugar de
  `/rest/v1/?probe=...` (401 en cada sondeo, error de consola cada 20 s). El E2E
  sigue clasificando los `401`/`504` de la ruta antigua para APK previas. Además,
  `NetworkService` descarta el resultado de un sondeo en vuelo si llega una señal de
  offline (`offlineGeneration` en `markOffline`), para no volver a marcar "en línea"
  después del evento `offline`; cubierto con dos pruebas nuevas en
  `network.service.spec.ts`.
- **Script E2E:** el `.mjs` retira al salir solo el `adb forward` que creó
  (`E2E_KEEP_FORWARD=1` lo conserva; `E2E_RESOLVE_ONLY=1` ya no toca forwards
  ajenos), falla si hay varios flavors instalados sin `E2E_APK_PACKAGE`, ya no exime
  los avisos de portada de `<video>`, guarda el volcado de UI en
  `/data/local/tmp/ova-e2e-window.xml` y lo borra, y el paso 29 espera hasta 25 s a
  que el selector nativo muestre Guardar (y pulsa Atrás si no aparece) para no
  bloquear la corrida. El lanzador imprime el resumen completo.
- **Documentación:** serial real reemplazado por `<serial>` en ejemplos, `adb -s
  <serial> logcat` en todos los ejemplos, `README`/`docs/16`/`docs/17` con cifras
  actualizadas y comentario en `sonar-project.properties` explicando que `scripts/`
  (herramientas de prueba, no del bundle) queda fuera del análisis de Sonar.
- **Service Worker y video (HTTP 206):** al validar el despliegue de Integration
  `ef47164` se detectó que el Service Worker de Angular intentaba cachear el `mp4`
  y `Cache.put` rechazaba la respuesta `206 Partial Content` de nginx
  (`Partial response (status code 206) is unsupported`), dejando el SW en
  `EXISTING_CLIENTS_ONLY` y rompiendo las navegaciones offline. **Corregido
  (`2f0eed2`)**: se retira `mp4` del grupo `assets` de `ngsw-config.json`.
- **Validación final:** `npm run lint` OK, `npm test` **249/249** (95,97 % de
  líneas), `npm run build` OK; APK local `1.0.993-local-integration` (versionCode
  993): **TECNO KN8 40/40 OK** (205 s) y **emulador `emulator-5554` 40/40 OK**
  (559 s), ambos con `RESULTADO: OK`, 0 errores de página y 0 avisos de portada de
  video (1 `504` transitorio del sondeo en cada uno); E2E web contra servidor local
  con soporte de `Range` (`206`): **40/40 OK** y **0 errores de consola**.
  Evidencias en
  [35 - Prueba E2E de la APK Android](./35-e2e-apk-smoke.md#corrida-final-con-la-apk-100993-local-integration-25122026).

**Hallazgos del E2E de APK (estado tras esa rama):**

- **Avisos de portada por defecto de `<video>` en la WebView de Android.**
  **Corregido** con `poster` local y video local; validado con 0 avisos en la APK
  local.
- **Expiración de sesión con la página ya abierta.** **Corregido** y cubierto por el
  paso 40 del E2E (web y APK).
- **Estado inicial mientras SQLite abre.** **Corregido** (`initPromise` compartida y
  mensaje "Cargando tu progreso…").
- **Video externo de MDN dependiente de Internet.** **Corregido** (asset local
  `src/assets/video/video-educativo.mp4`; 0 peticiones externas). El `mp4` no se
  incluye en el Service Worker porque Angular SW no soporta respuestas HTTP 206 y
  quedaba degradado en `EXISTING_CLIENTS_ONLY` (hallazgo Q, `2f0eed2`).
- **Sonido de consola por sondeo 401.** **Corregido** (`/storage/v1/version` → 200).
- **Archivos de prueba en el teléfono y en Supabase.** Los archivos de nuestras
  corridas en el TECNO KN8 y en el emulador fueron borrados (se conservaron los PDF
  previos). En Supabase de los ambientes siguen las filas ficticias
  `e2e.*@example.com` (se borran desde el dashboard; ver
  [35](./35-e2e-apk-smoke.md)).
- **Validación en emulador y CI.** La corrida completa está validada en TECNO KN8
  físico (1.0.293, 1.0.296 y APK local 1.0.993) **y en el emulador**
  (`emulator-5554`, Android 17, APK local `1.0.993-local-integration`: 40/40 OK).
  El lanzador es PowerShell (`scripts/run-e2e-apk.ps1`, ejecutado con `pwsh`), ya
  portable a Linux: usa procesos nativos en lugar de `cmd.exe`/`taskkill`.



---



### Herramientas Recomendadas



```text

Playwright

Cypress

```



---



# Incidencia 08



## Sin CI/CD



### Prioridad



Media



---



### Estado



Resuelto (diciembre de 2026): pipeline de tres ambientes en Jenkins
(`Jenkinsfile` por ambiente: calidad, pruebas, SonarQube encendido y
apagado automáticamente, Docker y despliegue a 8082/8083/8080) más GitHub
Actions (`ci.yml` y `android-apk.yml`). Las promociones entre ambientes
son solo por PR manuales. El 31/12/2026 Jenkins fue retirado: todo el
pipeline vive en GitHub Actions (`ci.yml`, `android-apk.yml`, `deploy.yml`
y `sonar-local.yml`) y el `Jenkinsfile` quedó archivado en `legacy/`.



---



### Confirmado



No existe:



```text

Jenkinsfile

GitHub Actions

Pipeline

```



---



### Recomendación



Implementar:



```text

Jenkins

SonarQube

Docker Registry

```



---



# Incidencia 09



## Confirmación Logout



### Prioridad



Baja



---



### Estado



Resuelta: el botón global «Salir» solicita confirmación; cancelar mantiene la
sesión y confirmar la cierra, muestra "Sesión cerrada" y redirige a `/login`.
Cubierto por `app.component.spec.ts` con Vitest. La suite actual (463 pruebas:
119 de scripts + 344 de Angular, Chrome real mediante Playwright) queda en verde;
la nota histórica sobre Karma/ChromeHeadless ya no aplica.



---



### Situación



La acción de cerrar sesión estaba conectada directamente al botón global.



---



### Resolución



Se agregó un diálogo de confirmación de Ionic:



```text

¿Deseas salir de tu cuenta?

```



---



# Incidencia 10



## Gestión de Contraseñas



### Prioridad



Media



---



### Estado



Parcial: implementados la confirmación de contraseña, los requisitos de
complejidad (mínimo 8 caracteres, una mayúscula, una minúscula y un número),
el hash PBKDF2-SHA256 (100 000 iteraciones) con salt y el **cambio de contraseña
local** desde Configuración (`StorageService.changePassword`: verifica la actual,
valida la nueva, genera un salt nuevo y re-hashea; `configuracion.page.ts` con
formulario y pruebas en `storage.service.spec.ts` y `configuracion.page.spec.ts`).
Falta la **recuperación** de contraseña (Fase 2; el cambio de contraseña remoto con sesión ya está implementado en A1 y validado en Integration).



---



### Implementado



- PBKDF2.

- SHA-256.

- Salt.

- Confirmación de contraseña en el registro.

- Requisitos de complejidad (8+ caracteres, mayúscula, minúscula y número).

- Cambio de contraseña desde Configuración (verifica la actual y vuelve a hashear).



---



### Pendiente



- Recuperación de contraseña: **implementada en A4 (29/12/2026)** en la app (`/recuperar` + enlace «¿Olvidaste tu contraseña?»); requiere configurar SMTP en Supabase Dashboard.



Los demás puntos (confirmación, requisitos de complejidad y cambio de contraseña)
quedan implementados y cubiertos por pruebas.



---



# Incidencia 11



## Gestión de Tokens



### Prioridad



Alta



---



### Estado



No implementado.



---



### Situación



Autenticación completamente local.



---



### Ausente



```text

JWT

Refresh Tokens

Revocación

Backend Auth

```



---



# Incidencia 12



## Resolución de Conflictos Offline



### Prioridad



Media



---



### Estado



Parcial: la cola offline y la detección de duplicados por ID y por huella de
contenido están implementadas (`src/app/services/sync-idempotency.ts`,
`syncedOps`; validado en el E2E con encuesta y certificado duplicados, con y sin
red). No hay versionado ni resolución de conflictos porque las escrituras a
Supabase son solo `insert` append-only y la app no descarga datos del servidor;
se retomaría si se añadiera sincronización bidireccional por usuario
(Incidencias 02/11).



---



### Situación



La cola Offline sincroniza.



No existe:



```text

versionado

conflict resolution

```



Detección de duplicados: implementada (por ID y por huella de contenido del
mismo usuario).



---



### Riesgo



Inconsistencias futuras.



---



# Riesgos Técnicos



## Riesgo 01



Pérdida de dispositivo.



---



## Riesgo 02



Acceso físico al almacenamiento local.



---



## Riesgo 03



Dependencia de autenticación local.



---



## Riesgo 04



Backend inexistente.



---



## Riesgo 05



PWA incompleta.



---



# Deuda Técnica General



## Backend



A1 (28/12/2026): autenticación remota con Supabase Auth implementada y validada en Integration (JWT por sesión, `user_id = auth.uid()`, RLS). La escritura de encuestas, simulaciones y certificados en Supabase REST está operativa. Pendiente: recuperación de contraseña (Fase 2) y promoción a Laboratory/main (G5).



---



## Secure Storage



Resuelto: `login` y perfiles `user:*` se guardan en Secure Storage (`internalGetItem`/`internalSetItem`) en la APK; validado por el E2E de la APK (paso 12 y flujo completo 40/40).



---



## CI/CD



Resuelto: GitHub Actions para Integration, Laboratory y main (`ci.yml`, `android-apk.yml`, `deploy.yml` con despliegue local exclusivo por ambiente y apagado de SonarQube al final en `sonar-local.yml`). Las promociones son por PR manuales.



---



## SonarQube



Configurado en GitHub Actions: SonarQube local (análisis de las 3 ramas, exportación del reporte y apagado automático en `sonar-local.yml`) y SonarQube Cloud en `main`. El Quality Gate es informativo.



---



## E2E



Resuelto: E2E web 40/40 y E2E de la APK 40/40 (`npm run test:e2e` y `npm run test:e2e:apk`, [docs/35](./35-e2e-apk-smoke.md)), validados en web, emulador y teléfono en Integration, Laboratory y main (25/12/2026). Queda opcional automatizarlo en CI.



---



## PWA Completa



Resuelta en su configuración: Service Worker (`ngsw-worker.js`) activo, `ngsw-config.json`, manifest con 8 iconos y nombre "OVA Nequi"; validada por el E2E (paso 14).



---



# Prioridades Futuras



## Prioridad 1



Backend.



Secure Storage.



---



## Prioridad 2



Testing.



CI/CD.



---



## Prioridad 3



PWA.



Play Store.



---



# Estado General



## Implementado



✅ Arquitectura principal.



✅ Funcionalidades educativas.



✅ Seguridad básica.



✅ Offline First.



✅ Android.



✅ Docker.



---



## Pendiente



⚠️ Backend.



⚠️ Secure Storage.



⚠️ CI/CD.



✅ E2E web y APK (40/40 cada uno; ver Incidencia 07).



⚠️ PWA completa.



---



# Conclusión



OVA Nequi posee una base técnica sólida y funcional.



La mayor parte de la deuda técnica identificada corresponde a componentes empresariales avanzados que normalmente aparecen en etapas posteriores de evolución del proyecto, como backend, seguridad avanzada, observabilidad e integración continua.



Actualmente no existen defectos críticos que impidan el funcionamiento general de la plataforma.


---

# A1 — Autenticación remota (Supabase Auth) — estado 28/12/2026

> Rama `feat/supabase-auth` (desde `origin/Integration`). Diseño de referencia:
> `diseno-a1-supabase-auth-v10.md` (APROBADO Y CERRADO). Fases 1.1–1.7
> completadas en código; **desplegado en Integration** (build Jenkins #62,
> commit `40aac51`, puerto 8082); **SQL 6.1 ampliado aplicado y verificado en
> Integration** (G2, 28/12/2026); **C1 ejecutado en dos etapas** y **E2E web +
> APK (teléfono y emulador) en verde**.

## Implementado (código + pruebas)

- **1.1** `auth-remote.service.ts` + `auth-error-codes.ts`: estados de
  vinculación (5.1), tabla 5.5.3 de `probe()`, `cambiarPasswordRemoto()`,
  estados de material (5.5.2). 297 pruebas.
- **1.2** `supabase-auth.gateway.ts` (implementación real con supabase-js,
  clave pública, nunca service key) + registro remoto best-effort. 302 pruebas.
- **1.3** Login con vinculación remota best-effort (D6: `saveLogin` → `/home`
  sin esperar Supabase). 309 pruebas.
- **1.4** `storage.service.ts`: `RemoteStateStore` real (vínculo en el perfil,
  estados de contraseña por email), `changePassword` 5.5 completo (remoto
  primero, reconciliación con `probe()`, material con reintento, prompt 5.5.4),
  cola R1–R4 por identidad, logout remoto best-effort, C2 al reabrir. 335 pruebas.
- **1.5** `api.service.ts`: escrituras firmadas (`Authorization: Bearer <JWT>`,
  `user_id = auth.uid()`); sin sesión → error controlado → cola. 339 pruebas.
- **1.6** Scripts E2E: `e2e-check-projects.mjs` (K1–K5), `auth-probe-capture.mjs`
  (C1 sanitizado), sanitizador P1–P8 y clasificador K5 (U21–U23, 33 tests).
  372 pruebas en total.
- **1.7** `supabase/schema.sql` actualizado al esquema objetivo (user_id +
  RLS cerrada); `docs/17` y `docs/19` actualizados.

## Validación real en Integration (28/12/2026) — proyecto `veuiarvqulhtufdedbay`

- **G2 · SQL 6.1 ampliado**: aplicado en Integration y verificado. Evidencias:
  `evidencias/rls-precheck-integration-2026-12-27.md` y
  `evidencias/rls-postcheck-integration-2026-12-28.md`. Resultado: 3 políticas
  `Users insert own surveys|simulations|certificates` con `auth.uid() = user_id`,
  0 políticas anónimas, `anon` sin privilegios, `authenticated` solo `INSERT`,
  RLS activa y `user_id uuid` en las 3 tablas. `supabase/schema.sql` alineado
  con la migración aplicada.
- **C1 · Supabase Auth real**:
  - 1.ª corrida (28/12, `e2e.1798454644917@example.com`): Supabase rechazó el
    dominio `example.com` (`email_address_invalid`); se confirmó `invalid_credentials`
    ambiguo (contraseña incorrecta vs usuario inexistente) y `updateUser` sin
    sesión → «Auth session missing!».
  - Configuración real observada: **Confirm email ON** (el diseño v10 D4 asumía
    OFF; no se desactiva). C1 se ejecutó en dos etapas:
    - **Etapa A** (`--etapa A`, 13:51 UTC): `signup-nuevo` HTTP 200; usuario
      creado, correo pendiente; `utilizable=false`; 9 casos omitidos. Registro de
      limpieza previo → `pendiente-limpieza`.
    - Confirmación manual en Gmail: `email_confirmed_at = 2026-12-28 13:55:32.456508+00`.
    - **Etapa B** (`--etapa B`, 14:05 UTC): `signin-correcto` 200 (sesión),
      `signin-incorrecto` 400 `invalid_credentials`, `signin-inexistente` 400
      `invalid_credentials`, `updateUser-con-sesion` 200,
      `updateUser-sin-sesion` 400 «Auth session missing!», `rate-limit-1/2`
      400 `invalid_credentials` (sin 429).
  - Limitaciones documentadas:
    - `signup-existente` (validado 28/12/2026 con el alias ya existente): Supabase
      responde **HTTP 200** con usuario ofuscado (`identities: []`), sin error →
      `cuentaExistente: true`, `usuarioCreado: false`
      (`evidencias/c1-signup-existente-2026-12-28.md`). Es exactamente lo que
      detecta la corrección de `SupabaseAuthGateway.signUp`.
    - `idempotencia-signup`: el signUp repetido sobre el alias no crea otro usuario
      (respuesta ofuscada). Conteo esperado en `auth.users`: 1.
    - HTTP 429 real no apareció en C1 (no se provoca a propósito); la 1.ª corrida
      observó el código real `over_email_send_rate_limit` y la lógica 429/rate-limit
      está cubierta por unitarias y simulación.
  - Evidencias: `evidencias/auth-responses-integration-etapa-{a,b}.json`,
    `evidencias/auth-error-codes-etapa-{a,b}.md`,
    `evidencias/e2e-auth-users-pending-cleanup.json`,
    `evidencias/c1-signup-existente-2026-12-28.md`.
- **Corrección app**: `SupabaseAuthGateway.signUp` detecta el usuario ofuscado
  (`identities: []` = Confirm email ON + email existente) y devuelve
  `user_already_exists` → `altaCuenta()` marca `RESTRINGIDO` en vez de `VINCULADA`
  con un UUID falso.
- **E2E web (A1)**: 44/44 checks OK (`RESULTADO: OK`), 9 POST 201 (surveys 3,
  simulations 4, certificates 2), 2 identidades (cuenta principal y alias
  `+usuario2`), 0 errores de consola/página, checks A1 OK (JWT propio, `user_id =
  sub = remoteUserId`, negativas RLS anónimo/SELECT autenticado/`user_id` ajeno,
  logout). Después se añadieron el check explícito W6 (cambio de usuario) y el
  script `scripts/e2e-auth-offline.mjs` (W1–W4, W13, W18 parcial), pendientes de
  ejecutar.
- **E2E APK (A1)**: 44/44 checks OK en teléfono TECNO KN8 (Android 16) y en
  emulador Pixel_6 (Android 17); 9 POST 201 por dispositivo; checks A1 OK. Se
  añadieron después W6, force-stop/relanzamiento y logcat sin fatales (47 checks,
  pendientes de ejecutar).
- **Pruebas locales**: 119 en scripts + 344 Angular = **463**; simulación local de
  C1 en dos etapas: 7 escenarios × 10 casos.
- **Fase 2 implementada en la rama `feat/a1-fase2` (29/12/2026)**:
  - **Recuperación de contraseña (A4)**: `AuthGateway.resetPasswordForEmail`,
    `SupabaseAuthGateway.resetPasswordForEmail` (redirectTo `<origin>/recuperar`),
    `AuthRemoteService.solicitarRecuperacionPassword/sesionRemota/cerrarSesionRemota`,
    página `/recuperar` (`RecuperarPage`) y botón «¿Olvidaste tu contraseña?» en el
    login; `StorageService.actualizarPasswordLocalTrasRecuperacion`. El enlace del
    correo crea una sesión de recuperación (supabase-js); la página actualiza la
    contraseña en Supabase (`updateUser`), alinea el hash local si existe y cierra
    la sesión. El SMTP gratuito (Resend/Brevo) y la plantilla se configuran en
    Supabase Dashboard (externo; no en el repo).
  - **SELECT por usuario (T16)**: `supabase/schema.sql` añade `grant select` y
    políticas `Users select own …` (`using (auth.uid() = user_id)`) para las 3
    tablas; las suites E2E verifican que A y B solo leen sus filas.
  - **CAPTCHA opcional**: `src/app/utils/captcha.ts` lee
    `window.__OVA_CAPTCHA_TOKEN__` y el gateway lo envía como
    `options.captchaToken` en signUp/signIn/reset si está configurado
    (hCaptcha/Turnstile en Supabase Attack Protection).
  - **E2E**: `scripts/e2e-auth-password.mjs` (W7–W12 + W18, ejecutado OK en
    Integration), módulo compartido `scripts/e2e-auth-steps.mjs`, suite APK
    ampliada (C2 en dispositivo, cambio de contraseña/probe, reboot opcional con
    `E2E_APK_REBOOT=1`, modo avión real, logcat sin fatales) y script offline W1–W4
    verificado OK.
  - **Pruebas locales**: **131 de scripts + 375 de Angular = 506**.
  - HTTP 429 real: se documenta como limitación aceptada (no se provoca).

## Deuda restante (A1)

- **Laboratory y main**: sin migración SQL ni pruebas A1 todavía; se harán en la
  promoción (G5) con su pre-check y aprobación G2 propios.
- **Limpieza manual** (hallazgo F): en Integration quedaron filas de prueba con
  las cuentas E2E (`ovanequi.integration.e2e@gmail.com` y
  `ovanequi.integration.e2e+usuario2@gmail.com`) y 2 usuarios Auth pendientes en
  Authentication → Users; registro en `evidencias/e2e-auth-users-pending-cleanup.json`.
- **Confirm email ON** (diferencia con D4 del diseño v10): se mantiene activado;
  C1 se ejecuta en dos etapas (registro → confirmación manual → autenticación).
- **Contraseña E2E**: **rotada el 31/12/2026 (B1)** — ya no hay ninguna contraseña en
  el código. La vigente se lee de `OVA_E2E_PASSWORD_<AMBIENTE>` (no en Git/logs/evidencias);
  la temporal y la errónea de la captura C1 se derivan con PBKDF2
  (`derivarContrasenasCaptura` en `lib/e2e-accounts.mjs`) y la Etapa B restaura la
  vigente tras cada cambio de contraseña, con auto-recuperación si una corrida quedó
  interrumpida. Valor vigente solo en `~/.config/ova-e2e-credentials.env` (600) de
  cada máquina; Laboratory y main usan contraseñas distintas (no expuestas).
- **Aplicar la migración SELECT en Integration**: el SQL actualizado de
  `supabase/schema.sql` (`Users select own …` + `grant select`) debe ejecutarse en
  Integration antes de correr las suites que verifican T16.
- **SMTP y CAPTCHA en Supabase Dashboard**: configurar SMTP (Resend/Brevo gratis) y
  hCaptcha/Turnstile solo si aparecen spam; la app ya está preparada.
- **Resolución de conflictos offline** (12): sin versionado/conflictos.
- **RLS por email** descartada (Plan B); `user_id` es el diseño principal.
- **Rama `feat/a1-fase2`**: commits locales sobre `origin/Integration` (`5c1fbce`),
  sin push/PR todavía (ver docs/19).

