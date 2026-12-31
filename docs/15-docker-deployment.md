# 15 - Docker Deployment



# Arquitectura de Despliegue Docker



## Introducción



OVA Nequi utiliza contenedores Docker para facilitar:



- Portabilidad.

- Replicabilidad.

- Despliegue consistente.

- Entornos homogéneos.

- Integración futura con CI/CD.



La solución utiliza una arquitectura basada en Angular, Docker y Nginx.



---



# Arquitectura General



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



---



# Componentes de Despliegue



## Angular



Responsabilidad:



- Generación de archivos estáticos.

- Compilación frontend.



Resultado:



```text

www/

```



---



## Docker



Responsabilidad:



- Empaquetar la aplicación.

- Garantizar portabilidad.

- Homogeneizar entornos.



---



## Nginx



Responsabilidad:



- Servir archivos Angular.

- Manejar rutas SPA.

- Publicar la aplicación.



---



# Dockerfile



Archivo:



```text

Dockerfile

```



---



# Arquitectura Multi Stage Build



OVA Nequi implementa una estrategia:



```text

Multi Stage Build

```



---



## Etapa 1



### Imagen



```dockerfile

node:24

```



---



### Responsabilidades



- Instalar dependencias.

- Compilar Angular.

- Generar build producción.



---



### Flujo



```dockerfile

COPY package*.json

```



```dockerfile

RUN npm install

```



```dockerfile

RUN npm run build
```



---



# Etapa 2



### Imagen



```dockerfile

nginx:alpine

```



---



### Responsabilidades



- Publicar archivos estáticos.

- Servir Angular.



---



### Flujo



```dockerfile

COPY --from=build /app/www

```



---



## Resultado Final



```text

Imagen ligera

Sin Node.js

Sólo Nginx y Build

```



---



# Estructura de Build



## Directorio



Configurado en:



```text

angular.json

```



---



## Salida



```text
www/

```



---



## Contenido



```text

index.html

css

js

assets

```



---



# Docker Compose



Archivo:



```text

docker-compose.yml

```



---



# Servicio Principal



Nombre:



```text

ova-nequi

```



---



## Construcción



```yaml

build: .

```



---



## Contenedor



```yaml

container_name:

ova-nequi-app

```



---



## Puertos

```text

8080 → 80 (main)
8082 → 80 (Integration)
8083 → 80 (Laboratory)

```



---



## Acceso



```text

http://main.localhost:8080 (main)
http://integration.localhost:8082 (Integration)
http://laboratory.localhost:8083 (Laboratory)

```



---



## Reinicio Automático



```yaml

restart: unless-stopped

```

---



# Servicio Secundario



Nombre:



```text

nginx-helper

```



---



## Imagen



```yaml
nginx:alpine

```



---



## Puerto



```text
8081

```



---



## Función



Contenedor auxiliar utilizado para pruebas.



---



# Nginx



Archivo:



```text

nginx.conf

```



---



# Configuración



```nginx

server {

&#x20;   listen 80;
}

```



---



# Directorio Publicado

```text

/usr/share/nginx/html

```

---



# SPA Routing



Configuración:



```nginx

try_files $uri $uri/ /index.html;

```



---



## Importancia

Permite que Angular gestione rutas como:



```text

/home

/modulos

/enviar-dinero

/progreso

/certificados
```



---



## Sin esta configuración



Se producirían:



```text

404 Not Found

```



al refrescar rutas internas.



---



# Build Angular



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

ng build

```



---

## Configuración



```text

Production

```



por defecto.



---



# Creación de Imagen



## Build



```bash

docker build -t ova-nequi .

```



---

# Ejecución Manual



```bash

docker run -p 8080:80 ova-nequi   # main; 8082:80 Integration y 8083:80 Laboratory

```



---

# Ejecución Compose



```bash

docker compose up -d

```



---



# Verificación



## Contenedores



```bash

docker compose ps

```



---



## Logs



```bash

docker compose logs

```



---



# Actualización



## Rebuild



```bash

docker compose down

```



```bash

docker compose build

```



```bash

docker compose up -d

