# 24 - Estrategia de Integración Continua y Despliegue Continuo

> **Actualización del 31 de diciembre de 2026:** Jenkins fue **retirado del
> pipeline** y reemplazado por GitHub Actions, siguiendo la decisión de
> ejecutar CI/CD gratis con la cuenta estudiante (repo público → Actions
> ilimitado). El CI en la nube sigue en `ci.yml` + `android-apk.yml`; el
> despliegue local (`deploy.yml`) y el análisis SonarQube local
> (`sonar-local.yml`) corren ahora en el runner self-hosted `ubuntu-katana`
> sobre Ubuntu 26.04, con el mismo comportamiento que el pipeline anterior:
> espera del CI para el mismo SHA, imagen `ova-nequi:<rama>-<SHA>`,
> `deploy-local-environment.ps1` (un solo ambiente + rollback), SonarQube
> encendido → analizado → exportado → **apagado al final**, y Quality Gate
> informativo. El `Jenkinsfile` quedó archivado en `legacy/` como histórico
> (113 builds conservados en `~/Documents/Jenkins`). La convivencia local
> (3 ramas, volumen `sonar_postgres_data`) + Cloud (solo `main`) se mantiene.
> El secret `SONAR_LOCAL_TOKEN` da token de análisis al workflow; el token
> de SonarQube Cloud sigue en `SONAR_TOKEN`. Esta sección prevalece sobre
> las anteriores.

