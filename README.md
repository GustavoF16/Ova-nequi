# OVA Nequi

## Descripción General

OVA Nequi es un Objeto Virtual de Aprendizaje (OVA) accesible, interactivo y multimedia diseñado para facilitar el aprendizaje y uso autónomo de la aplicación financiera Nequi por parte de personas adultas mayores con discapacidad auditiva.

El proyecto fue concebido como una herramienta de inclusión digital y financiera que busca reducir barreras tecnológicas mediante actividades prácticas, recursos visuales, simulaciones, contenido accesible y mecanismos de seguimiento académico.

Aunque el público objetivo principal corresponde a personas adultas mayores con discapacidad auditiva, la plataforma puede ser utilizada por cualquier persona interesada en aprender el uso seguro de Nequi a través de una experiencia guiada y accesible.

---

# Objetivo General

Diseñar e implementar un Objeto Virtual de Aprendizaje accesible, interactivo y multimedia que facilite a la población adulta mayor con discapacidad auditiva el aprendizaje y uso autónomo de la aplicación financiera Nequi mediante recursos visuales, actividades prácticas, simulaciones y mecanismos de evaluación adaptados a sus necesidades de accesibilidad.

---

# Público Objetivo

## Público Principal

Personas adultas mayores con discapacidad auditiva interesadas en aprender el uso de Nequi de manera autónoma.

## Público Secundario

La plataforma también puede ser utilizada por:

- Usuarios generales de Nequi.
- Personas interesadas en educación financiera digital.
- Instituciones educativas.
- Centros de apoyo a población con discapacidad.
- Familiares y cuidadores.



# Funcionalidades Principales

## Gestión de Usuarios

- Registro.
- Login.
- Logout.
- Expiración automática de sesión.
- Persistencia de sesión.

## Seguridad

- Hashing PBKDF2.
- SHA-256.
- Salt Aleatorio.
- Migración de contraseñas heredadas.

## Configuración

- Modo oscuro.
- Ajuste de tamaño de texto.
- Preferencias persistentes.

## Formación

- Enviar Dinero.
- Recibir Pagos.
- Pagar Servicios.
- Simulación práctica.
- Encuesta.
- Seguimiento de progreso.
- Certificados PDF.

## Persistencia

- LocalStorage.
- SQLite.
- Secure Storage nativo para credenciales móviles.

## Sincronización remota con Supabase

La aplicación conserva los datos localmente y también puede sincronizarlos con
Supabase. El modo local/offline sigue funcionando aunque el servicio remoto no
esté disponible. Cada ambiente (`Integration`, `Laboratory`, `main`) puede usar
su propio proyecto Supabase.

Para activarla:

1. Crea un proyecto gratuito en Supabase.
2. Ejecuta [`supabase/schema.sql`](./supabase/schema.sql) en el SQL Editor.
3. Registra el `Project URL` y la clave pública (`anon`/publishable) del proyecto
   en [`supabase/environments.json`](./supabase/environments.json); el build
   genera la configuración. También puedes sobreescribirla con
   `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
4. Verifica que `remoteSyncEnabled` sea `true` en ambos entornos.
5. Ejecuta las pruebas, sincroniza Capacitor y genera nuevamente la APK.

La clave `service_role` nunca debe incluirse en la aplicación. La integración
sincroniza encuestas, simulaciones y certificados y, desde A1, el registro y el
login se vinculan con **Supabase Auth** (best-effort: la app sigue funcionando
offline). Las escrituras se firman con el JWT de la sesión y llevan
`user_id = auth.uid()`; RLS solo permite insertar filas propias y `anon` no tiene
permisos sobre las tres tablas. Sin sesión remota, la cola local espera y se
envía al vincular (reglas R1–R4).
Cada operación se guarda primero localmente. Los botones se bloquean durante el
envío y el servicio evita sincronizaciones concurrentes para impedir registros
duplicados por doble clic, reconexiones simultáneas o eventos repetidos de red.
- Arquitectura preparada para Secure Storage.

### Autenticación remota (A1)
- Proveedor: **Supabase Auth** (clave publique/publishable; jamás service key).
- Registro: alta remota best-effort (`signUp`) sin bloquear el registro local.
- Login: `signIn` best-effort; si queda en sesión remota (`VINCULADA`) se dispara
  el vaciado de la cola pendiente. Si no hay red o sesión remota, la cola espera.
- Escrituras firmadas con `Authorization: Bearer <JWT>` y `user_id = auth.uid()`;
  RLS en Supabase: `auth.uid() = user_id` para `authenticated` en `INSERT` y `SELECT`
  (cada usuario lee e inserta solo sus filas).
- Cambio de contraseña remoto-primero con reconciliación (`probe()`); en
  Integration la confirmación de correo está activada, por lo que la validación
  de C1 se ejecuta en dos etapas (registro → confirmar correo → autenticación).
- **Recuperación de contraseña (A4)**: enlace «¿Olvidaste tu contraseña?» en el
  login y página `/recuperar`. Supabase Auth envía el correo de recuperación
  (SMTP configurable en Supabase Dashboard); al abrir el enlace, la app pide la
  nueva contraseña, la actualiza en Supabase (`updateUser`), alinea el hash local
  si existe y cierra la sesión. El enlace se redirige a `<origen>/recuperar`.
- **CAPTCHA opcional**: si se activa hCaptcha/Turnstile en Supabase (Attack
  Protection) y el widget publica el token en `window.__OVA_CAPTCHA_TOKEN__`, el
  gateway lo envía en `options.captchaToken` en `signUp`/`signIn`/`reset`; sin
  token el comportamiento es idéntico.
- Detalle: [docs/17-known-issues-and-tech-debt.md](docs/17-known-issues-and-tech-debt.md)
  (sección A1), [docs/36-pendientes-a1.md](docs/36-pendientes-a1.md),
  [docs/31-per-environment-supabase.md](docs/31-per-environment-supabase.md).

## Offline First

- Cola de sincronización.
- Persistencia local.
- Recuperación tras reconexión.

## Plataformas

- Web.
- Android.
- Docker.

---

# Tecnologías

## Frontend

- Angular 22
- Ionic 9
- TypeScript 6.0.3
- RxJS
- Zoneless (signals, sin zone.js)

## Móvil

- Capacitor 9
- Android

## Persistencia

- SQLite
- LocalStorage

## Seguridad

- PBKDF2
- SHA-256
- Web Crypto API

## Infraestructura

- Docker
- Docker Compose
- Nginx

## Testing

- Vitest
- Playwright (Chrome)
- Angular TestBed
- **507 pruebas** (132 de scripts + 375 de Angular); cobertura de líneas superior al 93 %
- E2E del curso: `npm run test:e2e` (Chrome visible; requiere la app desplegada en Integration y la variable `OVA_E2E_PASSWORD_INTEGRATION` con la contraseña vigente de la cuenta E2E; ver [docs/33-e2e-web-smoke.md](docs/33-e2e-web-smoke.md))
- E2E de la APK Android: `npm run test:e2e:apk` (APK debug instalada en teléfono o emulador conectado por `adb`; WebView por CDP, SQLite/Secure Storage y selector nativo del PDF; requiere `OVA_E2E_PASSWORD_<AMBIENTE>` y `E2E_APK_SERIAL` si hay varios dispositivos; ver [docs/35-e2e-apk-smoke.md](docs/35-e2e-apk-smoke.md))
- Lanzador supervisado del E2E de la APK: `npm run test:e2e:apk:guard -- -Serial <serial>` (`scripts/run-e2e-apk.ps1`, con guardián de suspensión si no hay salida en el primer minuto)

---

# Inclusión y Accesibilidad

OVA Nequi incorpora mecanismos de accesibilidad orientados principalmente a personas adultas mayores con discapacidad auditiva.

Características implementadas:

- Subtítulos VTT.
- Ajuste de tamaño de texto.
- Modo oscuro.
- Alto contraste.
- Etiquetas ARIA.
- Skip Links.
- Diseño responsive.
- Navegación accesible.

Estos elementos buscan reducir la dependencia de contenido exclusivamente auditivo durante el aprendizaje.



# Arquitectura General

```text
Usuario
    │
    ▼
Angular + Ionic
    │
    ▼
StorageService
    │
    ├── LocalStorage
    ├── SQLite
    └── Secure Storage (Android/iOS)
    │
    ▼
Offline Queue
    │
    ▼
ApiService
    │
    ▼
