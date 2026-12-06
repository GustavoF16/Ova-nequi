# 24 - Estrategia de Integración Continua y Despliegue Continuo

> **Estado revisado:** 5 de diciembre de 2026. Para los resultados técnicos de la entrega, consultar el [informe de integración CI](./27-ci-platform-integration-report.md) y el [checklist de entrega](./28-entrega-checklist.xlsx).

## Propósito

Establecer una estrategia reproducible de integración continua para OVA Nequi, conservar la instancia local de Jenkins/SonarQube y documentar cómo se puede añadir SonarQube Cloud sin sobrescribir la configuración local. La publicación de imágenes y el despliegue continuo no forman parte del pipeline actual.

## Estado vigente de las herramientas

| Componente | Estado | Evidencia y límite |
|---|---|---|
| Jenkins | Configurado en agente Windows | `Jenkinsfile` ejecuta instalación, lint, pruebas, análisis SonarQube, build Angular, validación Compose y build Docker. Sus rutas Docker son específicas del equipo. El Quality Gate se informa, pero no bloquea la pipeline. |
| SonarQube Community local | Configurado y con análisis visible | `sonar-project.properties` apunta a `http://localhost:9000`. Las capturas muestran Quality Gate Passed, cobertura de 33,6 % y hallazgos abiertos; no demuestran por sí solas que el análisis haya sido ejecutado desde Jenkins. |
| GitHub Actions | Configurado y validado | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta lint, pruebas con cobertura, build de producción, validación Compose, build Docker y smoke test HTTP. Runs exitosos: [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233), [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707) y [47581742602](https://github.com/GustavoF16/Ova-nequi/actions/runs/47581742602). |
| SonarQube Cloud | Viable, pendiente de configurar | Requiere organización/proyecto en SonarQube Cloud, conexión con GitHub y autenticación mediante `SONAR_TOKEN` o análisis sin secretos. No se debe declarar como ejecutado hasta obtener un run exitoso. |
| Docker | Construcción y prueba de contenedor en Actions | El smoke test consulta `/login` en el contenedor. No se publica una imagen a un registry ni se despliega la aplicación. |
| Travis CI | No integrado | Servicio activo. La página oficial publica planes mensuales de USD 15 por uso y USD 78+ ilimitado; los créditos OSS requieren solicitud. La página de facturación indica que el trial gratuito no está disponible. |
| CodeShip | No integrado; fuera de ciclo de vida activo | CloudBees anunció su fin de vida. GitHub Actions cubre la función de CI alojada que se necesitaba. |

## Pipeline actual

El workflow de GitHub Actions se dispara en `push`, `pull_request` y `workflow_dispatch`, usando runners estándar hospedados en Ubuntu. Para un repositorio público, GitHub anuncia uso gratuito de runners estándar sujeto a sus condiciones vigentes.

1. Checkout del repositorio.
2. Node.js 24 y caché npm.
3. `npm ci`.
4. `npm run lint`.
5. Pruebas unitarias con ChromeHeadless y reporte de cobertura.
6. Build Angular de producción.
7. `docker compose config --quiet`.
8. Build de la imagen y smoke test HTTP en `/login`.

El pipeline de Jenkins permanece separado y está orientado al agente Windows del proyecto. Las diferencias de comandos, rutas absolutas Docker y uso de `npm install` deben tratarse como deuda de portabilidad; no son evidencia de que ambos pipelines sean idénticos.

## Coexistencia de SonarQube local y SonarQube Cloud

La convivencia es técnicamente viable porque los dos análisis se ejecutan en servicios y contextos distintos:

- Jenkins continúa usando [ `sonar-project.properties`](../sonar-project.properties), que conserva `sonar.host.url=http://localhost:9000`.
- GitHub Actions no puede alcanzar el `localhost` del equipo. El análisis Cloud debe usar los parámetros de organización/proyecto de SonarQube Cloud y conectarse al servicio Cloud mediante configuración separada o parámetros propios del workflow.
- No sustituir la URL local ni copiar tokens a `sonar-project.properties`, YAML, capturas o commits.
- Para autenticar el workflow se puede guardar `SONAR_TOKEN` como secreto del repositorio, o configurar el método secretless que ofrece SonarQube Cloud para GitHub.
- Ejecutar primero el pipeline de validación actual; añadir el análisis Cloud cuando el proyecto esté creado y las credenciales estén preparadas.

Según la tabla oficial consultada, el plan Free permite análisis ilimitado de proyectos públicos, pero solo análisis de la rama principal y de pull requests cuyo destino sea esa rama; la organización Free permite hasta cinco miembros. El plan OSS ofrece análisis de ramas y PR sin ese límite cuando la organización cumple los criterios de código abierto. Que el repositorio sea público no demuestra por sí solo esa elegibilidad.

La página de precios de Travis CI muestra, además de los importes mensuales, equivalentes anuales de USD 13,75/mes para el plan por uso y USD 72+/mes para el ilimitado. La documentación oficial dice que los trials gratis están actualmente no disponibles y describe opciones de soporte por tickets y soporte premium. Revisar la página de precios antes de contratar, ya que las tarifas y condiciones pueden cambiar.

### Requisitos para habilitar Cloud

1. Crear o seleccionar una organización en SonarQube Cloud e importar `GustavoF16/Ova-nequi` desde GitHub.
2. Confirmar el plan que se aplicará y los criterios de proyecto público/OSS; el nombre del plan y la elegibilidad deben quedar visibles en la cuenta.
3. Obtener los valores de organización y project key desde el asistente de SonarQube Cloud.
4. Configurar `SONAR_TOKEN` como GitHub Actions secret o completar el flujo secretless; nunca mostrar el valor del token.
5. Usar historial Git completo para análisis de ramas/PR y generar `coverage/app/lcov.info` antes del scanner.
6. Ejecutar contra `main` o un PR dirigido a `main`, abrir el resultado en SonarQube Cloud y guardar el run y el Quality Gate.
7. Mantener el análisis local en Jenkins y validar de forma independiente que continúa usando `http://localhost:9000`.

## Promoción de la rama de entrega a `main`

La rama `entrega-integracion-continua` está 62 commits por delante y 0 por detrás de `origin/main`; el diff local reporta 173 archivos con 36.616 inserciones y 512 eliminaciones. Es una promoción amplia del proyecto, no solo del workflow CI. Se recomienda abrir un pull request, revisar el diff completo y esperar los checks antes de fusionar. Esta estrategia no realiza ni autoriza automáticamente el merge.

## Roadmap de CI/CD

| Prioridad | Acción | Criterio de aceptación |
|---|---|---|
| P0 | Revisar en un PR la diferencia entre `entrega-integracion-continua` y `main` | Diff entendido y CI aprobada antes del merge |
| P0 | Conservar el workflow de Actions actual | Runs de lint, tests, build, Compose y Docker en verde |
| P1 | Crear proyecto SonarQube Cloud y seleccionar Free u OSS elegible | Proyecto enlazado a GitHub y límites del plan comprobados |
| P1 | Añadir análisis Cloud independiente del Sonar local | Run exitoso en `main` y Quality Gate visible en Cloud |
| P1 | Confirmar desde Jenkins la ejecución del scanner local | Log de scanner y análisis correspondiente visibles en `localhost:9000` |
| P2 | Hacer portables Jenkins y su construcción Docker | Agente limpio sin rutas absolutas de una cuenta local |
| P2 | Revisar el Quality Gate informativo | Decidir bloqueo solo después de acordar una línea base alcanzable |
| P3 | Evaluar publicación a registry y despliegue | Destino, credenciales protegidas y aprobación de alcance documentados |

## Referencias oficiales

- [Planes de suscripción de SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
- [Análisis de SonarQube Cloud con GitHub Actions](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/ci-based-analysis/github-actions-for-sonarcloud)
- [Parámetros de conexión y autenticación de SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/analysis-parameters/parameters-not-settable-in-ui)
- [Facturación y uso de GitHub Actions](https://docs.github.com/actions/concepts/billing-and-usage)
- [Fin de vida de CloudBees CodeShip](https://docs.cloudbees.com/docs/cloudbees-common/latest/cloudbees-codeship-eol)
- [Precios de Travis CI](https://www.travis-ci.com/pricing/)
- [Facturación de Travis CI](https://docs.travis-ci.com/user/billing-overview/)