```



---



# Compatibilidad



## Sistemas Operativos



- Windows

- Linux

- macOS



---



## Plataformas



- Docker Desktop

- Docker Engine



---



# Integración CI/CD



Actualmente:

```text
GitHub Actions con CI (ci.yml, android-apk.yml) y análisis SonarQube (local y Cloud) configurados

```



---



## Estado



La aplicación está:



```text

Desplegable en Docker; despliegue local por ambiente en `deploy.yml` (runner `ubuntu-katana`)

```



La pipeline (GitHub Actions) ejecuta lint, pruebas, cobertura, análisis SonarQube, build
Angular y build Docker. El workflow `deploy.yml` corre en el runner self-hosted
`ubuntu-katana`, espera el CI en la nube para el mismo commit y despliega el
ambiente seleccionado. El despliegue usa el proyecto Compose `ova-nequi` para
recrear el contenedor administrado por la instancia local y verifica `/login` en
el puerto de la rama desplegada (8080 main, 8082 Integration, 8083 Laboratory).
No se publica la imagen en un registry.



---



# Pipeline Recomendado



```text

Git

&#x20;│

&#x20;▼

GitHub Actions

&#x20;│

&#x20;├── npm install

&#x20;├── npm run lint

&#x20;├── npm test

&#x20;├── ng build

&#x20;├── docker build

&#x20;└── docker push

```



---



# Ventajas de la Arquitectura



## Portabilidad



Misma ejecución en cualquier entorno.



---



## Reproducibilidad



Misma versión siempre.



---



## Escalabilidad



Permite migrar fácilmente a:



- Kubernetes

- Azure Container Apps

- AWS ECS

- Google Cloud Run



---



## Simplicidad



No requiere instalar Angular en producción.



---



# Riesgos Actuales



## Docker Compose



Actualmente no existen:



```text

volúmenes

networks personalizadas

secrets

```



---



## Nginx



Configuración mínima.



No existen:



```text

headers CSP

gzip

cache-control

rate limiting

```



---



## Backend



Supabase REST sincroniza encuestas, simulaciones y certificados. La
autenticación y autorización remotas siguen pendientes.



---



# Mejoras Futuras



## Jenkins (histórico)



Retirado el 31/12/2026; su lógica quedó reemplazada por GitHub Actions:



```text

legacy/Jenkinsfile  (archivado; historial en ~/Documents/Jenkins)

```



---



## SonarQube



El análisis está configurado en la pipeline (Sonar local en las 3 ramas y
Cloud en `main`), con Quality Gate informativo.



---



## Docker Registry



Publicar imágenes.



---



## HTTPS



Integrar certificados TLS.



---



## Reverse Proxy



Implementar:



```text

Nginx avanzado

Traefik

```



---



# Estado Actual



## Implementado



✅ Dockerfile.



✅ Docker Compose.



✅ Nginx.



✅ Multi Stage Build.



✅ Angular Production Build.



✅ Publicación en contenedor.

✅ Registro de acceso y errores de Nginx en stdout/stderr.

✅ Rotación Docker json-file: 10 MB por archivo y 3 archivos por contenedor.

---



## Pendiente



⚠️ Verificación de webhooks y de la ejecución de despliegue en el runner `ubuntu-katana`.



⚠️ Confirmar la ejecución del scanner SonarQube (local y Cloud); el Quality
Gate es informativo y no bloquea el merge.



⚠️ Registry.



⚠️ Observabilidad.



⚠️ Confirmar la ejecución end-to-end del despliegue (`deploy.yml`) condicionado al CI de GitHub Actions.

⚠️ Publicación de imagen en un registry; no es necesaria para el despliegue local actual.



---



# Conclusión



La estrategia de despliegue de OVA Nequi está basada en una arquitectura moderna Angular + Docker + Nginx.



La solución puede ejecutarse de forma consistente en diferentes entornos.
El despliegue local (`deploy.yml`) queda configurado para los tres ambientes
después de validar el mismo commit en GitHub Actions. Corre en el runner
self-hosted `ubuntu-katana`; la publicación en un registry sigue pendiente.

