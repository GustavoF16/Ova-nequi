# 27 - Informe de integración de CI y entrega académica

## Resumen ejecutivo

La consigna solicita integrar la plataforma OVA Nequi con contenedores,
Jenkins, Travis CI y Codeship, y consolidar en un documento el historial de
cambios, las sugerencias para solucionar problemas, las responsabilidades y
la opinión personal. El estudiante aclara que trabaja de forma individual;
por tanto, este informe adapta esos apartados a un único responsable y una
opinión personal.

La revisión del repositorio y de los documentos suministrados confirma una base
real de integración continua con Jenkins y Docker. La ejecución Jenkins #8
registrada en la documentación completó lint, 17/17 pruebas, cobertura,
compilación Angular y construcción de la imagen Docker. El análisis SonarQube
se añadió después y aún requiere una ejecución que lo confirme. El polling SCM
está configurado, pero falta demostrar un disparo automático. No se encontró
configuración de Travis CI ni de CodeShip. GitHub Actions se añadió después y
sus ejecuciones alojadas 47579271233 y 47580627707 terminaron correctamente.

La limitación principal es que CloudBees anunció el fin de vida de CodeShip en
enero de 2026 y ya no ofrece soporte para ese producto. En cambio, Travis CI
sigue activo y ofrece soporte, pero sus planes actuales son de pago: la página
oficial publica un plan por uso de USD 15/mes y uno ilimitado desde USD 78/mes.
La documentación indica que el trial gratuito no está disponible actualmente;
los créditos OSS para repositorios públicos se solicitan y no son una
asignación garantizada. Por eso, no es correcto afirmar que Travis carece de
soporte ni basar la entrega en un trial gratuito.

La decisión justificada es sustituir CodeShip por GitHub Actions: el código ya
está en GitHub, el workflow de validación fue creado y los runners estándar son
gratuitos para repositorios públicos. Jenkins se conserva como CI existente.
Travis no se ha integrado; solo se consideraría si se confirman créditos OSS
sin costo. La primera ejecución alojada de GitHub Actions terminó correctamente
(run [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233));
también pasó en la rama `entrega-integracion-continua`
(run [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707)).

**Conclusión:** no se debe declarar que las cuatro tecnologías están
implementadas. El estado demostrable es Jenkins + Docker configurados, con
partes pendientes de verificación; GitHub Actions está configurado y su primera
ejecución alojada fue exitosa; el workflow también pasó en la nueva rama de
entrega. Travis no está integrado y CodeShip está fuera de servicio. El plan
separa tareas, evidencia y condiciones de costo.

## 1. Alcance y fuentes revisadas

Se contrastaron:

- Documento de la consigna: `SEGUNDO BLOQUE-PROYECTO - VIRTUAL_INTEGRACIÓN CONTINUA-[GRUPO B03].docx`.
- Guía de clase: `Integración de travis CI con github..docx`.
- Entrega anterior Jenkins: `Plantilla_Entrega2_Jenkins_OVA_Nequi_version Final.docx` y su PDF, como referencia de presentación.
- Estado del repositorio: `Jenkinsfile`, `Dockerfile`, `docker-compose.yml`, `package.json` y documentos `docs/15`, `docs/17`, `docs/19`, `docs/24` y `docs/26`.
- Documentación oficial actual de Travis CI y anuncio oficial de fin de vida de CloudBees CodeShip, enlazados en Referencias.

La transcripción de clase concreta la entrega: revisar las características de
Travis y CodeShip y qué aportan al proyecto; consolidar cambios, sugerencias,
responsabilidades y opiniones; y entregar un video de sustentación.
El docente indicó que se pueden unir segmentos grabados por separado y que el
video debe permitir verificar la participación. La duración sugerida en la
conversación fue de aproximadamente 5 a 10 minutos. Como la entrega es
individual, el estudiante puede presentar un solo video sin editar segmentos
de otras personas.

La guía de Travis es un tutorial introductorio con un ejemplo Python (`hola.py`)
y creación de `.travis.yml`. Sirve para comprender la conexión con GitHub, pero
el ejemplo no es evidencia de integración de OVA Nequi y debe adaptarse a
Angular, npm, las pruebas existentes y Docker.

