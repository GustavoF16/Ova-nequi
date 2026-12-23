\# 15 - Docker Deployment



\# Arquitectura de Despliegue Docker



\## Introducción



OVA Nequi utiliza contenedores Docker para facilitar:



\- Portabilidad.

\- Replicabilidad.

\- Despliegue consistente.

\- Entornos homogéneos.

\- Integración futura con CI/CD.



La solución utiliza una arquitectura basada en Angular, Docker y Nginx.



\---



\# Arquitectura General



```text

Angular 22

&#x20;   │

&#x20;   ▼

Build Producción

&#x20;   │

&#x20;   ▼

www/

&#x20;   │

&#x20;   ▼

Docker

&#x20;   │

&#x20;   ▼

Nginx

&#x20;   │

&#x20;   ▼

Usuario Final

```



\---



\# Componentes de Despliegue



\## Angular



Responsabilidad:



\- Generación de archivos estáticos.

\- Compilación frontend.



Resultado:



```text

www/

```



\---



\## Docker



Responsabilidad:



\- Empaquetar la aplicación.

\- Garantizar portabilidad.

\- Homogeneizar entornos.



\---



\## Nginx



Responsabilidad:



\- Servir archivos Angular.

\- Manejar rutas SPA.

\- Publicar la aplicación.



\---



\# Dockerfile



Archivo:



```text

Dockerfile

```



\---



\# Arquitectura Multi Stage Build



OVA Nequi implementa una estrategia:



```text

Multi Stage Build

```



\---



\## Etapa 1



\### Imagen



```dockerfile

node:24

```



\---



\### Responsabilidades



\- Instalar dependencias.

\- Compilar Angular.

\- Generar build producción.



\---



\### Flujo



```dockerfile

COPY package\*.json

```



```dockerfile

RUN npm i\*stall

```



```dockerfile

RUN npm r\*n build\*\*``



\---



\# Etapa 2



\### Imagen



``\*dockerfile

nginx:alpine

```



\---



\*## Responsabilidades



\- Publicar a\*chivos estáticos.

\- Servir Angular\*



\---



\### Flujo



```dockerfile

CO\*Y --from=build /app/www

```



\---



\* Resultado Final



```text

Imagen l\*gera

Sin Node.js

Sólo Nginx y Buil\*

```



\---



\# Estructura de Build



\*# Director\*o



Configurado en:



```text

angula\*.json

```



\---



\## Salida



```text\*www/

```



\---



\## Contenido



```te\*t

index.html

css

js

assets

```



\--\*



\# Docker Compose



Archivo:



```t\*xt

docker-compose.yml

```



\---



\# \*ervicio Principal



Nombre:



```tex\*

ova-nequi

```



\---



\## Construcci\*n



```yaml

build: .

```



\---



\## C\*ntenedor



```yaml

container\_name:

\*va-nequi-app

```



\---



\## Puertos

\*```text

8080 → 80 (main)
8082 → 80 (Integration)
8083 → 80 (Laboratory)

```



\---



\## Acc\*so



```text

http://main.localhost:8080 (main)
http://integration.localhost:8082 (Integration)
http://laboratory.localhost:8083 (Laboratory)

\*``



\---



\## Reinicio Automático



`\*`yaml

restart: unless-stopped

```

\*---



\# Servicio Secundario



Nombre\*



```text

nginx-helper

```



\---



\#\* Imagen



```yaml\*nginx:alpine

```



\---



\## Puerto



\*``text\*8081

```



\---



\## Función



Contene\*or auxiliar utilizado para pruebas\*



\---



\# Nginx



Archivo:



```text

\*ginx.conf

```



\---



\# Configuració\*



```nginx

