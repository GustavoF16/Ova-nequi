# 24 - Estrategia de Integración Continua y Despliegue Continuo

> **Estado revisado:** 5 de diciembre de 2026. Para los resultados técnicos de la entrega, consultar el [informe de integración CI](./27-ci-platform-integration-report.md) y el [checklist de entrega](./28-entrega-checklist.xlsx).

## Propósito

Establecer una estrategia reproducible de integración continua para OVA Nequi, conservar la instancia local de Jenkins/SonarQube y documentar la integración de SonarQube Cloud sin sobrescribir la configuración local. Esta rama temporal agrega un despliegue local con Jenkins condicionado al resultado de GitHub Actions para el mismo commit de `main`; no publica imágenes en un registry.

## Estado vigente de las herramientas

| Componente | Estado | Evidencia y límite |
|---|---|---|
| Jenkins | CI configurada; CD local preparada en esta rama | `Jenkinsfile` ejecuta instalación, lint, pruebas, análisis SonarQube con hasta 3 intentos, build Angular, validación Compose y build Docker. Si el análisis SonarQube no se completa, la pipeline queda inestable, continúa las validaciones y omite Deploy. En `main`, espera el éxito de GitHub Actions para el mismo SHA antes del despliegue. Sus rutas Docker son específicas del equipo; el Quality Gate local sigue siendo informativo. |
| SonarQube Community local | Configurado y con análisis visible | `sonar-project.properties` apunta a `http://localhost:9000`. Las capturas muestran Quality Gate Passed, cobertura de 33,6 % y hallazgos abiertos; no demuestran por sí solas que el análisis haya sido ejecutado desde Jenkins. |
| GitHub Actions | Configurado y validado | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta lint, pruebas con cobertura, build de producción, validación Compose, build Docker y smoke test HTTP. Runs exitosos: [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233), [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707) y [47581742602](https://github.com/GustavoF16/Ova-nequi/actions/runs/47581742602). |
| SonarQube Cloud Free | Workflow configurado en esta rama; primera ejecución pendiente | `.github/workflows/ci.yml` analiza solo los pushes a `main`, después de generar cobertura. Faltan importar el proyecto y agregar `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`; el plan Free no entrega un Quality Gate de Sonar antes del merge del PR. |
| Docker | Construcción y prueba en Actions; despliegue local desde Jenkins | Compose consume `ova-nequi:latest`, construida por Jenkins, y publica la aplicación en `localhost:8080`. No se publica una imagen en un registry. |
| Travis CI | No integrado | Servicio activo. La página oficial publica planes mensuales de USD 15 por uso y USD 78+ ilimitado; los créditos OSS requieren solicitud. La página de facturación indica que el trial gratuito no está disponible. |
| CodeShip | No integrado; fuera de ciclo de vida activo | CloudBees anunció su fin de vida. GitHub Actions cubre la función de CI alojada que se necesitaba. |

## Pipeline actual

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

Jenkins conserva sus validaciones locales en el agente Windows y sondea cambios del repositorio cada cinco minutos (`pollSCM`). El análisis SonarQube se reintenta hasta tres veces, con esperas progresivas de 15 y 30 segundos. Si los intentos fallan, la ejecución queda `UNSTABLE`, continúa con build, validaciones y espera del CI de GitHub Actions, pero omite el despliegue local. Para `main`, antes de desplegar consulta la API pública de GitHub Actions filtrando por SHA, rama, evento `push` y workflow `ci.yml`; espera hasta 15 minutos y falla de forma cerrada si el run no concluye exitosamente. Así no se expone el Jenkins local a GitHub ni se agrega un token al repositorio. El primer build de `main` inicializa la revisión que Jenkins usa para el sondeo; después, los nuevos cambios detectados en `main` inician la pipeline automáticamente. Las rutas absolutas Docker y el uso de `npm install` siguen siendo deuda de portabilidad; las validaciones de Actions y Jenkins no son idénticas.

Con Vitest, la etapa de pruebas de Jenkins usa `npm test` y genera
`coverage/app/lcov.info`, la ruta configurada para SonarQube. La ejecución
completa de Jenkins y la importación de cobertura por Sonar deben verificarse
en el entorno de CI; generar el archivo localmente no demuestra su análisis.

### Flujo del despliegue local en esta rama

1. GitHub Actions valida lint, pruebas, compilación y el smoke test Docker.
2. Jenkins detecta el cambio por SCM polling y ejecuta sus verificaciones locales.
3. Las ramas diferentes de `main` no despliegan.
4. Si el análisis SonarQube falla tras tres intentos, Jenkins conserva el resultado `UNSTABLE`, completa las validaciones/build y espera igualmente el resultado de GitHub Actions, pero omite Deploy.
5. Si SonarQube responde y la rama es `main`, Jenkins espera el resultado `success` de la ejecución `push` de `.github/workflows/ci.yml` para el mismo `GIT_COMMIT`.
6. Jenkins usa el nombre de proyecto Compose `ova-nequi`, igual al de la instancia local existente, para que `up --force-recreate` reemplace el contenedor administrado por Compose en lugar de chocar con su nombre. Después comprueba que `/login` responda HTTP 2xx en el puerto 8080.

La consulta requiere conectividad saliente del agente Jenkins a `api.github.com`. El despliegue es local, de un solo ambiente y puede interrumpir brevemente la instancia durante la recreación del contenedor.

## Coexistencia de SonarQube local y SonarQube Cloud

La convivencia es técnicamente viable porque los dos análisis se ejecutan en servicios y contextos distintos:

- Jenkins continúa usando [ `sonar-project.properties`](../sonar-project.properties), que conserva `sonar.host.url=http://localhost:9000`.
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
6. Mantener el análisis local en Jenkins y validar de forma independiente que continúa usando `http://localhost:9000`.

## Promoción de la rama de entrega a `main`

La rama `entrega-integracion-continua` está 62 commits por delante y 0 por detrás de `origin/main`; el diff local reporta 173 archivos con 36.616 inserciones y 512 eliminaciones. Es una promoción amplia del proyecto, no solo del workflow CI. Se recomienda abrir un pull request, revisar el diff completo y esperar los checks antes de fusionar. Esta estrategia no realiza ni autoriza automáticamente el merge.

## Roadmap de CI/CD

| Prioridad | Acción | Criterio de aceptación |
|---|---|---|
| P0 | Revisar en un PR la diferencia entre `entrega-integracion-continua` y `main` | Diff entendido y CI aprobada antes del merge |
| P0 | Conservar el workflow de Actions actual | Runs de lint, tests, build, Compose y Docker en verde |
| P1 | Crear proyecto Cloud Free y configurar secreto/variables del workflow | Proyecto enlazado y configuración de Actions completa |
| P1 | Ejecutar el análisis Cloud en `main` | Run exitoso y Quality Gate visible; PR pre-merge continúa validado por CI |
| P1 | Confirmar desde Jenkins la ejecución del scanner local | Log de scanner y análisis correspondiente visibles en `localhost:9000` |
| P1 | Validar desde el agente Jenkins la espera por SHA y el despliegue local de `main` | GitHub Actions exitoso para el mismo SHA, contenedor activo y `/login` HTTP 2xx |
| P2 | Hacer portables Jenkins y su construcción Docker | Agente limpio sin rutas absolutas de una cuenta local |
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
