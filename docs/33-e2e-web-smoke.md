# 33 - Prueba E2E del curso con navegador visible

## Objetivo

Tener una prueba automatizada de extremo a extremo que recorra la aplicación
como un usuario real (registro, login, los cinco módulos obligatorios,
progreso local, logs internos y certificado) y muestre el proceso en el
navegador, además de validar que no haya errores en la aplicación web.

Incluye escenarios de duplicados con y sin conexión para comprobar la
idempotencia de la sincronización: encuesta y certificado no se insertan dos
veces, las simulaciones sí (son historial) y un elemento ya sincronizado no se
reenvía ni en petición HTTP.

A diferencia de las pruebas unitarias (`npm test`, Vitest), esta prueba:

- se ejecuta contra la aplicación **desplegada** y detecta sola el ambiente
  encendido (solo hay uno a la vez): lee `supabase/environments.json` y
  `scripts/environment-ports.ps1`, comprueba los puertos 8080/8082/8083 y usa el
  que responde;
- abre **Chrome visible** con cámara lenta configurable;
- escribe datos ficticios reales en Supabase (encuestas, simulaciones y
  certificados), porque completa los módulos.

## Uso

```powershell
npm run test:e2e
# o directamente
node scripts/e2e-web-smoke.mjs
```

Requisitos: la aplicación del ambiente desplegada y Chrome instalado.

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
16. Módulos educativos: video, subtítulos VTT propios, rechazo de archivo no VTT y los 3 enlaces de módulo navegan a su lección.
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
40. Sesión expirada (24 h): con `expires` vencido la app cierra la sesión y redirige a `/login`.

## Logs que muestra

- **Consola del navegador en vivo**: cada mensaje de la página se imprime
  como `[consola:<tipo>] ...` mientras se ejecuta.
- **Logs internos de la aplicación** (los de `LoggingService`): al final se
  imprimen las últimas `E2E_LOG_TAIL` entradas (100 por defecto; `0` imprime
  todas) y se guardan completas en `logs-aplicacion.json` dentro de la carpeta
  de evidencias.
- En la APK el equivalente nativo de la consola es **logcat**:
  ```powershell
  adb logcat -v time | Select-String -Pattern 'chromium|Capacitor|console'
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

## Validación contra un build local

Para probar un cambio antes de que Jenkins lo despliegue se puede servir el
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
- logcat en la APK (`adb logcat`).

Si nginx sirve las peticiones con 200 y el navegador reporta
`ERR_CONNECTION_RESET`, el corte está en la capa de conexión local (Docker
Desktop/WSL2 o reutilización de keep-alive), no en la aplicación.

## Notas

- Cada corrida completa crea dos usuarios de prueba locales y datos ficticios
  en Supabase (Integration en las corridas registradas): 3 filas en `surveys`
  (usuario A `si/si`, usuario A `no/no` y usuario B `si/si`), 4 en
  `simulations` (dos de 50000 y dos de 25000, historial) y 2 en `certificates`
  (certificado original y certificado con nombre/fecha editados). Se pueden
  borrar desde el dashboard.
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
- Los `401` del sondeo de conectividad a Supabase y las peticiones
  `ERR_ABORTED` por navegación son esperados y se clasifican aparte.
- Los cortes de red transitorios (`ERR_CONNECTION_RESET`) se reportan como
  incidencias de entorno y no como fallo, siempre que ningún paso de la prueba
  falle: si un módulo no cargara, su paso correspondiente fallaría igualmente.
- El script está pensado para ejecutarse manualmente o desde Jenkins con
  `E2E_HEADLESS=1`; no se ejecuta en cada build para no escribir filas de
  prueba en cada corrida.
