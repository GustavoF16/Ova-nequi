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
4. Guards de `/home` y `/certificados` sin sesión.
5. Registro de una cuenta de prueba.
6. Inicio de sesión.
7. Módulo enviar dinero (3 respuestas correctas).
8. Módulo recibir pagos (opción segura).
9. Módulo pagar servicios (crucigrama 100 % y sopa de letras).
10. Módulo simulación: un `POST /simulations`.
11. Módulo encuesta: un `POST /surveys`; guarda su ID y su huella `fp:survey:` en `syncedOps`.
12. Encuesta duplicada con red: mismo contenido y nuevo guardado → sin `POST` nuevo (ni intento), log `Envío omitido, ya sincronizado`.
13. Simulación duplicada con red: mismo contenido → sí se inserta (historial) y no se guarda huella `fp:simulation:`.
14. Progreso local del curso al 100 % en los 5 módulos.
15. Modo sin conexión: se encolan dos encuestas, dos simulaciones y dos certificados (6 elementos, mismo contenido y distinto ID); no sale ningún `POST` sin red; al reconectar se insertan 1 encuesta, 2 simulaciones y 1 certificado y se omiten 2 duplicados.
16. Certificado duplicado con red tras recargar la página: sin `POST` nuevo (la huella persiste en `localStorage`).
17. Certificado: descarga del PDF.
18. Reintento de un ID ya sincronizado (corte entre el HTTP 201 y el vaciado de la cola): sin `POST` nuevo.
19. Otro usuario con el mismo contenido: sí se inserta (la huella incluye el correo).
20. Monitoreo de 22 s (un ciclo del sondeo de conectividad).
21. Logs internos sin entradas de nivel `error`.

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
  incluidas `09b-encuesta-duplicada-omitida.png`,
  `09c-simulacion-duplicada-historial.png`, `10a-offline-encolado.png`,
  `12b-reintento-mismo-id.png` y `12c-segundo-usuario.png`);
- `resumen.json` (pasos, hosts, escrituras API, intentos POST, `syncedOps`,
  omisiones por idempotencia, errores de consola/red);
- `logs-aplicacion.json` (todos los logs internos);
- `certificado-nequi.pdf`.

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

- Cada corrida crea un usuario de prueba local y una fila ficticia en
  `surveys`, `simulations` y `certificates` de Supabase; se pueden borrar
  desde el dashboard.
- Los pasos de duplicados cuentan intentos de `POST` y respuestas `2xx` a
  `/rest/v1/surveys|simulations|certificates`, y verifican el registro
  `syncedOps` y el log `Envío omitido, ya sincronizado`; requieren un build
  con la idempotencia de sincronización (`src/app/services/sync-idempotency.ts`,
  Integration en adelante).
- Las simulaciones no se deduplican por contenido: un guardado idéntico
  produce una fila nueva a propósito (historial).
- Los `401` del sondeo de conectividad a Supabase y las peticiones
  `ERR_ABORTED` por navegación son esperados y se clasifican aparte.
- Los cortes de red transitorios (`ERR_CONNECTION_RESET`) se reportan como
  incidencias de entorno y no como fallo, siempre que ningún paso de la prueba
  falle: si un módulo no cargara, su paso correspondiente fallaría igualmente.
- El script está pensado para ejecutarse manualmente o desde Jenkins con
  `E2E_HEADLESS=1`; no se ejecuta en cada build para no escribir filas de
  prueba en cada corrida.