Supabase REST (opcional)
```

---

# Documentación del Proyecto

Toda la documentación técnica se encuentra en:

```text
docs/
```

## Punto de Inicio

```text
docs/00-documentation-index.md
```

## Resumen Ejecutivo

```text
docs/01-executive-summary.md
```

## Contexto del Negocio

```text
docs/02-business-context.md
```

## Requisitos Funcionales

```text
docs/03-functional-requirements.md
```

## Arquitectura

```text
docs/04-system-architecture.md
```

## Inventario del Repositorio

```text
docs/05-repository-inventory.md
```

## Arquitectura Frontend

```text
docs/06-frontend-architecture.md
```

## Arquitectura de Servicios

```text
docs/07-services-architecture.md
```

## Persistencia

```text
docs/08-storage-and-database.md
```

## Offline First

```text
docs/09-offline-first-strategy.md
```

## Seguridad

```text
docs/10-security-architecture.md
```

## Módulos Funcionales

```text
docs/11-modules-detailed.md
```

## Flujos de Usuario

```text
docs/12-user-flows.md
```

## PWA

```text
docs/13-pwa-architecture.md
```

## Android

```text
docs/14-android-platform.md
```

## Docker

```text
docs/15-docker-deployment.md
```

## Testing

```text
docs/16-testing-strategy.md
```

## Deuda Técnica

```text
docs/17-known-issues-and-tech-debt.md
```

## Roadmap

```text
docs/18-roadmap.md
```

## Historial de Cambios

```text
docs/19-change-history.md
```

## Desarrollo

```text
docs/20-development-guide.md
```

## API

```text
docs/21-api-reference.md
```

## Referencia de Persistencia

```text
docs/22-storage-reference.md
```

## Mantenimiento

```text
docs/23-maintenance-guide.md
```

## CI/CD

```text
docs/24-ci-cd-strategy.md
```

## Auditoría

```text
docs/25-audit-report.md
```

---

# Ejecución Local

## Instalar Dependencias

```bash
npm install
```

## Desarrollo

```bash
npm run start
```

o

```bash
ng serve
```

---

# Producción

```bash
ng build --configuration production
```

---

# Docker

## Build

```bash
docker build -t ova-nequi .
```

## Ejecución

```bash
docker compose up -d
```

Acceso:

```text
http://main.localhost:8080 (main)
http://integration.localhost:8082 (Integration)
http://laboratory.localhost:8083 (Laboratory)
```

---

# Android

Para compilar la APK de un ambiente (cada flavor es una app distinta en el dispositivo):

```bash
ng build --configuration production
npx cap sync android
cd android
./gradlew assembleProductionDebug     # main   -> ova-nequi:...ovanequi
./gradlew assembleIntegrationDebug    # Integration -> ...ovanequi.integration
./gradlew assembleLaboratoryDebug     # Laboratory  -> ...ovanequi.laboratory
```

La APK queda en `android/app/build/outputs/apk/<flavor>/debug/app-<flavor>-debug.apk`.
También se puede abrir el proyecto con `npx cap open android` (requiere Android Studio). Detalle en
[`docs/34-android-application-id.md`](docs/34-android-application-id.md).

---

# Estado Actual

## Implementado

✅ Registro

✅ Login

✅ Configuración

✅ Accesibilidad

✅ Módulos Educativos

✅ Simulación

✅ Encuesta

✅ Progreso

✅ Certificados PDF

✅ Android

✅ Docker

✅ Offline First

✅ Accesibilidad orientada a personas con discapacidad auditiva.

✅ Subtítulos VTT.

✅ Navegación accesible.

✅ Ajuste de tamaño de texto.

✅ Modo oscuro.



## Estado actual y pendientes

✅ Backend remoto Supabase Free configurado y validado

✅ Secure Storage nativo operativo

✅ PWA habilitada en build de producción

✅ Pipeline de tres ambientes (Integration → Laboratory → main) validada de extremo a extremo; migrada de Jenkins a GitHub Actions (runner self-hosted `ubuntu-katana`).

✅ SonarQube analizado en cada build con Quality Gate informativo; el servidor se apaga al final de la pipeline (local en las 3 ramas + Cloud en `main`).

✅ Pruebas E2E
- E2E web y APK (A1) ejecutados en Integration el 28/12/2026: **44/44 checks OK** en web, teléfono Android y emulador (ver [docs/33-e2e-web-smoke.md](docs/33-e2e-web-smoke.md) y [docs/35-e2e-apk-smoke.md](docs/35-e2e-apk-smoke.md))

✅ Proyecto Supabase Free configurado y validado

✅ Sincronización online y offline validada

✅ Protección contra registros duplicados

---

## CI/CD vigente

GitHub Actions reemplaza a Jenkins. El CI en la nube (`ci.yml`) ejecuta en
cada PR y push lint, pruebas con generación LCOV, build Angular de producción,
validación Compose, build Docker y smoke test HTTP; `android-apk.yml` construye
la APK. El despliegue (`deploy.yml`) y el análisis SonarQube local
(`sonar-local.yml`) corren en el runner self-hosted `ubuntu-katana` de esta
laptop: el despliegue espera el CI en la nube para el mismo commit, construye
la imagen `ova-nequi:<rama>-<SHA>`, invoca `deploy-local-environment.ps1`
(regla de un solo ambiente, verificación de la punta remota y rollback) y
verifica `/login` en el puerto 8080 (main), 8082 (Integration) o 8083
(Laboratory); el análisis SonarQube local enciende los contenedores
existentes, analiza las tres ramas, exporta los reportes a
`SonarQube-Reportes/` y los apaga al final (nunca crea ni elimina
contenedores, imágenes o volúmenes). La promoción entre ramas es manual por
Pull Request. No se publica una imagen en un registry y el Quality Gate de
SonarQube es informativo. El histórico de builds de Jenkins (113 ejecuciones)
se conserva en `~/Documents/Jenkins` y el `Jenkinsfile` en `legacy/`.

# Autor

**Gustavo Adolfo Forero Forero**

Politécnico Grancolombiano

Proyecto Académico OVA Nequi

---

# Rama de Referencia

```text
Integration
```