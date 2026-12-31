# 26 - Línea Base Técnica Actual

## Actualización de CI/CD — 31 de diciembre de 2026

Esta sección prevalece sobre todas las fotografías anteriores de CI/CD de
este documento (las de la era Jenkins/Windows se conservan como registro).

- **El desarrollo y el pipeline corren en Ubuntu 26.04** (laptop MSI Katana):
  Node 24, JDK 21, Docker, `pwsh`, Android SDK y emulador. Ya no hay agente
  Windows.
- **Jenkins fue retirado** el 31/12/2026: `Jenkinsfile` archivado en
  `legacy/` y 113 builds históricos en `~/Documents/Jenkins` (fuera del repo).
- **GitHub Actions es el pipeline único**: `ci.yml` (lint, pruebas con
  cobertura, build, Compose, Docker y smoke HTTP), `android-apk.yml` (APK),
  `deploy.yml` (despliegue local por ambiente en el runner self-hosted
  `ubuntu-katana`, un solo ambiente a la vez: 8080/8082/8083) y
  `sonar-local.yml` (SonarQube local en 3 ramas, apagado al final). SonarQube
  Cloud analiza `main`.
- **Métricas actuales**: 507 pruebas (375 de la app en 29 archivos + 132 de
  scripts en 9 archivos); cobertura de la app: líneas 93.95 %, sentencias
  92.26 %, ramas 86.36 %, funciones 82.55 %; lint limpio.
- **PR #121** (`chore/migracion-ubuntu` → `Integration`) con 15 commits y
  checks verdes.
- **Promoción paso a paso acordada**: Integration estable → replicar en
  Laboratory → estable → `main`. Las políticas/roles del esquema aplicados en
  la base de Integration todavía no están en Laboratory ni `main`.
- Limpieza E2E: `supabase/limpieza-filas-e2e.sql`; Integration quedó limpio el
  31/12/2026 (cuentas Auth conservadas por decisión del usuario).

## Actualización de CI/CD — 19 de diciembre de 2026

Esta sección prevalece sobre todas las fotografías anteriores de CI/CD de
este documento. Fecha local del equipo en Colombia.

### Promoción completa Integration → Laboratory → main

- La cadena se promovió con PRs manuales: #72 a #76 hacia `Integration`,
  #78 `Integration` → `Laboratory` y #79 `Laboratory` → `main`.
- Builds en `SUCCESS`: `OVA-Nequi-Integration` #37, `OVA-Nequi-Laboratory`
  #5 (`e5d1cbf`) y `OVA-Nequi-Pipeline` #26 (`43c18b7`).
- **Producción desplegada** en `43c18b730ca3d4fb2bd568630fbff4173d8f5dbc`:
  contenedor `ova-nequi-app` activo con la imagen
  `ova-nequi:main-43c18b730ca3d4fb2bd568630fbff4173d8f5dbc` en el puerto
  8080. `ova-nequi-laboratory` y `ova-nequi-integration` quedaron
  detenidos; nunca hay dos ambientes web activos.
- El `docker build` recibe `GIT_COMMIT` y `GIT_BRANCH` como build-args, así
  que la cabecera del log de la web muestra el commit real (`43c18b7`,
  rama `main`).
- GitHub Actions en verde para el mismo commit: CI #259 y APK #175. El APK
  debe descargarse de Actions e instalarse manualmente en el dispositivo.

### Calidad y SonarQube

- **188 pruebas** en verde, cobertura de líneas **90.93 %**, lint limpio.
- Quality Gate informativo: no bloquea el despliegue; un análisis
  incompleto sí lo detiene. Se creó en la UI el gate
  **«OVA Nequi - Código completo»** (condiciones sobre *Overall Code*:
  cobertura ≥ 80 %, duplicación ≤ 3 %, ratings A/A/A) y se dejó como
  predeterminado para los tres proyectos.
- `Jenkinsfile` pasa `-Dsonar.projectVersion=%BUILD_NUMBER%`, de modo que
  cada build registra su número de build como versión del proyecto.
- El análisis de main presentó cortes transitorios del servidor; la
  pipeline esperó la recuperación, reintentó y terminó con el análisis
  cargado: reporte
  `SonarQube-Reportes\20261219-090240_main_43c18b7`, Quality Gate `OK`.
- SonarQube quedó **apagado** al final de la pipeline, como en los ciclos
  anteriores.

### Versiones vigentes en producción (19 de diciembre de 2026)

| Componente | Versión |
|---|---|
| Angular / CLI / build | 22.3.4 / 22.3.2 |
| Ionic / toolkit | 9.1.1 / 13 |
| Capacitor core, cli, android y plugins oficiales | 9.2.0 |
| @capacitor-community/sqlite | 9.0.0 |
| TypeScript | 6.0.3 |
| ionicons | 8.1.1 |
| Playwright | 1.66.1 |
| Android compileSdk / targetSdk | 37 (Android 17) |
| Android minSdk | 26 |
| AGP / Gradle / google-services | 9.4.1 / 9.8.2 / 4.5.0 |
| @aparajita/capacitor-secure-storage | 8.0.1 (sin versión 9; validado en el dispositivo) |

Quedan bloqueadas por peers del ecosistema, sin fecha: ESLint 10
(angular-eslint/typescript-eslint exigen 9), Vitest 5 (`@angular/build`
22 fija 4), TypeScript 7 y zone.js 0.16 (los fija Angular).

### Validación funcional del ciclo

- Web y APK: login/registro con almacenamiento seguro, módulos, cola
  offline (simulation, survey y certificate con HTTP 201 al reconectar),
  certificado PDF.
- Log exportado con **0 errores** y cabecera con versión, rama y commit
  reales. Eco de depuración opcional en **Configuración**.