server {

&#x20;   listen 80;\*}

```



\---



\# Directorio Publicado\*

```text

/usr/share/nginx/html

```\*

\---



\# SPA Routing



Configuración\*



```nginx

try\_files $uri $uri/ /i\*dex.html;

```



\---



\## Importancia\*

Permite que Angular gestione ruta\* como:



```text

/home

/modulos

/en\*iar-dinero

/progreso

/certificados\*```



\---



\## Sin esta configuració\*



Se producirían:



```text

404 Not\*Found

```



al refrescar rutas inte\*nas.



\---



\# Build Angular



\## Des\*rrollo



```bash

npm run start

```

\*o



```bash

ng serve

```



\---



\# Pr\*ducción



```bash

ng build

```



\---\*

\## Configuración



```text

Product\*on

```



por defecto.



\---



\# Creac\*ón de Imagen



\## Build



```bash

do\*ker build -t ova-nequi .

```



\---

\*# Ejecución Manual



```bash

docker\*run -p 8080:80 ova-nequi   # main; 8082:80 Integration y 8083:80 Laboratory

```



\---

\*# Ejecución Compose



```bash

docke\* compose up -d

```



\---



\# Verific\*ción



\## Contenedores



```bash

doc\*er compose ps

```



\---



\## Logs



```bash

docker compose logs

```



\---



\# Actualización



\## Rebuild



```bash

docker compose down

```



```bash

docker compose build

```



```bash

docker compose up -d

```



\---



\# Compatibilidad



\## Sistemas Operativos



\- Windows

\- Linux

\- macOS



\---



\## Plataformas



\- Docker Desktop

\- Docker Engine



\---



\# Integración CI/CD



Actualmente:

```text
Jenkinsfile con CI y análisis SonarQube configurados

```



\---



\## Estado



La aplicación está:



```text

Desplegable en Docker; Jenkins CD local configurado para `main`

```



La pipeline ejecuta lint, pruebas, cobertura, análisis SonarQube, build
Angular y build Docker. Jenkins sondea el repositorio y, para `main`, espera
el resultado exitoso de GitHub Actions para el mismo commit. El despliegue usa
el proyecto Compose `ova-nequi` para recrear el contenedor administrado por la
instancia local y verifica `/login` en el puerto de la rama desplegada (8080 main, 8082 Integration, 8083 Laboratory). La recreación corregida
debe confirmarse en el agente Jenkins. No se publica la imagen en un registry.



\---



\# Pipeline Recomendado



```text

Git

&#x20;│

&#x20;▼

Jenkins

&#x20;│

&#x20;├── npm install

&#x20;├── npm run lint

&#x20;├── npm test

&#x20;├── ng build

&#x20;├── docker build

&#x20;└── docker push

```



\---



\# Ventajas de la Arquitectura



\## Portabilidad



Misma ejecución en cualquier entorno.



\---



\## Reproducibilidad



Misma versión siempre.



\---



\## Escalabilidad



Permite migrar fácilmente a:



\- Kubernetes

\- Azure Container Apps

\- AWS ECS

\- Google Cloud Run



\---



\## Simplicidad



No requiere instalar Angular en producción.



\---



\# Riesgos Actuales



\## Docker Compose



Actualmente no existen:



```text

volúmenes

networks personalizadas

secrets

```



\---



\## Nginx



Configuración mínima.



No existen:



```text

headers CSP

gzip

cache-control

rate limiting

```



\---



\## Backend



Supabase REST sincroniza encuestas, simulaciones y certificados. La
autenticación y autorización remotas siguen pendientes.



\---



\# Mejoras Futuras



\## Jenkins



Mantener y verificar:



```text

Jenkinsfile

```



\---



\## SonarQube



El análisis está configurado en la pipeline. Confirmar su ejecución y el
resultado del Quality Gate en Jenkins/SonarQube.



\---



\## Docker Registry



Publicar imágenes.



\---



\## HTTPS



Integrar certificados TLS.



\---



\## Reverse Proxy



Implementar:



```text

Nginx avanzado

Traefik

```



\---



\# Estado Actual



\## Implementado



✅ Dockerfile.



✅ Docker Compose.



✅ Nginx.



✅ Multi Stage Build.



✅ Angular Production Build.



✅ Publicación en contenedor.

✅ Registro de acceso y errores de Nginx en stdout/stderr.

✅ Rotación Docker json-file: 10 MB por archivo y 3 archivos por contenedor.

\---



\## Pendiente



⚠️ Verificación del polling SCM y de la ejecución Jenkins.



⚠️ Confirmar la ejecución del scanner SonarQube y configurar el webhook del
Quality Gate si Jenkins debe recibir el resultado.



⚠️ Registry.



⚠️ Observabilidad.



⚠️ Confirmar la ejecución end-to-end del despliegue Jenkins condicionado a GitHub Actions.

⚠️ Publicación de imagen en un registry; no es necesaria para el despliegue local actual.



\---



\# Conclusión



La estrategia de despliegue de OVA Nequi está basada en una arquitectura moderna Angular + Docker + Nginx.



La solución puede ejecutarse de forma consistente en diferentes entornos.
Jenkins queda configurado en esta rama para desplegar localmente solo `main`
después de validar el mismo commit en GitHub Actions. El despliegue debe
confirmarse en el agente Windows antes de considerarlo operativo; la publicación
en un registry sigue pendiente.