## 2. Requisito y evidencia

| Requisito de entrega | Evidencia actual | Estado |
|---|---|---|
| Plataforma contenedorizada | `Dockerfile` multi-stage y `docker-compose.yml`; documentación registra build Docker y Compose | Implementado; la evidencia de CI corresponde a Jenkins #8 |
| Jenkins | `Jenkinsfile` con checkout, polling SCM, Node, lint, pruebas/cobertura, SonarQube, build web, validación Compose, build Docker y archivo de artefactos | Configurado; el scanner y polling requieren confirmación en una ejecución posterior |
| Travis CI | No se encontró `.travis.yml` ni evidencia de build Travis en el repositorio | Pendiente |
| CodeShip | No se encontró configuración ni evidencia; servicio con fin de vida anunciado en enero de 2026 | No viable como servicio activo |
| GitHub Actions | `.github/workflows/ci.yml` ejecuta lint, pruebas/cobertura, build Angular, validación Compose, build Docker y smoke test HTTP | Configurado y exitoso: runs 47579271233 y 47580627707 |
| Historial de cambios y diagnóstico | `docs/19-change-history.md`, `docs/17-known-issues-and-tech-debt.md` y línea base `docs/26-current-state-baseline.md` | Existe información; consolidarla y distinguir hechos vigentes de hallazgos históricos |
| Responsabilidades y opinión personal | El estudiante confirma que realiza la entrega sin grupo | Registrar una sola persona y completar su aporte/opinión en primera persona |
| Sustentación | La transcripción solicita un único video con participación verificable y enlace accesible | Pendiente de grabación y revisión del acceso |

### Hechos relevantes del pipeline existente

- El `Jenkinsfile` está adaptado a un agente Windows y configura `pollSCM` cada
  cinco minutos. La documentación aclara que aún no se ha verificado el
  disparo automático posterior.
- La ejecución Jenkins #8 documentada confirmó 17/17 pruebas y 44,85 % de
  cobertura de statements, además de lint, build Angular y build Docker. Es una
  evidencia histórica; no se volvió a ejecutar en esta revisión.
- El scanner SonarQube está configurado con la herramienta `SonarScanner` y el
  servidor `SonarQube`, pero la documentación registra que una ejecución
  anterior falló antes de iniciar el scanner. Se necesita un build nuevo para
  confirmar el análisis. El Quality Gate se describe como informativo.
- El Jenkinsfile usa rutas absolutas locales de Docker Desktop. Esto limita la
  portabilidad del agente y debe corregirse antes de presentar la pipeline
  como reproducible en otro equipo.
- Se añadió `.github/workflows/ci.yml`; las ejecuciones remotas 47579271233 y
  47580627707 terminaron correctamente. No se encontró `.travis.yml` ni
  configuración de CodeShip. No hay publicación de imagen en un registry ni
  despliegue automatizado.
- Validación local asociada: `npm run lint` y `npm run build
  -- --configuration=production` terminaron correctamente. Las pruebas
  finalizaron con código 1 porque ChromeHeadless no pudo iniciarse y no hay
  Chrome instalado en el entorno local. El acceso al daemon Docker fue
  denegado por el sandbox, así que no se pudo validar localmente Compose,
  construir la imagen ni ejecutar el smoke test. El runner alojado sí validó
  Compose, construyó la imagen y completó el smoke test HTTP.
- Existe `package-lock.json`; para una instalación reproducible, la propuesta
  debe preferir `npm ci` frente a `npm install`, después de confirmar que
  funciona con la versión de Node configurada en cada agente.

## 3. Justificación de la selección y cambio de herramientas