> **Actualización del 19 de diciembre de 2026:** cadena completa
> Integration → Laboratory → main promovida con PRs manuales (#72–#76, #78,
> #79); builds `OVA-Nequi-Integration` #37, `OVA-Nequi-Laboratory` #5 y
> `OVA-Nequi-Pipeline` #26 en `SUCCESS`, con producción desplegada en
> `43c18b7`, 188 pruebas, cobertura 90.93 % y Quality Gate OK. Se creó el
> gate «OVA Nequi - Código completo» (informativo, predeterminado para los
> tres proyectos) y `Jenkinsfile` pasa `-Dsonar.projectVersion=%BUILD_NUMBER%`.
> SonarQube sufrió cortes transitorios durante los análisis; la pipeline
> esperó la recuperación y reintentó. Esta sección prevalece sobre las
> anteriores. Detalles en la sección
> «Ciclo completo del 19 de diciembre de 2026» y en la
> [línea base vigente](./26-current-state-baseline.md).

> **Actualización del 10 de diciembre de 2026:** El PR #36 llegó a
> `Integration`, pero el primer despliegue Jenkins se canceló tras quedar
> bloqueada la compilación Docker. Los trabajos locales están deshabilitados;
> GitHub Actions sigue activo. El servicio Windows Jenkins aún requiere
> detenerse con permisos de administrador. Consultar el estado, el respaldo
> y el traslado en la [línea base vigente](./26-current-state-baseline.md).
> Las secciones y cifras anteriores a esta fecha son históricas.

> **Actualización del 14 de diciembre de 2026:** La rama
> `chore/jenkins-three-environments` incorpora un ciclo automático para
> SonarQube local (encender, analizar, exportar y apagar), un bloqueo
> compartido entre los trabajos de Jenkins y la verificación de que `main`
> permanece detenido. Los detalles y sus límites están en la sección
> «Ciclo automático de SonarQube y despliegue de los tres ambientes», que
> prevalece sobre las descripciones anteriores del ciclo de SonarQube.
> Estos cambios todavía no se han ejecutado en el pipeline completo.

## Propósito

Establecer una estrategia reproducible de integración continua para OVA Nequi. La automatización de ambientes se fusionó en `Integration`; su ejecución completa y su despliegue real siguen pendientes. No publica imágenes en un registry.

## Estado vigente de las herramientas

| Componente | Estado | Evidencia y límite |
|---|---|---|
| Jenkins | **Retirado del pipeline** (31/12/2026); archivo histórico | `Jenkinsfile` archivado en `legacy/`; los 113 builds se conservan en `~/Documents/Jenkins` y ya no se ejecutan. |
| GitHub Actions (CI nube) | **Vigente** | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta lint, pruebas con cobertura, build de producción, validación Compose, build Docker y smoke test HTTP en `ubuntu-latest`; `android-apk.yml` construye la APK. |
| GitHub Actions (runner local) | **Vigente** | Runner self-hosted `ubuntu-katana` (servicio systemd en esta laptop) ejecuta [`deploy.yml`](../.github/workflows/deploy.yml) y [`sonar-local.yml`](../.github/workflows/sonar-local.yml). |
| SonarQube Community local | **Vigente (3 ramas)** | Compose en [`sonarqube/docker-compose.yml`](../sonarqube/docker-compose.yml); volumen `sonar_postgres_data` conserva el historial; `sonar-local.yml` enciende, analiza, exporta a `SonarQube-Reportes/` y apaga al final. |
| SonarQube Cloud Free | Workflow configurado; analiza pushes a `main` | `.github/workflows/ci.yml` analiza solo los pushes a `main`, después de generar cobertura, con el secreto `SONAR_TOKEN`. |
| Travis CI | No integrado | Servicio activo. La página oficial publica planes mensuales de USD 15 por uso y USD 78+ ilimitado; los créditos OSS requieren solicitud. La página de facturación indica que el trial gratuito no está disponible. |
| CodeShip | No integrado; fuera de ciclo de vida activo | CloudBees anunció su fin de vida. GitHub Actions cubre la función de CI alojada que se necesitaba. |

## Pipeline y propuesta de despliegue

El workflow de GitHub Actions se dispara en `push`, `pull_request` y `workflow_dispatch`, usando runners estándar hospedados en Ubuntu. Para un repositorio público, GitHub anuncia uso gratuito de runners estándar sujeto a sus condiciones vigentes.

1. Checkout del repositorio.
2. Node.js 24 y caché npm.
3. `npm ci`.
4. `npm run lint`.
5. Pruebas unitarias con Vitest en Chrome mediante Playwright y reporte
   Istanbul en `coverage/app/lcov.info`.
6. Build Angular de producción.
7. `docker compose config --quiet`.
8. Build de la imagen y smoke test HTTP en `/login`.
9. SonarQube Cloud en pushes a `main`, después del CI y solo cuando estén configurados los valores de GitHub.

En PR, el workflow conserva sus verificaciones habituales de lint, pruebas y compilación. El plan Free no ejecuta un análisis Sonar con Quality Gate antes de fusionar; el análisis Cloud ocurre en el push a `main` generado por el merge.

## Historia del pipeline Jenkins (secciones conservadas como registro)

> Las secciones siguientes describen el pipeline de Jenkins que operó hasta el
> **31/12/2026**. Se conservan como registro histórico detallado; el pipeline
> vigente es el de GitHub Actions descrito en la actualización inicial, el
> README y [`15 - Docker deployment`](./15-docker-deployment.md).

El `Jenkinsfile` fusionado en `Integration` sondeaba cambios cada cinco minutos (`pollSCM`), esperaba a que SonarQube informara `UP` y, si un análisis fallaba mientras el servidor respondía, realizaba hasta cuatro reintentos. Si todos fallaban, bloqueaba el despliegue; si SonarQube dejaba de responder, esperaba su recuperación. El script de espera de GitHub Actions exige que `ci.yml` y `android-apk.yml` terminen exitosamente para el mismo SHA, rama y evento `push`. Espera hasta 60 minutos y bloquea el despliegue ante un fallo o vencimiento del plazo.

Con Vitest, la etapa de pruebas usa `npm test` y genera
`coverage/app/lcov.info`, la ruta configurada para SonarQube.

### Flujo del despliegue local en esta rama

1. Los trabajos Jenkins deben configurarse exclusivamente para las tres ramas permanentes. Cada rama ejecuta su propio `Jenkinsfile`; la configuración nueva llega a `Laboratory` y `main` solo después de promoverla mediante PR.
2. Jenkins ejecuta validaciones y análisis Sonar en proyectos separados por rama: `OVA-Nequi-Integration`, `OVA-Nequi-Laboratory` y `OVA-Nequi` para `main`. El token debe tener permisos suficientes para analizar esos proyectos. El pipeline espera que la tarea de análisis termine correctamente; el resultado del Quality Gate permanece informativo.
3. La imagen `ova-nequi:<rama>-<SHA>` se construye antes de detener el ambiente activo. Los workflows `ci.yml` y `android-apk.yml` deben aprobar para el mismo commit.
4. El script de despliegue adquiere un bloqueo compartido y comprueba que el commit siga siendo la cabecera de la rama. Rechaza cambios si hay más de un ambiente de aplicación activo o un respaldo pendiente.
5. Se detiene el ambiente de aplicación anterior y se inicia el destino en el puerto de su ambiente (8080 main, 8082 Integration, 8083 Laboratory). Si falla el inicio o `/login`, se intenta restaurar el contenedor anterior y se informa cualquier fallo de recuperación.
6. La implementación y sus pruebas simuladas no equivalen a una ejecución real de Jenkins ni prueban las funcionalidades de la aplicación. Mantener el trabajo anterior desactivado hasta validar el flujo completo.

La consulta requiere conectividad saliente del runner a `api.github.com`. El despliegue es local, de un solo ambiente y puede interrumpir brevemente la instancia durante la recreación del contenedor.

Los puertos locales son 8080 (`main`), 8082 (`Integration`) y 8083 (`Laboratory`), definidos en `scripts/environment-ports.ps1` (ejecutado con `pwsh` en Ubuntu), con URL amigable por ambiente: `http://main.localhost:8080`, `http://integration.localhost:8082` y `http://laboratory.localhost:8083`; los scripts comprueban `127.0.0.1:<puerto>`. Se mantiene un único ambiente encendido a la vez. `docker-compose.yml` declara los tres servicios con `profiles` (`main`, `integration`, `laboratory`), cada uno con su puerto y su `OVA_ENVIRONMENT` de compilación. En GitHub Actions, `ci.yml` resuelve ambiente y puerto por rama para el build y el smoke test, de modo que cada rama valida su propia configuración. La etapa de validación de Compose ejecuta `config` sobre el archivo base y `config --quiet` con cada profile (`main`, `integration`, `laboratory`), para validar también los tres servicios de la aplicación.

## Ciclo automático de SonarQube y despliegue de los tres ambientes

Lo descrito en esta sección nació en la rama
`chore/jenkins-three-environments` del pipeline Jenkins. Desde el 31/12/2026 el
mismo ciclo lo ejecuta `sonar-local.yml` en el runner `ubuntu-katana` de GitHub
Actions, probado con pruebas unitarias y con los contenedores reales de
SonarQube.

### Ciclo automático de SonarQube

El workflow `sonar-local.yml` controla el ciclo de vida de SonarQube local. El orden de las
etapas es:

1. `Start SonarQube`: comprueba `sonarqube-db` y `sonarqube`, enciende los
   que estén detenidos (primero la base de datos) y espera, como máximo
   15 minutos, a que SonarQube responda `UP`.
2. `Install`, `Lint`, `Test` y `Test Deployment Scripts`.
3. `SonarQube Analysis`: vuelve a comprobar que SonarQube esté encendido,
   ejecuta el scanner y espera a que la tarea de análisis termine. Si el
   análisis falla con el servidor disponible, realiza hasta cuatro
   reintentos; si todos fallan, bloquea el despliegue.
4. `Quality Gate (informativo)` y `Export SonarQube Report`: exporta los
   hallazgos, las métricas y el estado del Quality Gate.
5. `Pause SonarQube`: verifica que los reportes de este commit existan y
   detiene `sonarqube` y `sonarqube-db` de forma ordenada.
6. `Build`, `Docker Build`, espera de GitHub Actions y `Deploy`.

Al terminar, la limpieza final comprueba que SonarQube quede apagado. Solo
lo deja encendido si otro trabajo de Jenkins lo está utilizando. Si una
ejecución falla o se interrumpe, la siguiente la recupera en
`Start SonarQube`, porque esa etapa no depende de ningún estado previo.
Los scripts de SonarQube solo encienden y detienen contenedores
existentes: nunca crean ni eliminan contenedores, imágenes o volúmenes.

### Optimización de memoria

La máquina virtual de Docker Desktop tiene un límite de 3,47 GiB. Con
SonarQube encendido, `sonarqube` ocupa 1,73 GiB y `sonarqube-db` unos
60 MiB, más de la mitad de ese límite (medido el 14 de diciembre de
2026). La primera ejecución de Jenkins se bloqueó en `RUN npm run build`
con SonarQube encendido. Detener SonarQube antes del build deja esa
memoria disponible para construir la imagen.

Medido con los contenedores reales: la detención ordenada tardó 12
segundos y el encendido hasta responder `UP` tardó 64 segundos. La
memoria se libera dentro de la máquina virtual de Docker; el contador de
memoria libre de Windows no cambió de forma apreciable.

### Bloqueo compartido entre trabajos de Jenkins

Jenkins puede ejecutar dos trabajos a la vez. Para que dos trabajos
independientes no interfieran, las operaciones sobre SonarQube (encender,
analizar, exportar y apagar) están protegidas por un bloqueo compartido,
implementado en `scripts/sonarqube-lock.ps1`:

- Un trabajo solo usa SonarQube mientras posee el bloqueo. Lo toma en
  `Start SonarQube` y lo libera al terminar `Pause SonarQube`.
- Si otro trabajo en ejecución posee el bloqueo, el nuevo espera como
  máximo 15 minutos. Si no se libera, falla con un mensaje que indica
  qué trabajo lo tiene. Nunca usa SonarQube sin el bloqueo.
- El bloqueo registra qué trabajo y qué número de compilación lo poseen.
  Si esa compilación ya terminó, o lleva más de 15 minutos sin escribir
  en su registro, el bloqueo se considera abandonado y el siguiente
  trabajo lo toma.
- Solo el trabajo que posee el bloqueo puede detener SonarQube. Antes de
  detenerlo también respeta a los demás trabajos activos que todavía no
  usan el bloqueo, por ejemplo uno que ejecute un `Jenkinsfile` anterior.

La protección es completa únicamente cuando los dos trabajos ejecutan
este `Jenkinsfile`.

### Quality Gate informativo

El Quality Gate es informativo. Un Quality Gate en estado `ERROR` no
bloquea el despliegue: el reporte se publica con ese estado y la pipeline
continúa. Si no se puede consultar, el reporte se publica como `UNKNOWN`.
Lo que sí bloquea el despliegue es un análisis que no termina
correctamente, porque el scanner falla en todos los reintentos o porque
la tarea de análisis termina en `FAILED`. En ese caso no se publica el
reporte y SonarQube no se detiene.

### Reportes automáticos

Cada ejecución exporta sus reportes en `OVA NEQUI\SonarQube-Reportes`,
dentro de una carpeta nueva denominada `<fecha>_<rama>_<commit>`, con
`hallazgos.json`, `hallazgos.csv` cuando hay hallazgos, `metricas.json` y
`manifiesto.json`. El manifiesto identifica la rama, el commit, la fecha y
el resultado del análisis. Las carpetas anteriores no se sobrescriben.
El token se obtiene del secreto `SONAR_LOCAL_TOKEN` de GitHub Actions; no se guarda en el repositorio ni en los reportes.

### Promoción manual y despliegue exclusivo

La promoción sigue siendo `Integration → Laboratory → main` mediante Pull
Requests aprobados manualmente. Ni los workflows de GitHub Actions fusionan
ramas ni promocionan cambios de forma automática.

Solo un ambiente web de OVA Nequi permanece activo. El script de
despliegue rechaza la operación si ya hay dos ambientes corriendo y, al
desplegar una rama distinta de `main`, verifica que el contenedor de
producción (`ova-nequi-app`) quede detenido antes de dar el despliegue
por válido. El script reemplaza el contenedor del ambiente y conserva las
imágenes; solo elimina su propio contenedor de respaldo temporal.

### Base de datos Supabase por ambiente

Cada ambiente (`Integration`, `Laboratory`, `main`) usa su propio proyecto
Supabase. La configuración se genera en el build desde
[`supabase/environments.json`](../supabase/environments.json), por lo que
el despliegue inyecta la del ambiente en la imagen Docker y GitHub Actions en el APK
de cada rama. Detalles y procedimiento en
[31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md).
La decisión anterior de compartir una sola base quedó registrada en
[29 - Limitación temporal](./29-temporary-shared-supabase-database.md).

### Limitaciones pendientes

- El ciclo completo ya se validó en ejecuciones reales (builds #4, #6, #7,
  #11, #22, #24, #26 y #37 de Integration, más Laboratory #5), por lo que
  los ítems de validación inicial de esta sección quedan superados.
- El beneficio de memoria está medido dentro de la máquina virtual de
  Docker y confirmado: el build Docker avanza con SonarQube apagado.
- Los cortes transitorios de SonarQube siguen siendo un riesgo conocido;
  la pipeline espera la recuperación y reintenta, pero un corte prolongado
  puede agotar los reintentos y bloquear el despliegue.
- `npm ci` puede ser muy lento según la red (llegó a 49 minutos en
  Laboratory); no es un defecto del pipeline.
- La limpieza final detiene SonarQube aunque la ejecución haya fallado
  antes de usararlo. Si se había encendido a mano, se detiene igualmente;
  se recupera con la siguiente ejecución o con
  `docker start sonarqube-db sonarqube`.

### Resultado real del build #4 (14 de diciembre de 2026)

El build #4 de `OVA-Nequi-Integration`, sobre `Integration` en el commit
`b9626df`, terminó `SUCCESS` y confirmó en un entorno real todo el ciclo:

- SonarQube estaba apagado y `Start SonarQube` lo encendió hasta `UP`.
- Vitest 40/40 y Pester 72/72.
- El análisis SonarQube se completó (`EXECUTION SUCCESS`).
- La exportación publicó `20261214-173626_Integration_b9626df` y la pausa
  verificó el reporte antes de detener SonarQube.
- El build Docker completó sus 11 pasos con SonarQube apagado.
- GitHub Actions estaba en verde para el mismo commit.
- `Deploy` reemplazó el contenedor de Integration y
  `http://localhost:8080` respondió HTTP 200; `ova-nequi-app` siguió
  detenido.

Los builds #2, #3 y #5 fallaron antes (comilla sin escapar en el `Jenkinsfile`,
timeout al exportar y timeout al consultar la tarea de análisis); los tres
defectos están corregidos. El build #6 (`5acb828`) repitió el ciclo completo
con éxito: Pester 74/74 en Jenkins, exportación
`20261214-191425_Integration_5acb828`, Docker Build de 11 pasos, despliegue
de Integration y HTTP 200, con `main` detenido y SonarQube apagado al final.

### Resultado de los tres ambientes (14 de diciembre de 2026)

Los tres ambientes se desplegaron y verificaron con Jenkins, todos `SUCCESS`:
Integration #7 (`223cbc6`), Laboratory #1 (`ee5bc7a`) y main #22 (`0050d8c`).

- Solo un ambiente web permanece activo: Integration se detuvo al
  desplegar Laboratory, y este al desplegar main.
- Producción (`ova-nequi-app`) sirve `ova-nequi:main-0050d8c…` y
  `http://localhost:8080` responde HTTP 200.
- El Quality Gate de main resultó `ERROR` y no bloqueó el despliegue.
- La promoción entre ramas fue manual mediante PR (#43 y #44).

El 15 de diciembre se promovió **Angular 22** a producción: builds #11
(Integration, `b6156e7`), #3 (Laboratory, `6d0e6fb`) y #24 (main,
`e39086f`), todos `SUCCESS`. `npm audit` quedó en 0 vulnerabilidades y
producción sirve `ova-nequi:main-e39086f…` con HTTP 200.

### Ciclo completo del 19 de diciembre de 2026

Se promovió la cadena completa con PRs manuales, sin cambios automáticos:

| Ambiente | Trabajo de Jenkins | Build | Commit | Resultado |
|---|---|---|---|---|
| Integration | `OVA-Nequi-Integration` | #37 | `47d966b` | SUCCESS |
| Laboratory | `OVA-Nequi-Laboratory` | #5 | `e5d1cbf` | SUCCESS |
| main (producción) | `OVA-Nequi-Pipeline` | #26 | `43c18b7` | SUCCESS |

- **188 pruebas**, cobertura de líneas **90.93 %**, lint limpio y 74/74
  pruebas Pester de los scripts en cada build.
- GitHub Actions en verde para el mismo commit: CI #259 y APK #175.
- Producción quedó en `ova-nequi-app` con la imagen
  `ova-nequi:main-43c18b730ca3d4fb2bd568630fbff4173d8f5dbc` y
  `http://localhost:8080` con HTTP 200; Laboratory e Integration
  detenidos; SonarQube apagado al final.
- El `docker build` recibe `GIT_COMMIT` y `GIT_BRANCH` como build-args, así
  que la web muestra el commit real en la cabecera del log.
- Quality Gate: se creó en la UI **«OVA Nequi - Código completo»**
  (condiciones sobre *Overall Code*: cobertura ≥ 80 %, duplicación ≤ 3 %,
  ratings A/A/A), informativo y dejado como predeterminado para los tres
  proyectos. `Jenkinsfile` pasa `-Dsonar.projectVersion=%BUILD_NUMBER%`.
- SonarQube presentó cortes transitorios durante los análisis; la pipeline
  esperó su recuperación, reintentó y terminó con el análisis cargado:
  reporte `20261219-090240_main_43c18b7`, Quality Gate `OK`.
- Cadena validada en web y APK: login/registro, módulos, cola offline con
  HTTP 201 al reconectar, certificado PDF y log exportado sin errores.

## Coexistencia de SonarQube local y SonarQube Cloud

La convivencia es técnicamente viable porque los dos análisis se ejecutan en servicios y contextos distintos:

- El análisis local continúa usando [ `sonar-project.properties`](../sonar-project.properties), que conserva `sonar.host.url=http://localhost:9000`.
- El paso SonarQube Cloud de GitHub Actions establece `sonar.host.url=https://sonarcloud.io` y los parámetros de proyecto mediante argumentos del scanner; no modifica el archivo local.
- No sustituir la URL local ni copiar tokens a `sonar-project.properties`, YAML, capturas o commits.
- El workflow usa el secreto `SONAR_TOKEN` y las variables `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`, que se obtienen al importar el proyecto a SonarQube Cloud.
- El análisis Cloud se activa únicamente en pushes a `main`. Las PR siguen ejecutando CI, pero el plan Free no publica un Quality Gate Sonar antes de la fusión.

Según la documentación oficial vigente, el plan Free permite análisis ilimitado de proyectos públicos y análisis de la rama principal. El análisis de PR en Free solo está disponible después de que el PR se fusiona a `main`; no ofrece Quality Gate Sonar previo a esa fusión. El plan OSS ofrece análisis de ramas y PR sin ese límite cuando el proyecto cumple los criterios OSS.

La página de precios de Travis CI muestra, además de los importes mensuales, equivalentes anuales de USD 13,75/mes para el plan por uso y USD 72+/mes para el ilimitado. La documentación oficial dice que los trials gratis están actualmente no disponibles y describe opciones de soporte por tickets y soporte premium. Revisar la página de precios antes de contratar, ya que las tarifas y condiciones pueden cambiar.

### Requisitos para habilitar Cloud

1. Crear o seleccionar una organización en SonarQube Cloud e importar `GustavoF16/Ova-nequi` desde GitHub bajo el plan Free.
2. Elegir **With GitHub Actions** como método de análisis y obtener la organización y project key del asistente.
3. En **Settings → Secrets and variables → Actions**, crear el secreto `SONAR_TOKEN` y las variables `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`.
4. Fusionar el workflow a `main`; después de una ejecución CI exitosa, el paso SonarQube Cloud analiza `main` con `coverage/app/lcov.info`.
5. Revisar el resultado y Quality Gate en SonarQube Cloud. Los PR tienen CI antes del merge, pero no un análisis Sonar pre-merge en Free.
6. Mantener el análisis local en `sonar-local.yml` y validar de forma independiente que continúa usando `http://localhost:9000`.

## Promoción de la rama de entrega a `main`

La rama `entrega-integracion-continua` está 62 commits por delante y 0 por detrás de `origin/main`; el diff local reporta 173 archivos con 36.616 inserciones y 512 eliminaciones. Es una promoción amplia del proyecto, no solo del workflow CI. Se recomienda abrir un pull request, revisar el diff completo y esperar los checks antes de fusionar. Esta estrategia no realiza ni autoriza automáticamente el merge.

## Roadmap de CI/CD

| Prioridad | Acción | Criterio de aceptación |
|---|---|---|
| P0 | Revisar en un PR la diferencia entre `entrega-integracion-continua` y `main` | Diff entendido y CI aprobada antes del merge |
| P0 | Conservar el workflow de Actions actual | Runs de lint, tests, build, Compose y Docker en verde |
| P1 | Crear proyecto Cloud Free y configurar secreto/variables del workflow | Proyecto enlazado y configuración de Actions completa |
| P1 | Ejecutar el análisis Cloud en `main` | Run exitoso y Quality Gate visible; PR pre-merge continúa validado por CI |
| P1 | Confirmar desde `sonar-local.yml` la ejecución del scanner local | Log de scanner y análisis correspondiente visibles en `localhost:9000` |
| P1 | Validar desde el runner `ubuntu-katana` la espera por SHA y el despliegue local por ambiente | GitHub Actions exitoso para el mismo SHA, contenedor activo y `/login` HTTP 2xx |
| P2 | Portabilidad del despliegue en Linux | Runner Ubuntu sin rutas absolutas de una cuenta local (resuelto: `deploy.yml` + `run-e2e-apk.ps1` portable) |
| P2 | Revisar el Quality Gate informativo | Decidir bloqueo solo después de acordar una línea base alcanzable |
| P3 | Evaluar publicación a registry y despliegues adicionales | Destino, credenciales protegidas y aprobación de alcance documentados |

## Referencias oficiales

- [Planes de suscripción de SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
- [Análisis de SonarQube Cloud con GitHub Actions](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/ci-based-analysis/github-actions-for-sonarcloud)
- [Parámetros de conexión y autenticación de SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/analysis-parameters/parameters-not-settable-in-ui)
- [Facturación y uso de GitHub Actions](https://docs.github.com/actions/concepts/billing-and-usage)
- [Fin de vida de CloudBees CodeShip](https://docs.cloudbees.com/docs/cloudbees-common/latest/cloudbees-codeship-eol)
- [Precios de Travis CI](https://www.travis-ci.com/pricing/)
- [Facturación de Travis CI](https://docs.travis-ci.com/user/billing-overview/)
