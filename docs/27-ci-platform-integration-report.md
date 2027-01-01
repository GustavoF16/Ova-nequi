# 27 - Entrega final: Integración continua y calidad de software

**Proyecto:** OVA Nequi

**Modalidad:** Individual

**Rama de entrega documentada originalmente:** `entrega-integracion-continua` (snapshot del 5 de diciembre de 2026)
**Rama correctiva revisada:** `fix/jenkins-sonar-success-deploy` (`83692c7`)
**Estado documental:** revisión del 7 de diciembre de 2026; actualización
del 19 de diciembre de 2026 (ciclo Capacitor 9 / Ionic 9)

> **Actualización 31 de diciembre de 2026:** este informe documenta la etapa
> en la que Jenkins convivía con GitHub Actions. **Jenkins fue retirado** ese
> día (`Jenkinsfile` en `legacy/`, 113 builds en `~/Documents/Jenkins`) y el
> pipeline vigente es solo GitHub Actions (`ci.yml`, `android-apk.yml`,
> `deploy.yml` y `sonar-local.yml` en el runner `ubuntu-katana`), con
> SonarQube local (3 ramas) y Cloud (`main`). Las secciones sobre Jenkins de
> este informe son registro histórico. La versión `.docx` se actualizará
> aparte.

> **Actualización 19 de diciembre de 2026 — cadena completa desplegada:**
> la corrección `83692c7` descrita en este informe quedó promovida y
> validada en ejecuciones reales. Hoy la pipeline de tres ambientes
> funciona de extremo a extremo: PRs manuales #72–#76 a `Integration`,
> #78 `Integration` → `Laboratory` y #79 `Laboratory` → `main`, con builds
> `OVA-Nequi-Integration` #37, `OVA-Nequi-Laboratory` #5 (`e5d1cbf`) y
> `OVA-Nequi-Pipeline` #26 (`43c18b7`) en **SUCCESS**. En cada build: 188
> pruebas, cobertura de líneas **90.93 %**, lint limpio, 74/74 pruebas
> Pester, análisis SonarQube completado y exportado, SonarQube apagado al
> final, build Docker, espera de GitHub Actions (CI #259 y APK #175 en
> verde) y despliegue con un solo ambiente activo. Producción sirve
> `ova-nequi:main-43c18b7…` en `http://localhost:8080` con HTTP 200.
> Quality Gate informativo con el gate «OVA Nequi - Código completo»
> (cobertura ≥ 80 %, duplicación ≤ 3 %, ratings A/A/A sobre *Overall
> Code*), predeterminado para los tres proyectos, y
> `-Dsonar.projectVersion=%BUILD_NUMBER%` en el `Jenkinsfile`. Este
> párrafo prevalece sobre las tablas históricas de este informe.

> Este informe distingue resultados ejecutados, configuración en código y trabajo pendiente. La rama correctiva tiene un run de GitHub Actions exitoso, pero todavía no hay un pull request ni una ejecución de Jenkins que valide el Deploy con esa corrección. SonarQube Cloud también requiere completar sus secretos/variables y obtener un primer análisis exitoso.

## Resumen ejecutivo