### Corrección OnPush (rama `fix/onpush-mark-for-check`)

- Angular 22 usa **OnPush por defecto**; los 13 componentes ya corrían
  así (el pin `Eager` de la migración se eliminó en `f92a8db`).
- Se añadió `markForCheck()` en las 3 suscripciones a `online$` que
  actualizaban `isOnline` sin marcar la vista: `recibir-pagos`,
  `pagar-servicios` y `certificados`, cada una con su prueba.
- Validación local de la rama: **191 pruebas**, cobertura de líneas
  **90.96 %**, lint limpio y build correcto.
- Siguiente etapa documentada: migración a signals + zoneless.

### Migración a signals + zoneless (rama `chore/signals-zoneless`)

- Los 13 componentes usan signals para el estado de la plantilla;
  `NetworkService.online$` se consume con `toSignal()` y ya no hay
  `markForCheck` manual.
- Zoneless: `provideZonelessChangeDetection()` en `main.ts`; `zone.js`
  eliminado de `polyfills.ts`, de la configuración de pruebas y de las
  dependencias.
- Validación local (22 de diciembre): **226 pruebas**, cobertura de líneas
  **96.39 %** y de sentencias **95.49 %**, lint limpio y build correcto. El
  almacenamiento local y los puertos por ambiente están documentados en
  [32](./32-storage-and-ports-per-environment.md). **Pendiente** la
  validación manual en web y APK.
- Registro paso a paso:
  [30 - Migración a signals + zoneless](./30-signals-zoneless-migration.md).

## Actualización de CI/CD verificada — 14 de diciembre de 2026

Esta sección prevalece sobre las fotografías anteriores de CI/CD de este
documento, incluida la pausa del 10 de diciembre. Fecha local del equipo
en Colombia.

### Build #4 de Integration: primer pipeline completo exitoso