| Herramienta | Situación verificada en fuentes oficiales | Decisión para OVA Nequi |
|---|---|---|
| CodeShip | CloudBees declara que el producto llegó a fin de vida y dejó de recibir soporte desde enero de 2026. | No iniciar una integración nueva ni afirmar que se ejecutó. Sustituir su función CI alojada por GitHub Actions y registrar esta razón en la entrega. |
| Travis CI | Servicio vigente y con soporte. La página de precios publica planes pagos; el trial no está disponible según el aviso de su documentación. Se pueden solicitar créditos OSS para repositorios públicos, sin garantía de asignación. | No afirmar que está descontinuado o sin soporte. Usarlo solo si la cuenta obtiene créditos OSS gratuitos suficientes; de lo contrario, evitar costos y usar GitHub Actions para la CI alojada. |
| GitHub Actions | Integrado con GitHub. Los runners estándar alojados son gratuitos para repositorios públicos; en privados aplican cuota y condiciones del plan. | Reemplazo práctico de CodeShip por ciclo de vida vigente, integración nativa y costo cero en runner estándar si el repositorio es público. |
| Jenkins | Ya existe `Jenkinsfile` y evidencia histórica de CI con Docker. | Conservarlo como pipeline local existente y evitar duplicar despliegue o publicación. |

Esta decisión no afirma equivalencia de producto: reemplaza el objetivo
funcional de ejecutar CI alojada y Docker mediante una plataforma mantenida.
El informe documenta explícitamente que CodeShip no se pudo integrar por su
fin de vida. El estudiante confirmó que el repositorio es público, condición
para el uso gratuito de runners estándar. Si su visibilidad cambia, revisar
antes los límites y el consumo del plan.

Esta es la justificación del cambio de herramienta para la entrega: CodeShip
está retirado y sin soporte; Travis sigue activo y soportado, pero sus planes
normales son pagos; GitHub Actions permite cumplir la función alojada sin
costo de runner estándar cuando el repositorio es público.

```text
GitHub (commit / pull request)
  ├─ Jenkins (agente Windows existente; pipeline CI)
  ├─ GitHub Actions (CI alojada y reemplazo funcional de CodeShip)
  └─ Resultados de las verificaciones publicados en el commit/PR

Jenkins y GitHub Actions deben ejecutar validaciones equivalentes:
instalación reproducible → lint → pruebas + cobertura → build Angular
→ validación Compose → build de imagen Docker
```

Jenkins y GitHub Actions no deben mantener listas divergentes de pasos ni
producir publicaciones duplicadas. Jenkins puede continuar como pipeline de
referencia del proyecto y GitHub Actions ejecutar la CI alojada vinculada con
GitHub. La construcción de la imagen valida el contenedor; no equivale a publicar la imagen
ni a desplegar la aplicación. Registry y CD quedan fuera del alcance hasta que
el estudiante elija destino y gestione credenciales.

**Verificación de costos de Travis (5 de diciembre de 2026):** la página oficial publica USD 15/mes para
el plan usage-based con 35.000 créditos Linux mensuales, y USD 78+/mes para el
plan ilimitado. La documentación de facturación dice que el trial gratuito
actualmente no está disponible, aunque en el mismo apartado conserva los
términos de un trial de 10.000 créditos válido por 14 días. Por esa
inconsistencia, no se debe contar con un trial. Los créditos OSS para proyectos
públicos se solicitan al soporte; no son gratuitos automáticos ni garantizados.
La misma página oficial ofrece soporte mediante ticket/soporte premium: Travis
sí tiene soporte activo a la fecha de consulta.

## 4. Plan de acción

| Fase | Acción | Evidencia para aceptar la fase |
|---|---|---|
| 0. Justificación del cambio | Incluir este capítulo con fuentes oficiales: CodeShip está fuera de soporte; Travis es activo pero de pago, y GitHub Actions cubre la CI alojada con runners públicos gratuitos. | Decisión escrita y respaldada por los enlaces oficiales de la sección Referencias |
| 1. Línea base | Conservar el build Jenkins #8 como antecedente. Ejecutar nuevamente el pipeline actual y guardar número de build, rama/commit, duración, resultado por etapa y reportes. | Build reciente con logs o capturas; no reutilizar el resultado #8 como prueba del scanner nuevo |
| 2. Reproducibilidad Jenkins | Reemplazar rutas absolutas locales por comandos disponibles en `PATH` o herramientas administradas por Jenkins. Alinear Node con el proyecto y usar instalación desde lockfile (`npm ci`) si pasa la validación. | Jenkins ejecuta desde checkout limpio sin depender de rutas del equipo; versiones visibles en logs |
| 3. Verificación de Jenkins | Confirmar polling SCM con un commit de prueba. Verificar por separado SonarQube y registrar si el Quality Gate es informativo o bloqueante. | Build disparado por cambio y análisis visible con la rama/commit correcto |
| 4. Selección de CI alojada | Ejecutar GitHub Actions en el repositorio público. Travis permanece opcional y no se integra sin confirmar créditos OSS gratuitos. | Enlace y logs del run alojado; si se solicita Travis, registrar la asignación de créditos |
| 5. Sustitución de CodeShip | Ejecutar `.github/workflows/ci.yml` en GitHub Actions y guardar la evidencia. Documentar que sustituye la función porque CodeShip está fuera de soporte. | Runs exitosos 47579271233 y 47580627707, logs y capítulo de justificación |
| 6. Informe y sustentación | Completar la responsabilidad y opinión personal del único estudiante. Grabar un video individual y comprobar permisos del enlace. | Documento final coherente, evidencia legible y video reproducible para el evaluador |

