\# 24 - CI/CD Strategy



\# Estrategia de Integración Continua y Despliegue Continuo



\## Introducción



Este documento describe la estrategia propuesta de CI/CD para OVA Nequi.

La revisión de la consigna para la entrega académica está consolidada en
[`27-ci-platform-integration-report.md`](./27-ci-platform-integration-report.md).
No se encontró configuración de Travis CI en el repositorio. CodeShip no debe
presentarse como una integración activa: CloudBees anunció el fin de vida del
servicio desde enero de 2026. Se seleccionó GitHub Actions para sustituir su
función de CI alojada; la justificación, evidencia y verificación de costos de
Travis CI están descritas en el informe. El workflow
`.github/workflows/ci.yml` está añadido y pasó en dos ejecuciones alojadas:
[47579271233](https://github.com/GustavoF16/Ova-nequi/actions/runs/47579271233)
y [47580627707](https://github.com/GustavoF16/Ova-nequi/actions/runs/47580627707).

El proyecto cuenta con una pipeline Jenkins ejecutable desde SCM. La ejecución validada fue lanzada manualmente; el `Jenkinsfile` ahora configura polling SCM cada cinco minutos, pendiente de verificar en el siguiente build. El webhook de GitHub queda pendiente hasta disponer de una URL HTTPS accesible desde GitHub. SonarQube se incorpora después de las pruebas y la cobertura; el Quality Gate es informativo y no detiene la pipeline.



La estrategia propuesta contempla:



\- Integración Continua.

\- Automatización de pruebas.

\- Validación de calidad.

\- Construcción Docker.

\- Publicación de artefactos.

\- Despliegue futuro.



\---



\# Estado Actual



\## Implementado



\### Angular Build



```text

ng build

```



\---



\### Docker



```text

Dockerfile

docker-compose.yml

```



\---



\### Testing



```text

Jasmine

Karma

Angular TestBed

```



\---



\### Lint



```text

ESLint

```



\---



\## Estado de Integraciones



\### Jenkins

Existe un `Jenkinsfile` para un agente Windows. El checkout desde GitHub, lint, pruebas (17/17), cobertura, build Angular y build Docker completaron correctamente en la ejecución revisada. El disparo automático se configura mediante polling SCM; el webhook de GitHub queda pendiente.



\---



\### GitHub Actions

No hay workflows de GitHub Actions; Jenkins es el ejecutor de CI.



\---



\### SonarQube

El `Jenkinsfile` invoca la instalación de scanner cuyo campo **Name** en
Jenkins es `SonarScanner` (la sección de configuración de Tools puede aparecer
como `instalaciones de SonarQube Scanner`). El servidor configurado se llama
`SonarQube`. El último build falló antes de iniciar el scanner porque el
`Jenkinsfile` solicitaba el nombre de la sección en vez del campo **Name**;
se corrigió la referencia y debe repetirse el build para confirmar el análisis.
El Quality Gate se consulta en SonarQube y no bloquea el build; Jenkins no
espera su resultado hasta configurar y verificar el webhook de SonarQube hacia
Jenkins.



\---



\### Docker Registry



No existe publicación automática.



\---



\# Objetivos de CI/CD



La estrategia busca:



\- Detectar errores tempranamente.

\- Automatizar validaciones.

\- Reducir errores manuales.

\- Mejorar calidad.

\- Facilitar despliegue.



\---



\# Flujo actual de CI y evolución a CD



```text
GitHub
  -> Jenkins (checkout; polling SCM cada cinco minutos)
  -> Install
  -> Lint
  -> Test + Coverage (LCOV)
  -> SonarQube Analysis
  -> Quality Gate informativo (resultado visible en SonarQube)
  -> Angular Build
  -> Docker Compose Validation
  -> Docker Build
  -> Archive Artifacts
  -> Publicación en registry y despliegue (pendientes)
```



\---



\# Etapa 1



\## Recuperación Código Fuente



\### Objetivo



Obtener la última versión del repositorio.



\### Jenkins



```groovy

checkout scm

```



\---



\# Etapa 2



\## Instalación Dependencias



\### Comando



```bash

npm install

```



\---



\## Objetivo



Restaurar:



\- Angular

\- Ionic

\- Capacitor

\- Dependencias



\---



\# Etapa 3



\## Análisis Estático



\### Comando



```bash

npm run lint

```



\---



\## Herramienta



```text

ESLint

```



\---



\## Objetivo



Detectar:



\- Errores de código.

\- Inconsistencias.

\- Problemas de calidad.



\---



\# Etapa 4



\## Testing



\### Comando



```bash

npm test

```



\---



\## Frameworks



```text

Karma

Jasmine

```



\---



\## Objetivo



Validar funcionamiento.



\---



\# Etapa 5



\## Build Angular



\### Comando



```bash

ng build --configuration production

```



\---



\## Resultado



```text

www/

```



\---



\# Etapa 6



\## Build Docker



\### Comando



```bash

docker build -t ova-nequi .

```



\---



\## Resultado



Imagen Docker generada.



\---



\# Etapa 7



\## SonarQube



\### Estado



Configurado en Jenkins después de Test + Coverage; la ejecución del scanner debe confirmarse. El Quality Gate no es bloqueante. Los archivos `*.spec.ts` se clasifican como pruebas, excepto `src/app/pages/configuracion/configuracion.page.spec.ts`, que actualmente contiene una implementación de componente y se excluye del análisis de pruebas hasta corregir ese archivo.



\---



\## Objetivo



Analizar:



\- Bugs.

\- Vulnerabilidades.

\- Coverage.

\- Code Smells.



\---



\## Indicadores



\### Coverage



Objetivo:



```text

> 80%

```



\---



\### Bugs



Objetivo:



```text

0 críticos

```



\---



\### Vulnerabilidades



Objetivo:



```text

0 altas

```



\---



\# Etapa 8



\## Docker Registry



\### Estado



Pendiente.



\---



\## Opciones



\### Docker Hub



```text

docker.io

```



\---



\### GitHub Container Registry



```text

ghcr.io

```



\---



\### Azure Container Registry



```text

ACR

```



\---



\# Etapa 9



\## Despliegue



\### Estado



Pendiente.



\---



\## Objetivo



Publicar:



```text

Docker

PWA

Android

```



\---



\# SonarQube Integrado



\## Análisis



```text

TypeScript

HTML

SCSS

```



\---



\## Métricas



\### Bugs



\### Vulnerabilidades



\### Code Smells



\### Cobertura



\### Duplicación



\---



\# Jenkins Configurado



\## Jenkins Server



Opciones:



\### Docker



```bash

docker run jenkins/jenkins:lts

```



\---



\### Linux



```text

Ubuntu

Debian

Rocky Linux

```



\---



\# Jenkinsfile Implementado


La fuente de verdad ejecutable es [`Jenkinsfile`](../Jenkinsfile). El ejemplo siguiente es una referencia histórica para agentes Linux; el pipeline actual usa comandos `bat` y herramientas configuradas en Jenkins.


```groovy

pipeline {

&#x20;   agent any



&#x20;   stages {



&#x20;       stage('Install') {

&#x20;           steps {

&#x20;               sh 'npm install'

&#x20;           }

&#x20;       }



&#x20;       stage('Lint') {

&#x20;           steps {

&#x20;               sh 'npm run lint'

&#x20;           }

&#x20;       }



&#x20;       stage('Test') {

&#x20;           steps {

&#x20;               sh 'npm test'

&#x20;           }

&#x20;       }



&#x20;       stage('Build') {

&#x20;           steps {

&#x20;               sh 'ng build --configuration production'

&#x20;           }

&#x20;       }



&#x20;       stage('Docker Build') {

&#x20;           steps {

&#x20;               sh 'docker build -t ova-nequi .'

&#x20;           }

&#x20;       }

&#x20;   }

}

```



\---



\# GitHub Actions Alternativo



\## Workflow



```yaml

Install



Lint



Test



Build



Docker

```



\---



\# Cobertura Actual



\## Situación



Existen:



```text

Spec Files

Karma

Jasmine

```



\---



\## Limitación



La mayoría de los tests actuales verifican únicamente:



```typescript

expect(component).toBeTruthy()

```



\---



\# Roadmap CI/CD



\## Corto Plazo


Mantener la CI en Jenkins y validar el polling SCM automático.



\---



\## Mediano Plazo


Verificar el webhook de Quality Gate de SonarQube hacia Jenkins y establecer una línea base de código nuevo.



\---



\## Largo Plazo



Despliegue automatizado.



\---



\# Beneficios Esperados



\## Calidad



Mayor estabilidad.



\---



\## Productividad



Menos errores manuales.



\---



\## Mantenibilidad



Procesos reproducibles.



\---



\## Auditoría



Trazabilidad de cambios.



\---



\# Conclusión



OVA Nequi posee una base técnica adecuada para incorporar CI/CD.



La infraestructura actual ya dispone de:



\- Angular Build.

\- Docker.

\- Testing.

\- ESLint.



La pipeline Jenkins está configurada para ejecutar lint, pruebas, cobertura, análisis SonarQube, build Angular y build Docker. La ejecución #8 confirmó los pasos anteriores a SonarQube, pero no el análisis añadido después. La pipeline todavía no publica la imagen en un registry ni despliega la aplicación; esos pasos se definirán por separado cuando se seleccione el destino. El Quality Gate permanece informativo mientras se establece la línea base.