- Rama `Integration`, commit `b9626df7ffc2844da113dcec4a0919c686f07b99`
  (merge del PR #39). El build **#4** de `OVA-Nequi-Integration` terminó
  `SUCCESS`.
- Secuencia verificada en esa ejecución: encendido automático de SonarQube
  (estaba apagado tras el build anterior), lint, pruebas, análisis
  SonarQube, exportación de reportes, **apagado de SonarQube**, build
  Angular, build Docker, espera de GitHub Actions y despliegue de
  Integration.
- `RUN npm run build` dentro del build Docker, que había quedado
  bloqueado en la ejecución #1 del 10 de diciembre, completó esta vez. Es
  la evidencia práctica de que liberar la memoria de SonarQube antes del
  build ayuda en esta laptop.
- `ova-nequi-integration` quedó activo con la imagen
  `ova-nequi:integration-b9626df7ffc2844da113dcec4a0919c686f07b99` y
  `http://localhost:8080` respondió **HTTP 200** después del despliegue.
- `ova-nequi-app` (producción de `main`) permaneció **detenido**.
- SonarQube quedó **apagado** al terminar la pipeline. La siguiente
  ejecución lo enciende sola.
- Reporte exportado en
  `OVA NEQUI\SonarQube-Reportes\20261214-173626_Integration_b9626df`:
  27 hallazgos, resultado del análisis `SUCCESS`, Quality Gate `OK`
  (informativo), manifiesto `estado: completado`.

### Ejecuciones del 14 de diciembre y sus correcciones

| Build | Resultado | Causa | Corrección |
|---|---|---|---|
| #2 | FAILURE | Error de compilación Groovy: comilla sin escapar en la lista Pester del `Jenkinsfile` | `fb52f69` |
| #3 | FAILURE | Timeout de 20 s consultando `/api/issues/search` al exportar | `6d1aa56`: 60 s y 3 intentos |
| #4 | **SUCCESS** | — | — |
| #5 | FAILURE | Timeout de 15 s al consultar la tarea de análisis (`Get-SonarAnalysisStatus`) | `c960759`: timeout de API y reintento hasta el límite del export |
| #6 | **SUCCESS** | — | — |

El build #1 (10 de diciembre) se canceló en Docker Build y está descrito
en la sección siguiente.

### Build #6: confirmación tras las correcciones (14 de diciembre de 2026)

- Rama `Integration`, commit `5acb8282075663245b8ba29d9f6919066e8f35b2`
  (merge del PR #41). `Finished: SUCCESS`.
- Pester en Jenkins: **74/74**. Vitest: 40/40. Lint limpio.
- `npm ci` reportó **5 vulnerabilidades moderadas y ninguna alta**: el
  override de `tar` 8.1.8 surte efecto también en Jenkins.
- Exportación publicada: `20261214-191425_Integration_5acb828`; la pausa
  verificó el reporte antes de apagar SonarQube.
- Docker Build completó los 11 pasos:
  `ova-nequi:integration-5acb8282075663245b8ba29d9f6919066e8f35b2`.
- El despliegue verificó que `ova-nequi-app` seguía detenido y desplegó
  Integration. `http://localhost:8080` respondió **HTTP 200**.
- SonarQube quedó apagado al terminar.

### Ciclo de vida y bloqueo de SonarQube

- Jenkins enciende SonarQube al inicio (`start-sonarqube.ps1`), espera
  `UP` como máximo 15 minutos, lo apaga tras exportar (`pause-sonarqube.ps1`)
  y comprueba al final que quede apagado.
- Un bloqueo compartido (`sonarqube-lock.ps1`) impide que dos trabajos de
  Jenkins usen SonarQube a la vez. Un bloqueo de un build terminado se
  considera abandonado y se recupera.
- Medido en esta máquina: la VM de Docker tiene 3,47 GiB de límite;
  `sonarqube` ocupa 1,73 GiB y `sonarqube-db` unos 60 MiB; el apagado
  ordenado tardó 12 s y el encendido hasta `UP`, 64 s.

### Estado de los ambientes al 14 de diciembre de 2026

| Ambiente | Estado |
|---|---|
| Integration | Activo con el commit `b9626df`; HTTP 200 en el puerto 8080 |
| main | `ova-nequi-app` detenido; imagen estable `main-preserved-462f528` conservada |
| Laboratory | Desplegado (build #1); detenido desde que main tomó el relevo |
| SonarQube | Apagado tras la pipeline; se enciende en la siguiente ejecución |

La imagen anterior de Integration (`ova-nequi:integration-17ef009`) se
conserva. Los scripts no eliminan imágenes ni volúmenes.

### Trabajos de Jenkins

- `OVA-Nequi-Integration` compila `*/Integration`; se habilitó para la
  validación del 14 de diciembre.
- `OVA-Nequi-Pipeline` compila `*/main` y se habilitó para el build #22;
  `main` ya contiene el `Jenkinsfile` nuevo.
- `OVA-Nequi-Laboratory` se creó el 14 de diciembre (rama `Laboratory`).
  Jenkins escucha en el puerto 8085.

### Base de datos Supabase por ambiente

Cada ambiente usa su propio proyecto Supabase (Integration → desarrollo,
Laboratory → pruebas, main → producción), inyectado en el build según
[`supabase/environments.json`](../supabase/environments.json). Ver
[31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md).

### Los tres ambientes desplegados y verificados (14 de diciembre de 2026)

| Ambiente | Trabajo de Jenkins | Build | Commit | Resultado |
|---|---|---|---|---|
| Integration | `OVA-Nequi-Integration` | #7 | `223cbc6` | SUCCESS |
| Laboratory | `OVA-Nequi-Laboratory` | #1 | `ee5bc7a` | SUCCESS |
| main (producción) | `OVA-Nequi-Pipeline` | #22 | `0050d8c` | SUCCESS |

- Cada despliegue detiene el ambiente anterior: nunca hay dos activos.
  Integration se apagó al desplegar Laboratory, y este al desplegar main.
- Estado final: `ova-nequi-app` activo con
  `ova-nequi:main-0050d8caefd49342a9cabec19f51a0511da24c5d` y
  `http://localhost:8080` respondiendo HTTP 200; `ova-nequi-laboratory` y
  `ova-nequi-integration` detenidos; SonarQube apagado.
- En main el Quality Gate resultó `ERROR` y no bloqueó el despliegue:
  confirma que es informativo.
- Todas las imágenes anteriores se conservan (`integration-17ef009`,
  `latest`, `main-preserved-462f528`, entre otras).
- La promoción fue manual con PR: #43 `Integration` → `Laboratory` y
  #44 `Laboratory` → `main`.

### 15 de diciembre de 2026: Angular 22 en producción

- Angular **22.3.3**, CLI 22.3.1, @angular-eslint 22.8.0 y TypeScript
  **6.0.3** (PR #48 y #49).
- `npm audit`: **0 vulnerabilidades** (antes 5 moderadas y 1 alta).
- Builds finales de la cadena, todos `SUCCESS`: Integration #11
  (`b6156e7`), Laboratory #3 (`6d0e6fb`) y main #24 (`e39086f`).
- Estado final: `ova-nequi-app` activo con `ova-nequi:main-e39086f…` y
  `http://localhost:8080` con HTTP 200; `ova-nequi-laboratory` y
  `ova-nequi-integration` detenidos; SonarQube apagado.
- El Quality Gate salió `ERROR` en los tres ambientes y no bloqueó
  ningún despliegue.
- Limitaciones que permanecen: el aviso cosmético de
  `polyfills.ts`/`zone-flags.ts` del builder de pruebas de Angular 22
  (el archivo se incluye igual en el bundle) y la migración pendiente de
  `ChangeDetectionStrategy.Eager` a OnPush.

## Pausa y traslado de equipo — 10 de diciembre de 2026

Esta sección prevalece sobre las fotografías históricas de CI/CD de este
documento. La fecha corresponde a la hora local del equipo en Colombia.

### Punto exacto de la pausa

- El PR [#36](https://github.com/GustavoF16/Ova-nequi/pull/36) se fusionó
  en `Integration`, commit `ad117d66af59279bba33d054ed9776c670ef97b6`.
  CI y Android APK de GitHub Actions finalizaron correctamente para ese
  commit.
- `Laboratory` estaba en `9ea3b058ac004dd9c34f34462f5ed245da0ac1df` y
  `main` en `2240ccc60f19bffa33740933ccae1c9a974e7be8`. No se promovió
  el PR #36 a esas ramas.
- El trabajo local `OVA-Nequi-Integration` ejecutó la compilación #1:
  checkout y Node 24, lint, 38 pruebas de aplicación, 21 pruebas PowerShell,
  análisis Sonar procesado, build Angular y validación Compose pasaron.
  Una consulta Sonar agotó el tiempo de espera y el siguiente análisis
  terminó correctamente. Sonar también registró advertencias de resaltado
  SCSS; deben revisarse, aunque no impidieron completar el análisis.
- La construcción de la imagen Docker quedó sin progreso visible en
  `RUN npm run build`. Se canceló la ejecución #1, que Jenkins registró
  como `Aborted`. No se completaron la imagen, la validación final de
  Actions dentro de Jenkins ni el despliegue. El rollback solo se probó
  mediante simulaciones, no ante un fallo de despliegue real.
- Se observaron aproximadamente 0,5 GB de RAM física disponible y falta de
  respuesta de Docker, Sonar y la aplicación. La presión de memoria es una
  posible causa, no un diagnóstico definitivo. El disco C: tenía espacio
  libre; no se identificó falta de almacenamiento.
- Docker Desktop se reinició para recuperación; Integration y el contenedor
  de Sonar volvieron a arrancar y el login respondió HTTP 200. Después,
  Docker Desktop quedó detenido y su API no estaba disponible. No se
  verificó que Sonar terminara de iniciar antes de la detención. No se
  borraron volúmenes ni datos durante estas operaciones.
- La última imagen de Integration observada fue
  `ova-nequi:integration-17ef009`, **no** el commit del PR #36. El
  contenedor `ova-nequi-app` de producción estaba detenido. No asumir que
  la aplicación desplegada o los tres ambientes están actualizados.
- Los dos trabajos locales, `OVA-Nequi-Integration` y
  `OVA-Nequi-Pipeline`, se verificaron deshabilitados. El servicio Windows
  `Jenkins` continúa **en ejecución y con inicio automático**: se intentó
  detenerlo, pero Windows denegó el acceso sin privilegios de administrador.
  GitHub Actions `CI` y `Android APK` permanece activo por decisión del
  propietario; los nuevos pushes y PR pueden ejecutarlos remotamente.
- El `npm ci` de Jenkins informó 6 vulnerabilidades: 5 moderadas y 1 alta.
  Es un resultado de esa ejecución, no una evaluación de explotabilidad.
  No se ejecutó `npm audit fix` ni `npm audit fix --force`.

### Suspender el servicio Jenkins por completo (histórico)

> Referido al equipo Windows anterior: Jenkins fue retirado el 31/12/2026 y el
> desarrollo migró a Ubuntu. Se conserva como registro; no ejecutar en Linux.

Si se desea que Jenkins tampoco consuma recursos ni arranque al reiniciar
Windows, abrir **PowerShell como administrador** y ejecutar:

```powershell
Stop-Service -Name Jenkins
Set-Service -Name Jenkins -StartupType Manual
Get-Service -Name Jenkins | Select-Object Name, Status, StartType
```

Confirmar `Stopped` y `Manual`. Esto afecta al servicio Jenkins completo,
no solo a un trabajo. Los trabajos ya están deshabilitados; no es necesario
detener el servicio para evitar sus disparos. Para reanudarlo en el futuro,
un administrador puede ejecutar `Start-Service -Name Jenkins`; restaurar el
inicio automático solo si se desea. No habilitar los trabajos hasta revisar
la configuración y autorizar una prueba controlada.

### Respaldo y traslado a otro equipo

1. **No borrar ni formatear el equipo anterior** hasta verificar la
   recuperación. El repositorio remoto no incluye automáticamente archivos
   locales sin commit: hay cambios en `docs/27-ci-platform-integration-report.md`
   y su `.docx`, además de `.tsupgrader/`, una presentación y evidencias
   sin seguimiento. Esta actualización de documentación también es local.
   Revisar `git status --short --branch` y guardar lo necesario en una copia
   privada y cifrada; no publicar archivos sin revisarlos.
2. Clonar el repositorio en el equipo nuevo y comprobar las cabeceras de
   `Integration`, `Laboratory` y `main` antes de cambiar de rama. La rama
   local al documentar era `chore/jenkins-three-environments`; el commit de
   merge está en `Integration`, no en su cabecera local.
3. Identificar y respaldar, solo si se necesita conservar historial y
   configuración, el directorio de Jenkins
   `C:\ProgramData\Jenkins\.jenkins`, las configuraciones Docker y los
   volúmenes de Sonar/PostgreSQL. Verificar nombres y dependencias antes de
   copiarlos. Hacer un respaldo consistente de PostgreSQL con el procedimiento
   apropiado y probar su restauración; no copiar archivos de una base activa
   suponiendo que forman un respaldo consistente.
4. El respaldo de Jenkins puede contener credenciales, claves y datos
   sensibles. Mantenerlo cifrado y privado; nunca subirlo a GitHub.
   Recrear credenciales mediante el gestor del destino cuando sea posible.
   Los secretos de GitHub, Sonar y Supabase no deben incluirse en
   documentación, capturas, comandos compartidos ni commits. El historial
   remoto de Supabase no está incluido en un clon de Git.
5. Instalar y verificar las herramientas necesarias en el equipo destino:
   Git, Node 24, Docker Desktop/WSL, Java y herramientas Android, según el
   uso previsto. Si se conserva Jenkins local, instalar y configurar Jenkins,
   Pester y SonarScanner. El `Jenkinsfile` usa rutas absolutas del equipo
   anterior; deben revisarse y hacerse portables antes de ejecutar Jenkins.
6. El arranque de Docker puede reiniciar contenedores con políticas de
   reinicio. Antes de iniciarlo, revisar el impacto sobre puertos y ambientes.
   Mantener Jenkins deshabilitado y comprobar los datos restaurados antes de
   permitir escrituras o despliegues.
7. Volver a ejecutar lint, pruebas, build y pruebas PowerShell; comprobar
   Sonar y los checks de Actions del SHA exacto. Investigar primero el
   bloqueo de Docker y luego repetir una sola prueba de Integration,
   supervisada. Validar funcionalmente la aplicación; HTTP 200 solo prueba
   respuesta básica. Promover mediante PR a `Laboratory` y después a `main`
   únicamente cuando se complete la validación correspondiente.

### Capacidad y alternativa remota

- Para ejecutar simultáneamente IDE, Android, Docker, Jenkins y Sonar, se
  recomienda una laptop x86-64 con **32 GB de RAM** o más, procesador
  moderno de al menos 8 núcleos, SSD NVMe de 1 TB y virtualización habilitable.
  Con presupuesto limitado, 16 GB ampliables son un mínimo práctico, no una
  garantía de fluidez. No se requiere GPU dedicada para este flujo. Como
  ejemplos a comparar según disponibilidad y precio, Lenovo ThinkPad E16
  Gen 2 AMD y Dell Latitude 5550 admiten hasta 64 GB según sus fabricantes;
  confirmar la configuración concreta y garantía antes de comprar.
- Como alternativa sin servidor local permanente, conservar GitHub Actions
  para CI/APK y evaluar SonarQube Cloud para análisis. Los runners estándar
  hospedados por GitHub son gratuitos en repositorios públicos bajo sus
  condiciones; al consultar la documentación, el runner Linux estándar
  `ubuntu-latest` para repositorios públicos indica 4 CPU y 16 GB de RAM.
  Los límites cambian si el repositorio pasa a privado. Esto no sustituye
  automáticamente Jenkins ni el despliegue local.
- Cloudflare Pages Free puede alojar el frontend estático: documenta 500
  builds/mes y comportamiento SPA sin `404.html` raíz. Deben verificarse
  rutas, PWA, acceso de prueba, límites, privacidad y compatibilidad con
  Supabase antes de publicar; no proporciona tres contenedores ni Jenkins.
- SonarQube Cloud Free permite proyectos públicos, pero el alcance de ramas
  y PR es limitado. El plan OSS puede ampliar análisis de ramas y PR si se
  cumplen sus requisitos; comprobar elegibilidad. El workflow actual debe
  revisarse y configurarse antes de afirmar que el análisis remoto funciona.
- Oracle Cloud Always Free ofrece una alternativa de VM Arm con recursos y
  disponibilidad sujetos a cuenta y región. La documentación consultada
  indica hasta 2 OCPU y 12 GB para cuentas Always Free; puede requerir
  verificación de pago, puede no haber capacidad y las instancias inactivas
  pueden recuperarse. No es equivalente al agente Windows: rutas,
  PowerShell, Docker y despliegue requieren adaptación y validación.
  Revisar límites y posibles cargos antes de crear recursos.

Referencias consultadas:
[GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions),
[runners de GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners),
[planes SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans),
[límites de Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/),
[rutas SPA en Pages](https://developers.cloudflare.com/pages/configuration/serving-pages/) y
[Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
Ejemplos de hardware: [Lenovo](https://psref.lenovo.com/Detail/ThinkPad_E16_Gen_2_AMD?M=21M5004KGP)
y [Dell](https://www.dell.com/support/kbdoc/en-ph/000223024/dell-latitude-5550-laptop-system-guide).

## Propósito

Este documento es el punto de partida oficial para las siguientes fases de
desarrollo. Describe el estado verificado del proyecto al 14 de noviembre de
2026. El estado de CI/CD se complementa con la actualización del 5 de
diciembre de 2026; los resultados anteriores conservan sus fechas y no deben
interpretarse como una nueva ejecución.

## Actualización verificada — 9 de diciembre de 2026

El runner activo es Vitest 4 con Chrome mediante Playwright. `npm test`
ejecuta las pruebas y genera cobertura Istanbul en `coverage/app`, conservando
la ruta que consume SonarQube. La línea base histórica posterior conserva las
versiones y comandos que estaban vigentes en su fecha.

## Identidad del proyecto

- Nombre: OVA Nequi.
- Rama de trabajo utilizada: `feature/entrega-semana5-jenkins` (histórica);
  hoy la rama estable de desarrollo es `Integration`.
- Tipo: aplicación educativa web, PWA y Android.
- Público principal: personas adultas mayores con discapacidad auditiva.
- Frontend: Angular 22.3.4 e Ionic 9.1.1.
- Runtime móvil: Capacitor 9.2.0.
- Lenguaje: TypeScript 6.0.3.
- Persistencia local: `localStorage` en Web y SQLite en Android.
- Persistencia sensible nativa: `@aparajita/capacitor-secure-storage` 8.0.1.
- Pruebas: Vitest 4 con Chrome vía Playwright y cobertura Istanbul.
- Backend remoto: Supabase Free mediante API REST.

## Estado CI/CD actualizado — 5 de diciembre de 2026

- Jenkins tiene una pipeline CI configurada para checkout, lint, pruebas,
  cobertura, análisis SonarQube, build Angular y build Docker.
- Jenkins #8 confirmó checkout, lint, 17/17 pruebas, 44.85% de cobertura de
  statements, build Angular y build Docker. Esa ejecución es anterior a la
  incorporación de SonarQube y no valida el scanner.
- El `Jenkinsfile` configura polling SCM cada cinco minutos; su disparo
  automático aún debe comprobarse en un build posterior. El webhook de
  GitHub queda pendiente hasta disponer de una URL HTTPS accesible desde
  GitHub.
- El último build falló al buscar el scanner porque el `Jenkinsfile` usaba el
  nombre de la sección de Tools (`instalaciones de SonarQube Scanner`) en vez
  de su campo **Name** (`SonarScanner`). La referencia ya está corregida; se
  requiere otra ejecución para confirmar el análisis. Jenkins no espera el
  webhook de Quality Gate; el resultado es informativo.
- No hay publicación de imagen en un registry ni despliegue automatizado
  (CD). Son etapas separadas de la integración con GitHub.

## Estado funcional verificado

Las siguientes funciones fueron probadas en un teléfono Android con la APK
debug más reciente:

| Funcionalidad | Estado |
|---|---|
| Registro y redirección al login | Verificado |
| Login con contraseña hasheada | Verificado |
| Cierre de sesión | Verificado |
| Protección de rutas internas | Verificado |
| Progreso por usuario | Verificado |
| Persistencia después de reiniciar | Verificado |
| Certificado PDF | Verificado |
| Modo avión y estado “Sin conexión” | Verificado |
| Guardado local de encuesta offline | Verificado |
| Restauración del estado “En línea” | Verificado |
| Separación entre tres usuarios | Verificado: 100%, 17% y 0% |
| Sincronización online de encuesta | Verificado |
| Sincronización online de simulación | Verificado |
| Sincronización online de certificado | Verificado |
| Sincronización offline y reintento | Verificado |
| Prevención de registros duplicados | Verificado: un registro por envío |

El mensaje offline de la encuesta informa que los datos se guardaron
localmente y se enviarán al recuperar la conexión.

## Estado de accesibilidad e interfaz

La rama `feat/accessibility-ui-improvements` contiene una fase aislada de
mejoras que no modifica la rama estable remota. Se verificaron los siguientes
cambios:

- `lang="es"`, título descriptivo, `theme-color` y zoom permitido.
- Enlace “Saltar al contenido” y estructura semántica para el login.
- Etiquetas y estados requeridos para login, registro y configuración.
- Foco visible, contraste base, modo oscuro y escalas de texto globales.
- Soporte de `prefers-reduced-motion`.
- Alternativa de teclado para el reto de arrastrar y soltar de recibir pagos.

La página de login fue cargada desde el contenedor Docker actualizado y
respondió `HTTP 200`. El árbol de accesibilidad mostró un formulario nombrado,
campos de correo y contraseña etiquetados, botón “Iniciar sesión” y enlace de
registro.

El enlace `Saltar al contenido` apunta a `#main-content` y únicamente acelera
la navegación hacia el formulario o contenido principal. No valida credenciales,
no inicia sesión y no permite evadir la protección de rutas.

Las mejoras anteriores ya están publicadas en
`feature/entrega-semana3-docker`. Las correcciones de esta auditoría avanzada
están en el árbol de trabajo y requieren aprobación antes de publicarse. La
revisión visual en Android y la prueba con lector de pantalla real permanecen
como validaciones manuales adicionales; la aplicación ya fue verificada con
pruebas estructurales, de teclado, responsive y flujo E2E.

### Resultado de validación E2E de accesibilidad

El 14 de noviembre de 2026 se ejecutó en Docker un flujo E2E con datos
sintéticos. Se verificaron registro, login, redirección a `/home`, navegación
por las seis rutas principales, nombres accesibles en el árbol del navegador,
activación del enlace `Saltar al contenido` con teclado y vista móvil de
390 × 844 px sin desbordamiento horizontal.

La prueba con lector de pantalla real queda pendiente porque el entorno actual
no dispone de uno activo. Puede realizarse gratuitamente con Narrador de
Windows mediante `Win + Ctrl + Enter`. Las pruebas automatizadas, de teclado,
estructura semántica y responsive sí fueron ejecutadas.

La auditoría CLI de axe-core no pudo ejecutarse por incompatibilidad del driver
del entorno de validación (ChromeDriver 152 frente a Chrome 157). Como
alternativa, se ejecutó axe-core 4.10.2 directamente en el navegador integrado
después de limpiar el Service Worker. El resultado final fue cero violaciones
en los criterios auditados: contraste, nombres de controles, landmarks y
texto alternativo de imágenes. La limitación restante es la validación manual
con lector de pantalla real.

### Flujo funcional verificado

Se completó y revisó el flujo:

1. Crear una cuenta de prueba sintética.
2. Iniciar sesión con esa cuenta.
3. Navegar por módulos, progreso y configuración.
4. Verificar regreso al menú y permanencia de la sesión.

También se verificó el cierre de sesión y la protección de rutas: después de
cerrar sesión, acceder directamente a `/home` redirige al formulario de login.

El resultado debe quedar respaldado por tests, lint, build, smoke test Docker y
evidencia de navegación del navegador.

### Resultado de la prueba funcional del 14 de noviembre de 2026

Se ejecutó en Docker sobre `http://localhost:8080` usando únicamente datos de
prueba sintéticos:

| Paso | Resultado |
|---|---|
| Abrir registro | Correcto |
| Crear cuenta de prueba | Correcto |
| Redirección al login | Correcto |
| Iniciar sesión con la cuenta creada | Correcto |
| Abrir módulos | Correcto: `/modulos` |
| Abrir progreso | Correcto: `/progreso` |
| Abrir configuración | Correcto: `/configuracion` |
| Abrir certificados | Correcto: `/certificados` |
| Mantener la sesión durante la navegación | Correcto |
| Cerrar sesión | Correcto: redirige a `/login` |
| Intentar abrir `/home` sin sesión | Correcto: redirige a `/login` |

### Resultado de regresión posterior a la auditoría

| Verificación | Resultado |
|---|---|
| Tests unitarios | 17/17 exitosos |
| Lint | Correcto |
| Build de producción | Correcto, con advertencias CommonJS preexistentes |
| Docker Compose | Contenedores activos |
| `http://localhost:8080/login` | HTTP 200 |
| axe-core 4.10.2 en navegador integrado | 0 violaciones en los criterios auditados |
| Logs Nginx | Sin respuestas 504 |

El enlace `Saltar al contenido` fue verificado como navegación hacia
`#main-content`; no ejecuta autenticación ni permite acceder a rutas protegidas.
Durante la prueba se observaron advertencias de Ionicons y respuestas `504` de
recursos no críticos en el navegador; no bloquearon el registro, el login ni la
navegación validada y quedan como deuda técnica separada.

### Diagnóstico del 504

Se comparó el comportamiento del navegador con el servidor:

- Docker/Nginx respondió `HTTP 200` para `/`, `/login`, `manifest.webmanifest`
  y `ngsw.json`.
- Los logs del contenedor no registraron respuestas `504`.
- El navegador tenía activo `ngsw-worker.js` y varias cachés de Angular Service
  Worker de una versión anterior.
- Después de desregistrar el Service Worker, limpiar sus cachés y recargar,
  la aplicación volvió a cargar correctamente sin reproducir el `504`.

El diagnóstico es una caché PWA/Service Worker desactualizada o una solicitud
intermitente del navegador integrado, no un fallo del contenedor ni de las
rutas de la aplicación. La solución para desarrollo es hacer una recarga
forzada (`Ctrl+F5`) o, desde DevTools, ejecutar **Application > Service
Workers > Unregister** y **Storage > Clear site data**. En una publicación
real se debe esperar la actualización del Service Worker antes de evaluar una
nueva versión y conservar el protocolo HTTPS.

## Diagnóstico y registro de errores

La aplicación incorpora un sistema local y gratuito de diagnóstico en
[`LoggingService`](../src/app/services/logging.service.ts). Su objetivo es
conservar evidencia útil para corregir errores sin enviar datos de la
aplicación a terceros:

- Captura errores globales de Angular, del navegador y promesas rechazadas.
- Registra errores HTTP con método, URL, estado y duración mediante el
  interceptor [`logging.interceptor.ts`](../src/app/interceptors/logging.interceptor.ts).
- Registra fallos y recuperaciones de sincronización offline.
- Conserva como máximo **50 000 entradas** en `localStorage`.
- Incluye una cabecera con versión, rama y commit de la build (generada por
  `scripts/generate-build-info.mjs` antes de build/test/lint/start).
- Eco de depuración opcional: el interruptor **«Eco de depuración en
  consola»** de Configuración reenvía `debug`/`info` a la consola nativa sin
  duplicar entradas y persiste la preferencia.
- Redacta claves que puedan contener contraseñas, tokens, secretos, API keys,
  autorizaciones o salts.
- Permite exportar un archivo JSON y limpiar los registros desde
  **Configuración > Diagnóstico de la aplicación**.

La exportación es manual y no implica costos de infraestructura. Para
diagnosticar un incidente se debe reproducir el problema, exportar el JSON y
revisar `level`, `source`, `message`, `route` y `details`, verificando que no
contenga credenciales antes de compartirlo.

Docker y Nginx envían sus registros al flujo estándar del contenedor y Docker
aplica rotación automática sin costo adicional mediante el controlador
`json-file`: cada contenedor conserva como máximo tres archivos de 10 MB
(aproximadamente 30 MB por contenedor). Esto evita que los logs ocupen el disco
indefinidamente. Se pueden consultar con:

```powershell
docker compose logs --tail=200 ova-nequi
docker compose logs --tail=200 nginx-helper
docker inspect --format='{{json .HostConfig.LogConfig}}' ova-nequi-app
```

La configuración se encuentra en [`docker-compose.yml`](../docker-compose.yml)
y el servidor principal escribe el acceso en `stdout` y los errores en
`stderr` mediante [`nginx.conf`](../nginx.conf). Los registros se conservan
localmente en el equipo donde se ejecuta Docker; no se envían a servicios
externos.

## Persistencia y aislamiento

`StorageService` es la fachada única de persistencia:

1. En Web usa `window.localStorage`.
2. En Android usa SQLite para datos funcionales.
3. En Android/iOS usa Keychain/Keystore mediante
   `@aparajita/capacitor-secure-storage` para `login`, perfiles y claves
   sensibles.
4. Migra una clave sensible antigua desde SQLite al almacenamiento seguro
   cuando se lee por primera vez.
5. Mantiene claves de progreso, encuesta, simulación, certificado y lecciones
   separadas por correo electrónico.

La contraseña no se almacena como mecanismo principal. El perfil guarda
`passwordHash` y `salt`, calculados con PBKDF2 y SHA-256 mediante Web Crypto.
La sesión local contiene un token aleatorio y expiración de 24 horas.

## Offline First y cola

Las encuestas, simulaciones y certificados se guardan primero localmente.
Cuando no existe conectividad se agregan a `pendingSyncQueue`. Cada elemento
incluye:

```typescript
{
  id: string;
  userEmail: string;
  type: 'survey' | 'simulation' | 'certificate';
  data: object;
  timestamp: number;
}
```

Al recuperar la red solo se procesa la cola del usuario activo. Los elementos
de otras cuentas se conservan. Si el servidor falla, el elemento permanece
pendiente y se reintenta posteriormente.

`NetworkService` combina eventos Web y el plugin nativo
`@capacitor/network` 9.0.2. Esto permite reflejar correctamente el modo avión
en Android. La detección no usa `navigator.onLine` como fuente de verdad:
hace un `HEAD` sin CORS con nonce hacia el origen de Supabase, con timeout
de 5 s, cada 20 s y al recuperar foco o visibilidad; un 5xx cuenta como
sin conexión.

## Sincronización remota vigente

El proyecto Supabase gratuito está creado, las tablas están desplegadas y la
sincronización está activa. La configuración ya no está fija en el código: se
genera en cada build desde [`supabase/environments.json`](../supabase/environments.json)
según el ambiente (`Integration`, `Laboratory` o `main`), con
`SUPABASE_URL`/`SUPABASE_ANON_KEY` como sobreescritura. Ver
[31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md).

```typescript
apiUrl: 'https://TU_PROYECTO.supabase.co/rest/v1';
apiKey: 'CLAVE_PUBLICA_ANON';
remoteSyncEnabled: true;
```

La URL de producción configurada para `main` es:

```text
https://izbihbzxspyepwqaemyq.supabase.co/rest/v1
```

La aplicación conserva el comportamiento local cuando no hay red y reintenta
la sincronización mediante `pendingSyncQueue` al recuperar conectividad.

El API REST utiliza:

```text
POST {apiUrl}/surveys
POST {apiUrl}/simulations
POST {apiUrl}/certificates
```

La URL debe terminar en `/rest/v1`. La clave permitida en la app es únicamente
la clave pública `anon`; nunca se debe incluir `service_role`.

El esquema está en [`supabase/schema.sql`](../supabase/schema.sql). Desde A1
(28/12/2026, Integration) la migración SQL 6.1 ampliada está aplicada:
`user_id uuid` en las tres tablas, RLS con `auth.uid() = user_id` solo para
`authenticated`, `anon` sin privilegios sobre las tablas y `INSERT`/`SELECT`
(propios) para `authenticated`. Las escrituras se firman con el JWT de Supabase Auth
y llevan `user_id = auth.uid()`; `user_email` sigue siendo informativo. La
recuperación de contraseña (`/recuperar`) y el SELECT de filas propias están
implementados en la rama `feat/a1-fase2` (29/12/2026); el SMTP de recuperación se
configura en Supabase Dashboard. Detalle en
la sección A1 de [17 - Known Issues](./17-known-issues-and-tech-debt.md).

### Protección contra duplicados

La duplicación se corrigió en dos niveles:

1. Las páginas de simulaciones, encuestas y certificados deshabilitan el botón
   mientras la operación está en curso.
2. `StorageService` impide guardados concurrentes por tipo y serializa
   `flushPendingSyncQueue()`, evitando que dos eventos de conectividad envíen el
   mismo elemento simultáneamente.

La corrección evita nuevos duplicados por interacción repetida. Los registros
duplicados creados antes de esta corrección deben limpiarse manualmente en
Supabase si se desea conservar una sola fila histórica.

## Configuración y artefactos

- Entorno de desarrollo: [`src/environments/environment.ts`](../src/environments/environment.ts).
- Entorno de producción: [`src/environments/environment.prod.ts`](../src/environments/environment.prod.ts).
- Configuración PWA: [`ngsw-config.json`](../ngsw-config.json).
- Configuración Android local: `android/local.properties` (ignorada por Git).
- APK debug verificada:
  `android/app/build/outputs/apk/debug/app-debug.apk`.

No se deben comprometer claves secretas de Supabase
(`secret`/`service_role`, contraseña de la base) ni `android/local.properties`.
La clave publishable (`anon`) es pública por diseño y vive en
`supabase/environments.json`.

## Validación reproducible

Desde la raíz del proyecto:

```powershell
npm install
npm test -- --watch=false --browsers=ChromeHeadless
npm run lint
npm run build
npx cap sync android
Set-Location android
.\gradlew.bat assembleDebug --no-daemon
```

Resultado de la validación del 14 de noviembre de 2026 (histórico):

- Tests: 14/14 exitosos.
- Lint: correcto.
- Build web: correcto.
- Sync Android: correcto.
- Build Android debug: `BUILD SUCCESSFUL`.
- Imagen Docker: construida correctamente.
- Contenedor Docker Compose: operativo.
- Smoke test HTTP: `http://localhost:8080` respondió `HTTP 200`.

El build web todavía muestra advertencias de dependencias CommonJS de
`canvg`, `core-js`, `raf`, `rgbcolor` y `html2canvas`; no impiden compilar,
pero deben tratarse como deuda técnica separada.

## Límites actuales

1. La autenticación remota (A1, Supabase Auth) está implementada en Integration (28/12/2026); Laboratory y main aún no tienen la migración SQL ni las pruebas A1 (se harán en la promoción G5).
2. La autorización por identidad está implementada (`auth.uid() = user_id` con RLS para INSERT y SELECT propios); la recuperación de contraseña y el SELECT de filas propias están implementados en `feat/a1-fase2` (29/12/2026); la UI aún no consume lectura remota.
3. La APK es debug y no está firmada para distribución.
4. `user_email` sigue siendo un dato informativo enviado por el cliente; la autorización real es `user_id = auth.uid()`.
5. La PWA tiene artefactos generados y debe validarse en un servidor HTTPS real.
6. El backend debe diseñar idempotencia persistente y autorización antes de
   un uso multiusuario real.
7. No existe contenido 3D integrado. La integración con Blender queda
   documentada como iniciativa futura y no forma parte del comportamiento
   actual.

## Orden recomendado para continuar

1. Mantener el proyecto Supabase Free y revisar su uso mensual.
2. Promover A1 a Laboratory y main (pre-check, aprobación G2, SQL y pruebas A1 propios) y completar Fase 2 (captura real de 429, A-T14/Suite M manuales).
3. Diseñar idempotencia persistente para reintentos y recuperación de fallos.
4. Validar la PWA en HTTPS real y añadir pruebas E2E.
5. Preparar firma release y distribución únicamente si el proyecto lo requiere.
6. Evaluar un modelo 3D educativo piloto después de completar las pruebas
   integrales y la preparación release.

## Iniciativa futura: contenido 3D

Se considera viable incorporar modelos creados en Blender mediante archivos
`.glb` o `.gltf` y un visor basado en Three.js o Babylon.js. Esta iniciativa
no está implementada, no cambia el funcionamiento actual y no debe bloquear
las fases de autenticación, pruebas, PWA, CI/CD o Android release.

La implementación futura debe usar carga diferida, modelos optimizados para
móvil y una alternativa textual/2D equivalente. Blender y las librerías
recomendadas no requieren costo financiero obligatorio; sí podrían existir
costos opcionales por modelos comerciales, diseño externo, CDN o almacenamiento
adicional. Antes de adoptarla deben medirse tamaño, memoria, batería,
rendimiento, accesibilidad y funcionamiento offline.