### Criterios de validación técnica

Para Jenkins, Travis y GitHub Actions, registrar en cada ejecución:

1. Repositorio, rama, hash del commit, fecha y URL del build.
2. Versión de Node/npm y sistema/agente utilizado.
3. Resultado y código de salida de lint, pruebas, build Angular, validación de
   Compose y build Docker.
4. Recuento de pruebas y cobertura, sin convertir un objetivo de cobertura
   documentado en un resultado ya alcanzado.
5. Resultado del análisis SonarQube y Quality Gate, si el scanner se ejecuta.
6. Diferencias entre proveedores y causa de cualquier paso omitido.
7. Evidencia de que el contenedor se construyó; si se ejecuta, evidencia aparte
   del smoke test HTTP.

No añadir secretos, tokens ni claves en YAML, capturas, commits o este informe.
Si luego se autoriza publicación, guardar credenciales en el gestor de secretos
del proveedor y limitar permisos.

## 5. Registro de cambios y sugerencias de solución

Usar esta tabla desde la nueva fase. Las entradas deben corresponder a
cambios reales y no reconstruirse como si fueran commits verificables cuando
solo se dispone de una narración.

| Fecha | Versión / rama / commit | Cambio o incidencia | Motivo | Validación y evidencia | Responsable | Estado |
|---|---|---|---|---|---|---|
| Por completar | Por completar | Jenkins #8: lint, 17/17 pruebas, cobertura 44,85 %, build Angular y Docker | Evidencia histórica registrada en la documentación | Consultar el build #8 original; no prueba el scanner agregado después | Por completar | Histórico |
| Por completar | Por completar | Scanner SonarQube configurado; requiere ejecución confirmatoria | Error anterior al iniciar scanner por nombre de herramienta | Build posterior y análisis visible en SonarQube | Por completar | Por verificar |
| 5 de diciembre de 2026 | `6da45fa` | Crear y ejecutar `.github/workflows/ci.yml` para sustituir funcionalmente CodeShip | CodeShip llegó a fin de vida; se conserva una alternativa alojada sin costo en repositorios públicos | Runs exitosos: [47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233) y [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707) | Estudiante único | Validado |

### Guía de diagnóstico rápido