OVA Nequi cuenta con un flujo de integración continua ejecutado en GitHub Actions que valida lint, pruebas unitarias, compilación Angular, configuración Docker Compose y un smoke test del contenedor. Los runs [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233), [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707) y [47581742602](https://github.com/GustavoF16/Ova-nequi/actions/runs/47581742602) terminaron exitosamente.

Jenkins se conserva como pipeline local de Windows, con análisis SonarQube Community en `http://localhost:9000`. Se verificó un despliegue manual del commit `3fb44fa` con respuesta HTTP 200 en `/login`, y un build posterior confirmó que SCM polling detectó cambios automáticamente. En ese build, el scanner informó `ANALYSIS SUCCESSFUL`, pero la etapa Deploy se omitió. La causa fue corregida en el commit `83692c7`, que ahora condiciona Deploy al resultado real del build; aún falta ejecutar Jenkins con esa corrección.

Las capturas compartidas muestran un análisis local cuyo Quality Gate aparece como **Passed**; también muestran deuda técnica que debe priorizarse. El estado Passed indica que se cumplieron las condiciones configuradas para ese análisis, no que el código esté libre de hallazgos. La cobertura de 46,64 % del build Jenkins y la cobertura de 33,6 % de las capturas Sonar corresponden a ejecuciones distintas y no deben mezclarse.

SonarQube Cloud Free puede convivir con la instancia local. El workflow ya incluye análisis para pushes a `main`, después de generar cobertura; todavía faltan importar el proyecto, agregar `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`, y obtener un run exitoso. El plan Free no publica un Quality Gate de Sonar antes de fusionar un PR: los PR mantienen las verificaciones existentes de GitHub Actions y Sonar analiza `main` después del merge.

## 1. Objetivo y alcance

Consolidar la arquitectura de CI, los resultados demostrables, las decisiones sobre Jenkins, GitHub Actions, SonarQube local/Cloud, Travis CI y CodeShip, así como el inventario de evidencias disponibles y pendientes.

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
| Jenkins | Validación manual y disparo automático observados; Deploy automático corregido en código, pendiente de revalidación | Build `3fb44fa` terminó `SUCCESS` y `/login` respondió HTTP 200. El build automático de `ff65262` detectó SCM polling y ejecutó Sonar, pero omitió Deploy. La corrección `83692c7` está en una rama sin PR y aún no tiene ejecución Jenkins confirmatoria |
| GitHub Actions | Validado | Runs alojados exitosos, incluidos [#45 para `ff65262`](https://github.com/GustavoF16/Ova-nequi/actions/runs/47817450453) y [#46 para `83692c7`](https://github.com/GustavoF16/Ova-nequi/actions/runs/47823715247); el run #46 valida GitHub Actions, no el despliegue local de Jenkins |
| SonarQube Community local | Análisis visible y Quality Gate Passed en capturas; scanner exitoso en el log Jenkins compartido | Capturas: cobertura 33,6 %, duplicación 0,5 % y hallazgos. El build Jenkins más reciente reportó `ANALYSIS SUCCESSFUL`; falta correlacionar el análisis con el dashboard local |
| SonarQube Cloud Free | Workflow configurado; ejecución pendiente | `.github/workflows/ci.yml` analiza solo pushes a `main`. Faltan importar el proyecto y agregar `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`; Free no ofrece Quality Gate Sonar antes del merge del PR |
| CodeShip | No integrado; fin de vida anunciado | CloudBees anunció su EOL desde enero de 2026 |
| Travis CI | No integrado | Servicio activo; precios públicos desde USD 15/mes por uso y USD 78+/mes ilimitado. Créditos OSS sujetos a solicitud; el trial gratuito aparece como no disponible |
| Promoción de la corrección | Pendiente | No se encontró PR para `fix/jenkins-sonar-success-deploy`; el código no está promovido a `main` ni validado en Jenkins |
| Historial, diagnóstico y responsabilidades | Consolidado en este informe | Los cambios del usuario son individuales; no se atribuyen tareas a un grupo inexistente |
| Video de sustentación | Sin evidencia disponible | No se encontró un archivo de video en el repositorio |

### Evidencia reciente de Jenkins y estado del gate Deploy

| Ejecución o cambio | Evidencia registrada | Qué demuestra | Qué no demuestra |
|---|---|---|---|
| Despliegue manual, `3fb44fa` | Jenkins terminó `SUCCESS`; Compose recreó el contenedor y `/login` devolvió HTTP 200. El run de Actions [#30](https://github.com/GustavoF16/Ova-nequi/actions/runs/47734786630) también fue exitoso para ese SHA | El contenedor local pudo recrearse y responder; existe evidencia de una ejecución manual funcional | No prueba el disparo automático ni la etapa Deploy del commit posterior |
| Disparo automático, `ff65262` | Jenkins informó que ejecutó por cambios detectados; 19/19 pruebas, cobertura de statements 46,64 %, `ANALYSIS SUCCESSFUL`, build Angular/Docker y Actions [#45](https://github.com/GustavoF16/Ova-nequi/actions/runs/47817450453) exitoso para el mismo SHA | SCM polling detectó el cambio; las validaciones registradas finalizaron correctamente | **No prueba un despliegue automático:** Deploy fue omitido en esa ejecución |
| Corrección, `83692c7` | El `Jenkinsfile` ya usa `currentBuild.currentResult == 'SUCCESS'` como guard de Deploy. El push de la rama pasó GitHub Actions [#46](https://github.com/GustavoF16/Ova-nequi/actions/runs/47823715247) | La corrección está en el código y el CI alojado del commit pasó | No prueba que Jenkins haya ejecutado el `Jenkinsfile` corregido ni que Docker haya recreado el servicio desde él |

La causa identificada fue depender de `SONAR_ANALYSIS_SUCCESS` entre etapas de Jenkins, aunque ese valor no persistía de forma fiable. El [`Jenkinsfile`](../legacy/Jenkinsfile) del cambio `83692c7` (hoy archivado en `legacy/`; el pipeline se migró a GitHub Actions) toma la decisión desde el resultado actual del build: si Sonar falla tras los reintentos, `catchError` deja la ejecución `UNSTABLE` y Deploy se omite; si falla la espera de Actions o una validación, el build no queda `SUCCESS` y Deploy tampoco se ejecuta. La condición sigue exigiendo la rama `main`.

El control de extremo a extremo requiere, en una nueva ejecución de Jenkins con el commit corregido promovido: confirmar el scanner, el run de Actions `push` para el mismo SHA, la ejecución de `docker-compose up -d --no-build --force-recreate` y la respuesta HTTP 2xx del script [`verify-local-deployment.ps1`](../scripts/verify-local-deployment.ps1). El script [`wait-for-github-actions.ps1`](../scripts/wait-for-github-actions.ps1) consulta el workflow `ci.yml` para el SHA exacto y bloquea el despliegue si Actions falla o vence el timeout. Hasta completar esa evidencia, el estado debe presentarse como **corrección implementada; Deploy automático pendiente de revalidación**.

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
        Branch["Ramas de cambio"]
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

La arquitectura funcional de la aplicación se documenta con diagramas de contexto y componentes en [`architecture-diagram.md`](../.github/modernize/assessment/engines/facts/architecture-diagram.md). Las Figuras 9 y 10 amplían, respectivamente, los componentes de la aplicación y las etapas reales de CI/CD descritas en la [estrategia CI/CD](./24-ci-cd-strategy.md).

![Arquitectura de la aplicación OVA Nequi](./evidencias/application-architecture.png)

La Figura 9 detalla los canales web y Android, las capas de presentación y servicios, la persistencia por plataforma, la cola offline y la integración con Supabase. Las flechas muestran los principales flujos entre componentes; el diagrama representa la arquitectura documentada, no una prueba de ejecución en producción (Forero, 2026).

**Figura 9**

*Arquitectura detallada de componentes de OVA Nequi*

![Arquitectura detallada de componentes de OVA Nequi](./evidencias/application-components-detailed.png)

La Figura 10 separa el CI alojado de GitHub Actions y la automatización local de Jenkins. El vínculo entre ambos representa la consulta de Jenkins por el resultado de Actions para el mismo SHA; el despliegue local sigue pendiente de revalidación en Jenkins (Forero, 2026).

**Figura 10**

*Flujo detallado de integración continua y despliegue local*

![Flujo detallado de CI/CD de OVA Nequi](./evidencias/ci-cd-pipeline-detailed.png)

## 4. Decisión sobre herramientas y costo

| Herramienta | Hecho verificado | Decisión |
|---|---|---|
| GitHub Actions | Runner estándar hospedado gratuito para repositorios públicos bajo las condiciones de GitHub | Mantenerlo como CI alojada y sustituto funcional de CodeShip |
| Jenkins | Ya está configurado en Windows; hay evidencia de un despliegue manual y de SCM polling, pero no de Deploy automático con la corrección actual | Conservarlo; hacer sus rutas portables y validar en Jenkins el commit `83692c7` |
| SonarQube Community local | Está configurado en `localhost:9000`; se compartieron capturas con Quality Gate Passed | Mantenerlo; no cambiar `sonar.host.url` local |
| SonarQube Cloud Free | Análisis ilimitado de proyectos públicos; análisis de PR solo después de fusionar a `main` | Workflow añadido para `main`; el CI actual valida PR antes del merge, sin Quality Gate Sonar pre-merge |
| SonarQube Cloud OSS | Plan gratuito con análisis de ramas/PR ilimitado para organizaciones de código abierto elegibles | Considerarlo solo tras confirmar elegibilidad; la visibilidad pública no basta por sí sola |
| Travis CI | Sigue activo y ofrece soporte. Las tarifas publicadas incluyen planes pagos; créditos OSS requieren solicitud/confirmación | No integrar mientras no se confirme un costo cero |
| CodeShip | CloudBees anunció fin de vida en enero de 2026 | No iniciar integración nueva; explicar reemplazo por GitHub Actions |

Al consultar las páginas oficiales el 7 de diciembre de 2026, Travis CI también mostraba equivalentes anuales de USD 13,75/mes por uso y USD 72+/mes ilimitado. Su página de precios contempla soporte por tickets y soporte premium; esto no equivale a afirmar soporte gratuito ilimitado. GitHub Actions sustituye la función de CI alojada con runner estándar gratuito para este repositorio público, sujeto a las condiciones de GitHub.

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

## 5. Promoción controlada de la corrección

Las cifras de 62 commits, 173 archivos y +36.616/-512 líneas corresponden al snapshot del 5 de diciembre de 2026 de `entrega-integracion-continua` en `0a9a813`. Son antecedentes de aquella promoción amplia; **no describen la rama correctiva actual**.

Estado comprobado el 7 de diciembre de 2026:

- Rama correctiva: `fix/jenkins-sonar-success-deploy`, commit `83692c7`.
- Comparada con la referencia local `origin/Integration`, está un commit adelante y el diff afecta únicamente `Jenkinsfile` (2 inserciones y 7 eliminaciones).
- GitHub Actions [#46](https://github.com/GustavoF16/Ova-nequi/actions/runs/47823715247) concluyó exitosamente para el SHA `83692c74a942b201a3c9e87e2708ac505a47de18`. Esto valida el workflow alojado, no ejecuta Jenkins.
- La consulta de PRs de esta rama no encontró un pull request. Por tanto, la corrección no está promovida a `main` y aún no se ha validado en Jenkins.

Antes de promover, actualizar las referencias remotas y revisar el diff contra la rama destino real; los conteos de ramas locales pueden quedar obsoletos. Abrir el PR correspondiente, comprobar los checks y, tras la promoción, ejecutar Jenkins con el SHA corregido. El criterio de cierre es que la misma ejecución espere Actions exitoso para ese SHA, ejecute Deploy y termine con `/login` HTTP 2xx. No asumir ni registrar el merge o el despliegue antes de ver esa evidencia.

## 6. Registro de cambios y resolución de problemas

| Registro | Cambio o incidencia | Acción / evidencia | Responsable |
|---|---|---|---|
| Histórico Jenkins #8 | Lint, 17/17 pruebas, 44,85 % cobertura, build Angular y Docker según documentación previa | Conservar como antecedente; no presentarlo como ejecución reciente ni como validación del scanner añadido después | Estudiante individual |
| `6da45fa` | Se creó `.github/workflows/ci.yml` y el informe inicial de integración | Ver runs alojados vinculados en este informe | Estudiante individual |
| `0a9a813` | Se registró la validación exitosa de CI en la rama de entrega | Runs 47580627707 y 47581742602; consultar enlaces de Actions | Estudiante individual |
| `3fb44fa` | Despliegue manual de Jenkins | Run de GitHub Actions [#30](https://github.com/GustavoF16/Ova-nequi/actions/runs/47734786630) exitoso para el mismo SHA; Jenkins terminó `SUCCESS`, Compose recreó el contenedor y `/login` respondió HTTP 200 | Estudiante individual |
| `ff65262` | SCM polling detectó cambios y Jenkins ejecutó validaciones; Deploy se omitió | Log compartido: 19/19 pruebas, 46,64 % cobertura de statements, `ANALYSIS SUCCESSFUL`, build Angular/Docker y Actions [#45](https://github.com/GustavoF16/Ova-nequi/actions/runs/47817450453) exitoso para el mismo SHA. No registrar como despliegue | Estudiante individual |
| `83692c7` | Se corrigió el guard de Deploy para consultar `currentBuild.currentResult` | Actions [#46](https://github.com/GustavoF16/Ova-nequi/actions/runs/47823715247) pasó; la rama no tiene PR y falta una ejecución Jenkins que confirme Deploy | Estudiante individual |
| Capturas Sonar locales | Quality Gate Passed con cobertura de 33,6 % y hallazgos abiertos | Revisar seguridad, confiabilidad y mantenibilidad; las capturas no prueban el origen Jenkins | Estudiante individual |
| Cloud sin run verificado | Workflow configurado, pero faltan proyecto, credenciales y primera ejecución | Importar proyecto Free, completar secreto/variables, ejecutar y guardar enlace; no modificar la URL local | Estudiante individual |
| Documentación de entrega | Se actualizó este informe el 7 de diciembre de 2026 | Registrar el commit cuando el estudiante decida publicarlo | Estudiante individual |

### Guía de diagnóstico rápido

| Síntoma | Revisar | Solución y evidencia |
|---|---|---|
| GitHub Actions falla en `npm ci` | `package-lock.json`, versión Node/npm y logs | Ejecutar con lockfile sincronizado; adjuntar versión y log del siguiente run |
| ChromeHeadless no inicia | Instalación/configuración del browser del runner | Confirmar el browser en el runner; no reportar tests como aprobados si el proceso no arrancó |
| `docker compose config` falla | Sintaxis YAML, variables y versión de Compose | Corregir configuración y guardar salida del nuevo check |
| Smoke test no llega a `/login` | Logs del contenedor, puerto 8080→80 y health readiness | Revisar el log del contenedor y repetir el run; guardar la respuesta 2xx |
| Jenkins no encuentra Docker | `PATH`, daemon, permisos y rutas absolutas del Jenkinsfile | Configurar Docker de forma portable para el agente Windows y mostrar `docker version` |
| Jenkins no encuentra SonarScanner | Nombre **Name** de la herramienta y configuración del servidor `SonarQube` | Hacer un build y verificar que el log inicia scanner y que aparece el análisis en el Sonar local |
| Deploy se omite aunque Sonar y Actions aparezcan exitosos | Resultado final del build, rama y SHA evaluados por `when` | Confirmar que el `Jenkinsfile` ejecutado contiene el guard basado en `currentBuild.currentResult`; validar el mismo SHA en Actions y capturar una ejecución Jenkins posterior. Un run exitoso de Actions por sí solo no confirma Deploy |
| Quality Gate Jenkins no bloquea | El stage actual lo declara informativo y no espera webhook | No presentarlo como bloqueo; configurar webhook y espera solo tras decisión explícita |
| SonarCloud apunta a `localhost` | `sonar-project.properties` local u overrides de scanner | Dar valores Cloud en configuración separada; no cambiar el archivo que usa Jenkins |
| Cloud devuelve error de autorización | Secreto o método secretless, permisos y nombre del proyecto | Revisar el estado del secreto sin mostrar su contenido; rotarlo si se expuso |
| No aparece Quality Gate Sonar antes del merge | Limitación del plan Free | Sonar Free no publica un Quality Gate previo al merge; el CI existente valida los PR y Cloud analiza `main` en su push |
| Evaluador no puede abrir evidencias | Acceso al repo, enlaces de Actions, Sonar y video | Probar cada enlace en ventana sin sesión administrativa y ajustar permisos |

La Tabla 7 resume las responsabilidades y los límites de los componentes principales identificados en el código y la documentación del proyecto.

**Tabla 7**

*Inventario de componentes de la aplicación*

| Componente | Capa | Tipo | Responsabilidad |
|---|---|---|---|
| AppComponent | Presentación | Componente raíz Angular | Inicializa el shell, gestiona conectividad y presenta notificaciones globales. |
| Rutas lazy-loaded y authGuard | Presentación y acceso | Enrutamiento y guard | Carga páginas por demanda y valida la sesión local antes de permitir rutas protegidas. |
| Páginas funcionales Ionic | Presentación | Páginas y componentes | Implementa login, módulos, simulaciones, encuestas, progreso y certificados. |
| StorageService | Servicios | Servicio de persistencia | Centraliza sesión, perfiles y datos funcionales usando el almacenamiento apropiado a la plataforma. |
| LocalStorage y SQLite | Persistencia | Almacenamiento web y base de datos nativa | Conserva los datos funcionales en web y Android, respectivamente. |
| Secure Storage | Persistencia segura | Almacén nativo protegido | Guarda valores sensibles en el dispositivo nativo; no sustituye la persistencia funcional. |
| NetworkService y cola offline | Servicios | Estado de red y cola de operaciones | Detecta conectividad, conserva operaciones pendientes y habilita su reintento al reconectar. |
| ApiService y HttpClient | Integración | Cliente REST | Envía actividad y solicitudes remotas a través de HTTPS. |
| loggingInterceptor y LoggingService | Observabilidad | Interceptor y servicio | Intercepta errores HTTP y registra eventos estructurados. |
| Supabase REST | Servicio externo | API remota | Provee datos remotos para encuestas, simulaciones y certificados. |

La Tabla 8 distingue las etapas automatizadas, sus condiciones de ejecución y el estado de evidencia disponible; una etapa configurada no se presenta como ejecución confirmada.

**Tabla 8**

*Etapas, condiciones y evidencia del flujo CI/CD*

| Plataforma o etapa | Proceso | Condición o control | Estado documentado |
|---|---|---|---|
| GitHub Actions | Checkout con Node.js 24, instalación `npm ci`, lint y pruebas ChromeHeadless con cobertura. | Se ejecuta en `push`, `pull_request` y solicitud manual. | Runs de CI citados en este informe concluyeron exitosamente. |
| GitHub Actions | Build Angular de producción, validación Compose, build Docker y smoke test de `/login`. | El endpoint debe responder HTTP 2xx en el contenedor del runner. | Validado en los runs registrados; no equivale a despliegue productivo. |
| SonarQube Cloud | Análisis de la rama principal después del CI. | Solo `push` a `main`; requiere `SONAR_TOKEN`, `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY`. | Workflow configurado; primera ejecución pendiente. |
| Jenkins local | SCM polling, instalación, lint, pruebas y análisis SonarQube Community. | Poll cada 5 minutos; hasta 3 intentos del scanner. Si falla, la ejecución queda `UNSTABLE`. | La pipeline está configurada; Deploy con la corrección actual aún no se ha revalidado. |
| Jenkins local | Build Angular/Docker y archivo de artefactos. | Continúa después de un análisis Sonar fallido, pero el estado `UNSTABLE` impide Deploy. | Definido en el `Jenkinsfile`; las rutas de Docker siguen ligadas al agente local. |
| Gate de Deploy | Espera el resultado de Actions para el mismo SHA. | Solo `main`; evento `push`, workflow `ci.yml`, resultado `SUCCESS` y espera máxima de 15 minutos. | Corrección en código; confirmación de ejecución Jenkins pendiente. |
| Despliegue local | Recrea el servicio Compose `ova-nequi` y consulta `/login`. | Deploy requiere `currentBuild.currentResult == SUCCESS`; smoke test HTTP 2xx. | No publica en registry; falta evidencia de una ejecución Jenkins con la corrección. |

## 7. Evidencias disponibles y pendientes

Este inventario contiene únicamente archivos y registros incluidos en el repositorio, enlazados en el informe o compartidos por el estudiante. Las Figuras 1–6 reproducen las capturas SonarQube disponibles; las Figuras 11–14 muestran pantallas de la aplicación; y los runs enlazados son registros de GitHub Actions. Las capturas de la aplicación acreditan la interfaz visible, pero no sustituyen pruebas automatizadas ni verifican por sí solas la persistencia o el comportamiento interno.

### Aplicación en funcionamiento

Las siguientes capturas proporcionadas por el estudiante muestran el panel principal, el módulo de recepción de pagos, el reto interactivo y la pantalla de progreso. La Figura 13 muestra el reto disponible, no una interacción completada; la Figura 14 refleja el porcentaje presentado por la interfaz, no una validación independiente de su cálculo.

![Panel principal de OVA Nequi con los módulos disponibles](./evidencias/app-funcionando/01-dashboard.png)

**Figura 11**

*Panel principal de la aplicación OVA Nequi.*

![Módulo interactivo Recibir pagos](./evidencias/app-funcionando/02-recibir-pagos.png)

**Figura 12**

*Módulo «Recibir pagos» con la guía y el historial mostrado por la interfaz.*

![Reto interactivo de arrastrar y soltar](./evidencias/app-funcionando/03-reto-interactivo.png)

**Figura 13**

*Reto de arrastrar y soltar disponible en el módulo «Recibir pagos».*

![Pantalla de progreso académico](./evidencias/app-funcionando/04-progreso.png)

**Figura 14**

*Pantalla de progreso académico con el porcentaje presentado por la aplicación.*

### GitHub Actions

- [Run #45, commit `ff65262`](https://github.com/GustavoF16/Ova-nequi/actions/runs/47817450453): registro del CI alojado correspondiente al cambio detectado por Jenkins. No demuestra Deploy automático desde Jenkins.
- [Run #46, commit `83692c7`](https://github.com/GustavoF16/Ova-nequi/actions/runs/47823715247): valida GitHub Actions para la corrección del `Jenkinsfile`. No demuestra que Jenkins haya ejecutado ese archivo ni recreado el servicio.
- El repositorio no contiene capturas independientes de las pantallas de esos runs; la evidencia disponible es el registro web enlazado.

### SonarQube Community local

Las seis capturas están disponibles en [`docs/evidencias/sonarqube/`](./evidencias/sonarqube/) y también se incluyen como Figuras 1–6 del informe:

- [01 - Overview](./evidencias/sonarqube/01-project-overview.png)
- [02 - Security](./evidencias/sonarqube/02-security-snapshot.png)
- [03 - Reliability](./evidencias/sonarqube/03-reliability-snapshot.png)
- [04 - Maintainability](./evidencias/sonarqube/04-maintainability-snapshot.png)
- [05 - Quality Gate](./evidencias/sonarqube/05-quality-gate-summary.png)
- [06 - Issues](./evidencias/sonarqube/06-open-issues.png)

Estas imágenes evidencian el análisis local mostrado en las capturas; no prueban por sí solas que Jenkins lo haya iniciado.

### Jenkins y límites de la evidencia

El informe registra un despliegue manual de `3fb44fa` con respuesta `/login` HTTP 200 y un build de `ff65262` con SCM polling, 19/19 pruebas y `ANALYSIS SUCCESSFUL`; ese build omitió Deploy. No hay un archivo de captura o log original de Jenkins en `docs/evidencias/`, por lo que estos hechos se conservan como registro textual y no como evidencia visual adjunta.

Los diagramas de arquitectura (Figuras 7–10) describen el diseño y la configuración documentados; no son capturas de ejecuciones.

### Evidencias no disponibles en esta entrega

- Ejecución Jenkins del `Jenkinsfile` corregido con Deploy y verificación HTTP 2xx.
- Ejecución y Quality Gate de SonarQube Cloud.
- Pull request de promoción de `fix/jenkins-sonar-success-deploy`.
- Archivo de video de sustentación.

No se incluyen instrucciones para producir estas evidencias porque no están presentes en los archivos revisados.

## 8. Responsabilidad individual y reflexión

### Responsabilidad

La entrega es individual. El estudiante responsable consolida el código y la documentación, configura y verifica los pipelines, conserva evidencias, revisa los hallazgos de calidad y realiza la sustentación. No se asignan tareas a integrantes inexistentes.

### Reflexión personal - borrador para revisar

> Como estudiante que desarrolla este proyecto de manera individual, comprobé que la integración continua ayuda a detectar fallos antes de compartir cambios y deja evidencia reproducible. GitHub Actions valida lint, pruebas, compilación y el contenedor. Jenkins demostró un despliegue manual local y SCM polling detectó automáticamente un cambio posterior. En ese build, aunque las validaciones registradas fueron exitosas, la etapa Deploy se omitió; ajusté el guard en una rama correctiva y falta probarlo desde Jenkins tras su promoción. El análisis aprobado no significa que el proyecto esté libre de deuda: las métricas de capturas Sonar y de Jenkins pertenecen a ejecuciones distintas, y los hallazgos siguen requiriendo trabajo. SonarQube Cloud Free continúa pendiente de configuración.

El estudiante debe leer y ajustar este texto a su experiencia antes de entregarlo, especialmente si cambian los resultados o si la cuenta Cloud aún no está configurada.

## 9. Estado de evidencias pendientes

El repositorio no incluye evidencia de la ejecución Jenkins con la corrección, de SonarQube Cloud, de un pull request de promoción ni del video de sustentación. Estos elementos permanecen identificados como pendientes; no se presentan como resultados ni se añaden pasos de captura no respaldados por archivos disponibles.

## 10. Conclusión

La evidencia confirma tres resultados distintos: un despliegue manual local de `3fb44fa` con HTTP 200, SCM polling automático y validaciones registradas para `ff65262`, y GitHub Actions exitoso para la corrección `83692c7`. El último run alojado no equivale a una ejecución Jenkins: la etapa Deploy automática sigue pendiente de revalidación con el código corregido. La corrección usa el resultado del build para evitar desplegar cuando Sonar o los gates dejan un resultado no exitoso. SonarQube Cloud Free también continúa pendiente de importar el proyecto y configurar los valores protegidos. Mantener estas distinciones permite presentar el avance con evidencia, sin convertir una configuración o un run de CI en una afirmación de despliegue.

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
