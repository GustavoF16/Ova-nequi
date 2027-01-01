# 32 - Almacenamiento local y puertos por ambiente

## Objetivo

Completar la separación por ambiente que empezó con Supabase
([31](./31-per-environment-supabase.md)): ahora también se separan los datos
locales de la aplicación (SQLite, SecureStorage, localStorage e IndexedDB) y el
puerto de cada contenedor, manteniendo la regla de **un solo ambiente encendido
a la vez** por recursos de la máquina.

## Fuentes de verdad

| Dato | Archivo |
| --- | --- |
| URL, clave y namespace de Supabase | [`supabase/environments.json`](../supabase/environments.json) |
| Puerto local por ambiente | [`scripts/environment-ports.ps1`](../scripts/environment-ports.ps1) |

Ambos los consume el build mediante `OVA_ENVIRONMENT` (la rama en el despliegue o
`github.head_ref || github.ref_name` en GitHub Actions).

## Mapa vigente

| Ambiente | Supabase (remoto) | Prefijo local | Base SQLite | Puerto |
| --- | --- | --- | --- | --- |
| `main` | `ova-nequi` (producción) | `ova-nequi:main:` | `ova_nequi_db_main` | 8080 |
| `Integration` | `ova-nequi-development` | `ova-nequi:integration:` | `ova_nequi_db_integration` | 8082 |
| `Laboratory` | `OVA-Nequi-Laboratory` | `ova-nequi:laboratory:` | `ova_nequi_db_laboratory` | 8083 |

En el navegador (Chrome) cada ambiente tiene además su URL:
`http://main.localhost:8080`, `http://integration.localhost:8082` y
`http://laboratory.localhost:8083` (`*.localhost` resuelve a 127.0.0.1; los
scripts comprueban `127.0.0.1:<puerto>`).

El helper nginx usa el 8081.

## Cómo se aplica en el código

1. `scripts/generate-supabase-env.mjs` lee el `namespace` del ambiente y genera
   `src/environments/supabase-env.ts` (ignorado por Git) con:
   ```ts
   export const APP_ENV = {
     name: 'Integration',
     keyPrefix: 'ova-nequi:integration:',
     databaseName: 'ova_nequi_db_integration'
   } as const;
   ```
2. [`src/app/services/storage-keys.ts`](../src/app/services/storage-keys.ts)
   centraliza el prefijo y las claves del diagnóstico.
3. `StorageService` aplica el prefijo en el único punto de entrada
   (`saveValue`/`loadValue`): cubre localStorage, SQLite y SecureStorage,
   incluidas las claves dinámicas (`user:<email>`, historiales,
   `pendingSyncQueue`). El criterio de "almacenamiento seguro" se evalúa sobre
   la clave lógica, antes del prefijo.
4. `DatabaseService` usa `APP_ENV.databaseName` como nombre de conexión y base.
5. `LoggingService` usa las claves prefijadas (logs, eco, sesión y archivo
   IndexedDB).

Ejemplo: con `Integration`, la sesión se guarda en
`ova-nequi:integration:login` dentro de `ova_nequi_db_integration` (APK) o de
`localStorage` (web).

## Doble aislamiento en web

Cada ambiente tiene su host y puerto (`main.localhost:8080`,
`integration.localhost:8082`, `laboratory.localhost:8083`), así que en el
navegador son orígenes distintos: localStorage e IndexedDB ya están separados
físicamente. El prefijo añade una segunda capa
(útil si algún día comparten origen) y hace las claves autoexplicativas en el
diagnóstico. En la APK, el `applicationId` por ambiente
([34](./34-android-application-id.md)) ya aísla los datos a nivel de sistema
operativo; el prefijo y el nombre de la base se mantienen como capa adicional.

## Puertos y Compose

- `deploy-local-environment.ps1` publica el puerto del ambiente destino
  (`--publish <puerto>:80`), comprueba que esté libre antes de arrancar y hace
  el health check contra ese puerto. Si falla, hace rollback al ambiente
  anterior, que se reinicia en **su** puerto.
- Se mantiene la regla de un solo ambiente: el script bloquea el despliegue si
  hay más de un contenedor de aplicación encendido (los de Compose también
  cuentan).
- `docker-compose.yml` declara los tres servicios con `profiles`
  (`main`, `integration`, `laboratory`), cada uno con su puerto y su
  `OVA_ENVIRONMENT`. Uso: `docker compose --profile integration up -d`
  (un profile a la vez).
- `ci.yml` resuelve ambiente y puerto por rama y los usa en el build y el smoke
  test del runner.
- `verify-local-deployment.ps1 -Branch <ambiente>` verifica el puerto correcto.

## Consecuencia del cambio

Al aplicar el prefijo también en `main`, el estado local actual de los usuarios
se verá vacío una vez (habrá que volver a iniciar sesión). Los datos anteriores
no se borran: quedan huérfanos en las claves antiguas. Se aceptó porque el
proyecto está en desarrollo y los datos son ficticios.

## Validación ejecutada (22 de diciembre de 2026)

- Build de los tres ambientes: cada bundle contiene **solo** su prefijo y su
  URL de Supabase (verificado por búsqueda cruzada de los otros dos).
- **226 pruebas** de Angular en verde; cobertura de líneas **96.39 %** y de
  sentencias **95.49 %**.
- **81 pruebas Pester** en verde (despliegue, puertos, Compose y scripts de
  SonarQube).
- Lint limpio y build correcto.
- Puertos 8082 y 8083 libres en la máquina; 8080 en uso por producción.
- `docker compose config --quiet` y `docker-compose -p ova-nequi config`
  correctos con los profiles.

## Pendiente / futuras fases

- `applicationId` por ambiente (flavors de Android) para que las APK coexistan
  sin desinstalar: implementado en
  [34 - applicationId por ambiente](./34-android-application-id.md).
- Validación manual en web y APK antes de promover.