| Síntoma | Comprobación | Acción recomendada | Evidencia que guardar |
|---|---|---|---|
| Jenkins no arranca automáticamente | Revisar job SCM polling, credenciales, rama monitoreada y log del build | Confirmar el polling con un commit inocuo; configurar webhook HTTPS solo si se dispone de endpoint accesible | Hora del commit y del build disparado |
| `npm ci` falla | Confirmar que `package-lock.json` coincide con `package.json` y versión Node/npm compatible | Actualizar lockfile mediante el flujo normal de dependencias y volver a ejecutar tests | Error original, versiones y resultado posterior |
| ChromeHeadless no inicia | Verificar Chrome/Chromium disponible para el agente y configuración de Karma | Instalar o seleccionar browser compatible en el agente; no reportar tests como pasados si el runner no arrancó | Log completo de Karma y versión del navegador |
| Docker no se encuentra en Jenkins | Revisar `PATH`, permisos del agente y estado del daemon | Evitar rutas absolutas de una cuenta local; configurar Docker en el agente o declarar el requisito del runner | `docker version`, `docker info` y log |
| `docker compose config` falla | Revisar YAML, variables requeridas y versión del plugin Compose | Corregir configuración y volver a validar antes de build | Salida del comando y diff de la corrección |
| Build Docker falla o descarga bases limitadas | Revisar logs, conectividad y rate limits del registry base | Confirmar conectividad y autenticación de registry solo mediante secretos protegidos | Error exacto y resultado del reintento |
| SonarQube no encuentra scanner/servidor | Comparar el nombre del scanner con el campo **Name** de Jenkins Tools y el nombre del servidor | Usar los nombres configurados exactamente y ejecutar de nuevo; verificar que el análisis aparece en SonarQube | Log donde inicia el scanner y URL del análisis |
| Quality Gate no aparece en Jenkins | Revisar si Jenkins espera el webhook de SonarQube y si se configuró el callback | Mientras no esté integrado, rotular el resultado como informativo; no afirmar que bloquea el pipeline | Estado del webhook/build y resultado en SonarQube |
| Travis no recibe el commit | Revisar activación del repositorio, permisos de GitHub, YAML y rama permitida | Confirmar integración de la cuenta y volver a ejecutar con commit de prueba; antes revisar que hay créditos disponibles y no se activará un plan pago | URL del build, saldo/créditos y log de inicialización |
| GitHub Actions supera la cuota | Revisar visibilidad pública/privada del repo y consumo de Actions | Para costo cero, usar runners estándar públicos si el repositorio puede permanecer público; si es privado, comprobar los límites antes de ejecutar repetidamente | Visibilidad, uso mensual y estado del workflow |
| Evaluador no puede abrir el video | Probar enlace en ventana/sesión sin permisos del propietario | Ajustar acceso de lectura o usar un alojamiento permitido y comprobar el enlace final | URL y prueba de acceso |

## 6. Responsabilidad individual

El estudiante confirma que es el único integrante. No se requiere inventar una
distribución entre compañeros; registrar una sola persona y describir únicamente
el trabajo que realizó y puede demostrar.

| Integrante único | Responsabilidades de la entrega | Trabajo realizado y archivos/evidencia | Validación presentada |
|---|---|---|---|
| [Nombre del estudiante] | Coordinación, Jenkins/CI, contenedores, revisión documental y sustentación, según el trabajo efectivamente realizado | [Completar con tareas reales, commits y evidencias] | [Completar con builds, pruebas y enlaces] |

## 7. Opinión personal

El estudiante debe completar su propia opinión en primera persona. No se
inventan testimonios. Puede responder brevemente:

- ¿Qué aportó CI al proyecto y qué diferencia observó entre Jenkins y Travis?
- ¿Qué ventaja y limitación encontró en el uso de contenedores?
- ¿Qué decisión propone para CodeShip, considerando su fin de vida?
- ¿Qué dificultad concreta encontró y cómo se resolvió?
- ¿Qué mejoraría en la siguiente entrega?

| Estudiante | Opinión personal |
|---|---|
| [Nombre] | [Completar en primera persona: aprendizaje, decisión sobre Codeship, dificultad y mejora propuesta] |

## 8. Guion sugerido para el video

Preparar un video individual de aproximadamente 5 a 10 minutos, conforme a la
orientación recogida en la transcripción:

1. **Contexto y consigna:** identificar OVA Nequi y el objetivo de integrar CI.
2. **Contenedores:** mostrar Dockerfile/Compose y explicar qué se construye.
3. **Jenkins:** mostrar el pipeline y una ejecución real; señalar qué está
   confirmado y qué está pendiente.
4. **Travis:** mostrar la ejecución, solo si se habilita realmente; comparar
   brevemente la integración con GitHub.
5. **CodeShip:** explicar con fuente oficial que el servicio llegó a EOL y
   justificar el reemplazo por GitHub Actions. No fingir una ejecución.
6. **Cambios, diagnóstico y responsabilidad:** recorrer el historial y explicar
   el trabajo individual y la opinión personal.
7. **Cierre:** mencionar resultados, límites y siguientes pasos.

Al ser una entrega individual, basta con un único video y un único archivo o
enlace. Probar el acceso del evaluador antes de entregar y evitar mostrar
secretos, datos personales de prueba o tokens en pantalla.

