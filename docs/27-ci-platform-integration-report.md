# 27 - Entrega final: Integración continua y calidad de software

**Proyecto:** OVA Nequi

**Modalidad:** Individual

**Rama de entrega:** `entrega-integracion-continua`
**Estado documental:** revisión del 5 de diciembre de 2026

> Este informe distingue resultados ejecutados de configuraciones y trabajo pendiente. El paso de SonarQube Cloud ya está configurado en el workflow, pero su activación requiere completar los secretos/variables de GitHub y obtener un primer run exitoso.

## Resumen ejecutivo

OVA Nequi cuenta con un flujo de integración continua ejecutado en GitHub Actions que valida lint, pruebas unitarias, compilación Angular, configuración Docker Compose y un smoke test del contenedor. Los runs [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233), [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707) y [47581742602](https://github.com/GustavoF16/Ova-nequi/actions/runs/47581742602) terminaron exitosamente.

Jenkins se conserva como pipeline local de Windows, con análisis SonarQube Community en `http://localhost:9000`. Las capturas compartidas muestran un análisis local cuyo Quality Gate aparece como **Passed**; también muestran deuda técnica que debe priorizarse. El estado Passed indica que se cumplieron las condiciones configuradas para ese análisis, no que el código esté libre de hallazgos.

SonarQube Cloud Free puede convivir con la instancia local. El workflow ya incluye análisis para pushes a `main`, después de generar cobertura; todavía faltan importar el proyecto, agregar `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`, y obtener un run exitoso. El plan Free no publica un Quality Gate de Sonar antes de fusionar un PR: los PR mantienen las verificaciones existentes de GitHub Actions y Sonar analiza `main` después del merge.

## 1. Objetivo y alcance

Consolidar la arquitectura de CI, los resultados demostrables, las decisiones sobre Jenkins, GitHub Actions, SonarQube local/Cloud, Travis CI y CodeShip, así como la guía para obtener capturas y completar la entrega académica.

Incluye:

- Jenkins y Docker existentes como antecedentes y herramientas locales.
- GitHub Actions como CI alojada y alternativa funcional a CodeShip.
- Evidencia local de SonarQube Community y plan para coexistir con SonarQube Cloud.
- Registro de cambios, solución de problemas, responsabilidad individual, reflexión y guion de sustentación.

No incluye una ejecución real de Travis CI, una ejecución Cloud, el merge a `main`, la publicación de imágenes ni un despliegue a producción.

## 2. Estado verificado de la entrega

| Requisito | Estado | Evidencia o brecha |
|---|---|---|
| Aplicación contenedorizada | Validado en CI | GitHub Actions valida Compose, construye la imagen y consulta `/login` en el contenedor |
| Jenkins | Configurado; ejecución reciente por confirmar | `Jenkinsfile` contiene lint, pruebas, análisis SonarQube, build Angular, Compose y Docker; Docker usa rutas absolutas locales |
| GitHub Actions | Validado | Workflow CI y runs alojados exitosos 47579271233, 47580627707 y 47581742602 |
| SonarQube Community local | Análisis visible y Quality Gate Passed en capturas | Resumen local muestra cobertura 33,6 %, duplicación 0,5 % y hallazgos; las capturas no identifican por sí solas Jenkins como origen del análisis |
| SonarQube Cloud Free | Workflow configurado; ejecución pendiente | `.github/workflows/ci.yml` analiza solo pushes a `main`. Faltan importar el proyecto y agregar `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`; Free no ofrece Quality Gate Sonar antes del merge del PR |
| CodeShip | No integrado; fin de vida anunciado | CloudBees anunció su EOL desde enero de 2026 |
| Travis CI | No integrado | Servicio activo; precios públicos desde USD 15/mes por uso y USD 78+/mes ilimitado. Créditos OSS sujetos a solicitud; el trial gratuito aparece como no disponible |
| Promoción a `main` | Pendiente de PR y revisión | La rama de entrega está 62 commits adelante y 0 atrás; 173 archivos, +36.616/-512 líneas |
| Historial, diagnóstico y responsabilidades | Consolidado en este informe | Los cambios del usuario son individuales; no se atribuyen tareas a un grupo inexistente |
| Video de sustentación | Pendiente | Grabar, verificar duración y probar el acceso del evaluador |

### Resultados de GitHub Actions

El workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ejecuta:

1. `npm ci` con Node.js 24.
2. `npm run lint`.
3. Pruebas con ChromeHeadless y cobertura.
4. Build Angular de producción.
5. `docker compose config --quiet`.
6. Build de Docker y smoke test HTTP contra `/login`.

Los runs señalados están registrados como exitosos. La ejecución demuestra el pipeline configurado y la disponibilidad del contenedor en el runner; no demuestra publicación en registry, despliegue productivo, análisis de SonarCloud ni calidad libre de deuda.

### Evidencia entregada de SonarQube local

Las imágenes originales compartidas se conservan en [`docs/evidencias/sonarqube/`](./evidencias/sonarqube/):

| Captura | Evidencia visible | Interpretación |
|---|---|---|
| [01 - Overview](./evidencias/sonarqube/01-project-overview.png) | Quality Gate Passed, 27 issues, 0,5 % duplicación y 33,6 % cobertura | Resultado global del análisis local |
| [02 - Security](./evidencias/sonarqube/02-security-snapshot.png) | 1 security issue, severidad Media | Hay un hallazgo abierto que requiere evaluación |
| [03 - Reliability](./evidencias/sonarqube/03-reliability-snapshot.png) | 26 reliability issues; se muestran niveles High y Medium | Priorizar los hallazgos de mayor severidad |
| [04 - Maintainability](./evidencias/sonarqube/04-maintainability-snapshot.png) | 10 maintainability issues | El grado A del resumen no elimina los issues abiertos |
| [05 - Quality Gate](./evidencias/sonarqube/05-quality-gate-summary.png) | Passed; Security C, Reliability D, Maintainability A, Coverage 33,6 % | El gate pasa según su configuración actual; cobertura y confiabilidad siguen siendo áreas de mejora |
| [06 - Issues](./evidencias/sonarqube/06-open-issues.png) | Lista de issues priorizada y rutas del código | Permite seleccionar trabajo técnico concreto |

### Capturas entregadas

![SonarQube local - Overview del proyecto](./evidencias/sonarqube/01-project-overview.png)

![SonarQube local - resumen de seguridad](./evidencias/sonarqube/02-security-snapshot.png)

![SonarQube local - resumen de confiabilidad](./evidencias/sonarqube/03-reliability-snapshot.png)

![SonarQube local - resumen de mantenibilidad](./evidencias/sonarqube/04-maintainability-snapshot.png)

![SonarQube local - Quality Gate y métricas globales](./evidencias/sonarqube/05-quality-gate-summary.png)

![SonarQube local - listado de issues abiertos](./evidencias/sonarqube/06-open-issues.png)

Los conteos por categoría pueden solaparse y no deben sumarse como si fueran grupos excluyentes. No se cambia la aplicación solo para fabricar un resultado verde: el CI ya pasa y SonarQube local reporta un gate aprobado. La mejora recomendada es elevar la cobertura y atender primero los hallazgos High y el issue de seguridad, registrando cada cambio con sus pruebas.

## 3. Arquitectura de integración continua

![Arquitectura de CI/CD con estados validado y pendiente](./evidencias/ci-cd-architecture.png)

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph Source["Repositorio y ramas"]
        Branch["entrega-integracion-continua"]
        Main["main"]
    end
    subgraph Hosted["CI alojada"]
        Actions["GitHub Actions validado"]
        Cloud["SonarQube Cloud en main"]
    end
    subgraph Local["CI local"]
        Jenkins["Jenkins Windows"]
        SonarLocal["SonarQube Community local"]
        Gate["Quality Gate informativo"]
    end

    Branch -->|"push o pull request"| Actions
    Main -->|"validacion posterior al merge"| Actions
    Actions -->|"push a main y token configurado"| Cloud
    Branch -->|"checkout en agente"| Jenkins
    Jenkins -->|"analisis local"| SonarLocal
    Jenkins -->|"no bloquea el build"| Gate
    Actions -.->|"pendiente de cuenta y secreto"| Cloud
```

La arquitectura funcional de la aplicación se documenta con dos diagramas en [`architecture-diagram.md`](../.github/modernize/assessment/engines/facts/architecture-diagram.md). La arquitectura detallada del pipeline y el estado de cada plataforma se describen en la [estrategia CI/CD](./24-ci-cd-strategy.md).

![Arquitectura de la aplicación OVA Nequi](./evidencias/application-architecture.png)

## 4. Decisión sobre herramientas y costo

| Herramienta | Hecho verificado | Decisión |
|---|---|---|
| GitHub Actions | Runner estándar hospedado gratuito para repositorios públicos bajo las condiciones de GitHub | Mantenerlo como CI alojada y sustituto funcional de CodeShip |
| Jenkins | Ya está configurado en Windows y contiene stages para pruebas, SonarQube y Docker | Conservarlo; hacer sus rutas portables y confirmar una ejecución completa |
| SonarQube Community local | Está configurado en `localhost:9000`; se compartieron capturas con Quality Gate Passed | Mantenerlo; no cambiar `sonar.host.url` local |
| SonarQube Cloud Free | Análisis ilimitado de proyectos públicos; análisis de PR solo después de fusionar a `main` | Workflow añadido para `main`; el CI actual valida PR antes del merge, sin Quality Gate Sonar pre-merge |
| SonarQube Cloud OSS | Plan gratuito con análisis de ramas/PR ilimitado para organizaciones de código abierto elegibles | Considerarlo solo tras confirmar elegibilidad; la visibilidad pública no basta por sí sola |
| Travis CI | Sigue activo y ofrece soporte. Las tarifas publicadas incluyen planes pagos; créditos OSS requieren solicitud/confirmación | No integrar mientras no se confirme un costo cero |
| CodeShip | CloudBees anunció fin de vida en enero de 2026 | No iniciar integración nueva; explicar reemplazo por GitHub Actions |

Al consultar las páginas oficiales el 5 de diciembre de 2026, Travis CI también mostraba equivalentes anuales de USD 13,75/mes por uso y USD 72+/mes ilimitado. Su página de precios contempla soporte por tickets y soporte premium; esto no equivale a afirmar soporte gratuito ilimitado. GitHub Actions sustituye la función de CI alojada con runner estándar gratuito para este repositorio público, sujeto a las condiciones de GitHub.

**Recomendación:** conservar GitHub Actions + Jenkins/SonarQube Community local y completar la habilitación del paso SonarQube Cloud Free ya añadido al workflow. No migrar ni reemplazar el análisis local. No afirmar que Cloud está activo hasta que se vea el primer run exitoso.

### Habilitación de SonarQube Cloud

1. Entrar a SonarQube Cloud con GitHub y vincular la organización/repo `GustavoF16/Ova-nequi`.
2. Crear o importar el proyecto, seleccionar el plan Free y elegir **With GitHub Actions** como método de análisis.
3. Guardar los valores de organización y project key indicados por el asistente.
4. En **Settings → Secrets and variables → Actions**, crear el secreto `SONAR_TOKEN` y las variables `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`. El workflow falla con un mensaje explícito si falta alguno al analizar `main`.
5. Fusionar el cambio del workflow a `main` y ejecutar CI. El scanner usa `coverage/app/lcov.info` y los argumentos del workflow, sin modificar [`sonar-project.properties`](../sonar-project.properties).
6. Verificar el análisis de `main` y el Quality Gate en SonarQube Cloud. El workflow no analiza eventos de PR; el CI existente valida los PR antes del merge.
7. Ejecutar Jenkins por separado y comprobar que sigue enviando su análisis a `http://localhost:9000`.

**No se ha añadido una credencial ni se ha declarado un run Cloud ficticio.** Hasta completar la configuración en GitHub y registrar un run exitoso, la integración está configurada en código, pero su ejecución sigue pendiente.

## 5. Promoción controlada a `main`

La comparación local actual indica:

- Base: `origin/main`.
- Rama de entrega: `entrega-integracion-continua` en `0a9a813`.
- Diferencia: 62 commits adelante, 0 atrás.
- Alcance: 173 archivos, 36.616 inserciones y 512 eliminaciones.

Se recomienda abrir un pull request y revisar el diff completo, porque incluye el estado amplio del proyecto y no exclusivamente cambios de CI. Confirmar que los checks están verdes y que los cambios son esperados antes de fusionar. **No se ha movido ni fusionado la rama a `main` en esta revisión.**

## 6. Registro de cambios y resolución de problemas

| Registro | Cambio o incidencia | Acción / evidencia | Responsable |
|---|---|---|---|
| Histórico Jenkins #8 | Lint, 17/17 pruebas, 44,85 % cobertura, build Angular y Docker según documentación previa | Conservar como antecedente; no presentarlo como ejecución reciente ni como validación del scanner añadido después | Estudiante individual |
| `6da45fa` | Se creó `.github/workflows/ci.yml` y el informe inicial de integración | Ver runs alojados vinculados en este informe | Estudiante individual |
| `0a9a813` | Se registró la validación exitosa de CI en la rama de entrega | Runs 47580627707 y 47581742602; consultar enlaces de Actions | Estudiante individual |
| Capturas Sonar locales | Quality Gate Passed con cobertura de 33,6 % y hallazgos abiertos | Revisar seguridad, confiabilidad y mantenibilidad; las capturas no prueban el origen Jenkins | Estudiante individual |
| Cloud sin run verificado | Workflow configurado, pero faltan proyecto, credenciales y primera ejecución | Importar proyecto Free, completar secreto/variables, ejecutar y guardar enlace; no modificar la URL local | Estudiante individual |
| Documentación de entrega | Se actualizaron estrategia, arquitectura, informe y checklist en esta revisión | Registrar el commit cuando el estudiante decida publicarlos | Estudiante individual |

### Guía de diagnóstico rápido

| Síntoma | Revisar | Solución y evidencia |
|---|---|---|
| GitHub Actions falla en `npm ci` | `package-lock.json`, versión Node/npm y logs | Ejecutar con lockfile sincronizado; adjuntar versión y log del siguiente run |
| ChromeHeadless no inicia | Instalación/configuración del browser del runner | Confirmar el browser en el runner; no reportar tests como aprobados si el proceso no arrancó |
| `docker compose config` falla | Sintaxis YAML, variables y versión de Compose | Corregir configuración y guardar salida del nuevo check |
| Smoke test no llega a `/login` | Logs del contenedor, puerto 8080→80 y health readiness | Revisar el log del contenedor y repetir el run; guardar la respuesta 2xx |
| Jenkins no encuentra Docker | `PATH`, daemon, permisos y rutas absolutas del Jenkinsfile | Configurar Docker de forma portable para el agente Windows y mostrar `docker version` |
| Jenkins no encuentra SonarScanner | Nombre **Name** de la herramienta y configuración del servidor `SonarQube` | Hacer un build y verificar que el log inicia scanner y que aparece el análisis en el Sonar local |
| Quality Gate Jenkins no bloquea | El stage actual lo declara informativo y no espera webhook | No presentarlo como bloqueo; configurar webhook y espera solo tras decisión explícita |
| SonarCloud apunta a `localhost` | `sonar-project.properties` local u overrides de scanner | Dar valores Cloud en configuración separada; no cambiar el archivo que usa Jenkins |
| Cloud devuelve error de autorización | Secreto o método secretless, permisos y nombre del proyecto | Revisar el estado del secreto sin mostrar su contenido; rotarlo si se expuso |
| No aparece Quality Gate Sonar antes del merge | Limitación del plan Free | Sonar Free no publica un Quality Gate previo al merge; el CI existente valida los PR y Cloud analiza `main` en su push |
| Evaluador no puede abrir evidencias | Acceso al repo, enlaces de Actions, Sonar y video | Probar cada enlace en ventana sin sesión administrativa y ajustar permisos |

## 7. Guía detallada para capturar evidencias

### A. Caso exitoso de GitHub Actions

1. Abrir la pestaña **Actions** del repositorio y seleccionar el workflow **CI**.
2. Abrir el run exitoso [47581742602](https://github.com/GustavoF16/Ova-nequi/actions/runs/47581742602) (o el run más reciente que se encuentre en verde).
3. Capturar una imagen donde se vean el nombre del workflow, estado verde, rama y commit.
4. Abrir el job `Lint, test, build, and Docker smoke test`; capturar la lista de pasos en verde.
5. Capturar el log de pruebas/cobertura y el mensaje de smoke test exitoso para `/login`.
6. No mostrar tokens, valores de secretos ni datos reales de usuarios.

### B. SonarQube Community local

1. Iniciar la instancia local y abrir `http://localhost:9000`.
2. Seleccionar el proyecto `OVA-Nequi` y abrir **Overview**.
3. Capturar el Quality Gate y los indicadores de cobertura/duplicación visibles.
4. Abrir **Analysis → Summary** y capturar la fecha/hora del análisis y la pestaña **Overall Code**.
5. Abrir **Issues** y capturar el conteo y filtros de severidad. No marcar hallazgos como corregidos sin un cambio y una nueva ejecución.
6. En la sustentación, aclarar que esta es la instancia local y que la captura no prueba por sí sola que el análisis haya sido disparado por Jenkins.

### C. Confirmación del análisis por Jenkins

1. Abrir el job Jenkins que ejecuta este `Jenkinsfile` y seleccionar **Build Now** si se requiere una ejecución nueva.
2. Confirmar sucesivamente `Install`, `Lint`, `Test`, `SonarQube Analysis`, `Build` y etapas Docker.
3. En **Console Output**, capturar el inicio y resultado del scanner, el commit y el resultado del build.
4. En SonarQube local, abrir el análisis correspondiente y confirmar que su hora coincide.
5. Si el scanner falla, conservar la evidencia del fallo y corregirlo; no sustituirla por la captura de otro análisis.

### D. SonarQube Cloud (tras completar la configuración)

1. Capturar que la organización y el proyecto Cloud están creados y enlazados con GitHub.
2. Mostrar el nombre del plan y el proyecto público; no capturar el secreto/token.
3. Configurar el secreto y variables descritos en la sección de habilitación, y llevar el workflow a `main`.
4. Capturar el run de `main`, el resultado del análisis en Cloud y el Quality Gate. El plan Free no ofrece resultado Sonar antes de fusionar el PR.
5. Verificar por separado que Jenkins continúa mostrando la instancia local `localhost:9000`.

### E. Pull request de promoción

1. Comparar `entrega-integracion-continua` con `main` en GitHub.
2. Revisar la lista completa de commits y el diff de 173 archivos.
3. Abrir un PR descriptivo hacia `main`; esperar los checks antes de fusionar.
4. Capturar el resumen del PR, los checks y cualquier decisión de revisión.
5. No fusionar hasta confirmar el alcance. Una vez fusionado, capturar el commit de merge y el run en `main`.

### F. Video de sustentación

Grabar aproximadamente 5–10 minutos, como orientación recogida en la transcripción académica. Mostrar repositorio, workflow CI, Jenkins/Sonar local, arquitectura, decisión de CodeShip/Travis y plan Cloud, responsabilidad individual y conclusión. Probar el enlace con una sesión sin permisos administrativos; no mostrar credenciales, correos personales de prueba ni tokens.

## 8. Responsabilidad individual y reflexión

### Responsabilidad

La entrega es individual. El estudiante responsable consolida el código y la documentación, configura y verifica los pipelines, conserva evidencias, revisa los hallazgos de calidad y realiza la sustentación. No se asignan tareas a integrantes inexistentes.

### Reflexión personal - borrador para revisar

> Como estudiante que desarrolla este proyecto de manera individual, comprobé que la integración continua ayuda a detectar fallos antes de compartir cambios y deja evidencia reproducible. GitHub Actions resulta conveniente para este repositorio público porque ya está integrado con GitHub y su flujo ejecuta pruebas, compilación y validación del contenedor. Jenkins sigue siendo útil para demostrar una pipeline local y conservar SonarQube Community. El análisis aprobado no significa que el proyecto esté libre de deuda: la cobertura de 33,6 % y los hallazgos abiertos muestran trabajo pendiente. Configuré el workflow para añadir SonarQube Cloud Free en `main`; la cuenta y sus variables aún deben habilitarse, y el plan no ofrece Quality Gate Sonar antes del merge. Mantengo el análisis local y priorizaré mejorar la cobertura y atender los issues existentes.

El estudiante debe leer y ajustar este texto a su experiencia antes de entregarlo, especialmente si cambian los resultados o si la cuenta Cloud aún no está configurada.

## 9. Checklist de aceptación

El workbook [28 - Checklist de entrega](./28-entrega-checklist.xlsx) contiene el estado, prioridad, acción y evidencia para cada requisito. Antes de entregar:

- [ ] Revisar el diff amplio en un PR; no asumir que el merge a `main` ya ocurrió.
- [x] Mostrar una ejecución exitosa de GitHub Actions y smoke test Docker.
- [x] Incorporar capturas del análisis SonarQube local y explicar sus métricas.
- [ ] Ejecutar SonarQube Cloud y adjuntar run/Quality Gate antes de afirmar que está integrado.
- [ ] Confirmar por un build que Jenkins dispara el scanner local.
- [ ] Completar el video individual y comprobar su acceso.
- [ ] No publicar tokens, secretos ni credenciales.
- [ ] Registrar el enlace final al PR, run Cloud y video cuando existan.

## 10. Conclusión

La idea de mantener Jenkins/SonarQube local y añadir SonarQube Cloud Free es viable sin reemplazar el análisis existente. El workflow queda configurado para analizar `main` después de que GitHub Actions genere cobertura; todavía requiere importar el proyecto y agregar el secreto/variables en GitHub antes de poder verificar un run. El CI actual valida los PR antes del merge, pero el plan Free no entrega un Quality Gate Sonar en esa etapa. La evidencia local muestra Quality Gate Passed, aunque los hallazgos y la cobertura requieren seguimiento. Un plan OSS con análisis previo y continuo de ramas/PR requiere elegibilidad independiente.

## Referencias del proyecto y fuentes oficiales

- [Estrategia CI/CD](./24-ci-cd-strategy.md)
- [Arquitectura de la aplicación y componentes](../.github/modernize/assessment/engines/facts/architecture-diagram.md)
- [Arquitectura del sistema](./04-system-architecture.md)
- [Historial de cambios](./19-change-history.md)
- [Línea base técnica](./26-current-state-baseline.md)
- [Planes de suscripción de SonarQube Cloud](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
- [SonarQube Cloud con GitHub Actions](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/ci-based-analysis/github-actions-for-sonarcloud)
- [Autenticación y parámetros de análisis Cloud](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/analysis-parameters/parameters-not-settable-in-ui)
- [Facturación de GitHub Actions](https://docs.github.com/actions/concepts/billing-and-usage)
- [CodeShip end-of-life](https://docs.cloudbees.com/docs/cloudbees-common/latest/cloudbees-codeship-eol)
- [Travis CI Pricing](https://www.travis-ci.com/pricing/)
- [Travis CI Billing](https://docs.travis-ci.com/user/billing-overview/)