## 9. Lista de aceptación de la entrega

- [ ] Justificación de reemplazo incluye evidencia oficial de soporte y costos.
- [ ] Informe diferencia hechos verificados, configuraciones y propuestas.
- [ ] Build Jenkins reciente adjunto; el build #8 se identifica como histórico.
- [ ] Se demuestra polling SCM o se declara pendiente con evidencia.
- [ ] SonarQube se vuelve a ejecutar o queda declarado como pendiente.
- [ ] No se afirma que Travis esté descontinuado o sin soporte; se documentan sus precios y créditos OSS.
- [ ] CodeShip se documenta como EOL; no se declara integrado como servicio activo.
- [x] GitHub Actions sustituye la función CI de CodeShip; se adjuntan los
  enlaces de las ejecuciones exitosas.
- [ ] Responsabilidad y opinión personal completadas por el estudiante.
- [ ] Historial relaciona cambios con commits, pruebas y evidencia.
- [ ] Video individual, duración conforme a indicación docente
  y permisos comprobados.
- [ ] No se exponen secretos y el resultado del contenedor se distingue de
  publicación/despliegue.

## 10. Cierre

OVA Nequi ya tiene una base aprovechable para explicar CI con Jenkins y Docker,
pero la evidencia del repositorio no respalda todavía Travis y no puede
respaldar una integración activa con CodeShip tras su fin de vida oficial. La
elección de GitHub Actions se justifica como alternativa mantenida y gratuita
para runners estándar en repositorios públicos; Travis sigue activo, tiene
soporte y ofrece créditos OSS que se deben solicitar, mientras que sus planes
regulares son pagos. La entrega debe mostrar ejecuciones reales y conservar la
trazabilidad de cada cambio. La responsabilidad y opinión personal deben
completarse con la experiencia real del estudiante.

## Referencias

### Documentación del proyecto

- [Estrategia CI/CD](./24-ci-cd-strategy.md)
- [Línea base técnica](./26-current-state-baseline.md)
- [Historial de cambios](./19-change-history.md)
- [Despliegue Docker](./15-docker-deployment.md)
- [Deuda técnica y problemas conocidos](./17-known-issues-and-tech-debt.md)

### Material académico suministrado

- `Integración de travis CI con github..docx` — guía introductoria con demo
  Python y conexión GitHub-Travis.
- `SEGUNDO BLOQUE-PROYECTO - VIRTUAL_INTEGRACIÓN CONTINUA-[GRUPO B03].docx` —
  consigna y transcripción de clase sobre entregables, responsabilidades,
  opiniones y video.
- `Plantilla_Entrega2_Jenkins_OVA_Nequi_version Final.docx` y PDF — referencia
  de estructura y presentación de la entrega anterior.

### Fuentes oficiales consultadas

- CloudBees, [CodeShip end-of-life announcement](https://docs.cloudbees.com/docs/cloudbees-common/latest/cloudbees-codeship-eol) — informa que CodeShip dejó de recibir soporte desde enero de 2026.
- GitHub, [Billing and usage](https://docs.github.com/actions/concepts/billing-and-usage) — runners estándar gratuitos en repositorios públicos; en privados aplican las condiciones del plan.
- GitHub, [GitHub-hosted runners reference](https://docs.github.com/actions/reference/runners/github-hosted-runners) — especificaciones y condiciones de runners alojados.
- Travis CI, [Pricing](https://www.travis-ci.com/pricing/) — planes y tarifas publicadas.
- Travis CI, [Billing overview](https://docs.travis-ci.com/user/billing-overview/) — estado del trial, créditos y planes de facturación.
- Travis CI, [Billing FAQ](https://docs.travis-ci.com/user/billing-faq/) — solicitud de créditos OSS para proyectos públicos.
- Travis CI, [Build a JavaScript and Node.js project](https://docs.travis-ci.com/user/languages/javascript-with-nodejs/) — configuración de Node.js, npm y `package-lock.json`.
- Travis CI, [Use Docker in Builds](https://docs.travis-ci.com/user/docker/) — habilitación de Docker para builds y construcción de imágenes.
