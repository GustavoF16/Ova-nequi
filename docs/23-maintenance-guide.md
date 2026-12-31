# 23 - Maintenance Guide



# Guía de Mantenimiento



---



# Introducción



Este documento describe las actividades necesarias para mantener correctamente OVA Nequi.



Su objetivo es proporcionar una guía operativa para futuras versiones del sistema.



Incluye:



- Actualización de dependencias.

- Actualización Android.

- Actualización Angular.

- Actualización Ionic.

- Actualización Capacitor.

- Mantenimiento Docker.

- Mantenimiento SQLite.

- Validaciones posteriores a cambios.



---



# Componentes Críticos



Los componentes con mayor impacto sobre el sistema son:



## Frontend



```text

Angular

Ionic

TypeScript

```



---



## Persistencia



```text

StorageService

DatabaseService

SQLite

```



---



## Seguridad



```text

PBKDF2

SHA-256

Sesiones

```



---



## Infraestructura



```text

Docker

Nginx

Capacitor

Android

```



---



# Frecuencia Recomendada



## Mensual



Revisar:



- Angular.

- Ionic.

- Capacitor.

- Dependencias npm.



---



## Trimestral



Revisar:



- Seguridad.

- Vulnerabilidades npm.

- Docker Images.



---



## Semestral



Revisar:



- Arquitectura.

- Roadmap.

- Deuda técnica.



---



# Actualización Angular



## Versión Actual



```text

Angular 22.3.4

```



---



## Verificar Versión



```bash

ng version

```



---



## Actualizar



```bash

ng update

```



---



## Actualización Mayor



```bash

ng update @angular/core @angular/cli

```



---



# Actualización Ionic



## Versión Actual



```text

Ionic 9.1.1 (sin IonicModule: usar src/app/ionic.imports.ts)

```



## Verificar



```bash

ionic info

```



---



## Actualizar



```bash

npm update @ionic/angular

```



---



# Actualización Capacitor



## Versión Actual



```text

Capacitor 9.2.0 (compileSdk/targetSdk 37, minSdk 26, AGP 9.4.1, Gradle 9.8.2)

```



## Verificar



```bash

npx cap --version

```



---



## Actualizar



```bash

npm install @capacitor/core@latest

npm install @capacitor/android@latest

npm install @capacitor/cli@latest

```



---



## Sincronizar



```bash

npx cap sync

```



---



# Android Studio



## Revisar



### compileSdkVersion



### targetSdkVersion



### minSdkVersion



Ubicación:



```text

android/variables.gradle

```



---



## Build Android



```bash

npx cap open android

```



---



# Dependencias NPM



## Verificar



```bash

npm outdated

```



---



## Actualizar Dependencias



```bash

npm update

```



---



## Auditoría Seguridad



```bash

npm audit

```



---



## Corrección Automática



```bash

npm audit fix

```



---



# Docker



## Uso de disco

Ver qué ocupa (no borra nada):

```bash

docker system df

```



## Limpieza segura

Política de retención: se conservan las **3 últimas imágenes por rama** y todo lo
de los **últimos 10 días**, y **nunca** la imagen en uso por un contenedor (la
necesita el rollback del despliegue). Primero se simula y luego se aplica:

```bash

node scripts/limpiar-docker.mjs            # simulación (no borra)
node scripts/limpiar-docker.mjs --aplicar  # borra lo decidido + caché de build > 7 días

```

Opciones: `--dias 5 --conservar 2`.

Nunca ejecutar `docker system prune -a` ni `docker volume prune`: borran las
imágenes para volver atrás y los contenedores detenidos de SonarQube (que se
apagan a propósito al final de cada análisis), así que el pipeline dejaría de
funcionar hasta recrearlos.



## Reconstrucción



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



## Eliminar Caché



Solo la caché de build de más de 7 días (seguro; no toca imágenes ni volúmenes):



```bash

docker builder prune --filter until=168h

```



---



# Nginx



## Validar



```text

nginx.conf

```



---



## Revisar



```text

SPA Routing

```



línea:



```nginx

try_files $uri $uri/ /index.html;

```



---



# Persistencia



## Validar Usuarios



Revisar:



```text

user:<email>

```



---



## Validar Sesiones



Revisar:



```text

login

```



---



## Validar Configuración



Revisar:



```text

settings:<email>

```



---



## Validar Progreso



Revisar:



```text

progress:<email>

```



---



# SQLite



## Base



```text

ova_nequi_db

```



---



## Tablas



```text

progreso

storage

```



---



## Verificación



Confirmar:



```text

Creación correcta

Persistencia correcta

Recuperación correcta

```



---



# Offline First



## Elementos Críticos



```text

pendingSyncQueue

flushPendingSyncQueue()

NetworkService

```



---



## Validación



1. Desconectar Internet.

2. Realizar simulación.

3. Realizar encuesta.

4. Generar certificado.

5. Reconectar Internet.

6. Validar sincronización.



---



# Seguridad



## Validar



### Hashing



```text

PBKDF2

SHA-256

```



---



### Salt



```text

Salt aleatorio por usuario

```



---



### Sesiones



```text

24 horas

```



---



# Testing



## Ejecutar



```bash

npm test

```



---



## Lint



```bash

npm run lint

```



---



## Build Producción



```bash

ng build --configuration production

```



---



# Checklist Antes de Liberar Cambios



## Código



- [ ] Compila correctamente.

- [ ] No existen errores TypeScript.

- [ ] No existen errores ESLint.



---



## Persistencia



- [ ] Usuarios.

- [ ] Login.

- [ ] Configuración.

- [ ] Progreso.



---



## Funcionalidad



- [ ] Módulos.

- [ ] Simulación.

- [ ] Encuesta.

- [ ] Certificados.



---



## Android



- [ ] APK funcional.

- [ ] SQLite funcional.

- [ ] PDF funcional.



---



## Docker



- [ ] Imagen construye.

- [ ] Contenedor inicia.

- [ ] Puerto del ambiente disponible (8080 main, 8082 Integration, 8083 Laboratory; solo uno en uso a la vez) y su URL responde en Chrome (http://<ambiente>.localhost:<puerto>).



---



# Problemas Conocidos



## Backend



Supabase REST sincroniza encuestas, simulaciones y certificados. La
autenticación y autorización remotas siguen pendientes.



---



## Secure Storage



Operativo en Android/iOS con `@aparajita/capacitor-secure-storage` 8.0.1.



---



## PWA



Parcial.



---



## CI/CD (GitHub Actions)

CI/CD configurado en GitHub Actions con lint, pruebas, cobertura, análisis
SonarQube (local y Cloud), build Angular, APK, smoke Docker y despliegue local
por ambiente en el runner `ubuntu-katana`. La publicación de la imagen en un
registry sigue pendiente.

## SonarQube local

- Servidor: `http://localhost:9000` (compose en `sonarqube/docker-compose.yml`;
  el volumen `sonar_postgres_data` conserva el historial y no se borra).
- Credenciales del administrador: `~/.config/sonarqube-local-credentials.txt`
  (permisos 600, fuera del repositorio: nunca se commitean).
- Token de análisis que usa GitHub Actions: secret `SONAR_LOCAL_TOKEN` del
  repositorio (independiente de la contraseña del administrador).
- El servidor se apaga al final de cada análisis (`sonar-local.yml`). Para
  administrarlo a mano: `docker start sonarqube-db sonarqube` y, al terminar,
  `docker stop sonarqube sonarqube-db`.
- La contraseña del administrador se rotó el 31/12/2026 tras una exposición
  accidental en una conversación; el valor vigente solo está en el archivo
  local.



---



# Procedimiento de Recuperación



## Dependencias Dañadas



```bash

rm -rf node_modules

npm install

```



---



## Android Dañado



```bash

npx cap sync

```



---



## Docker Dañado



```bash

docker compose build --no-cache

```



---



# Respaldos



## Historial de CI antiguo (Jenkins/SonarQube)

El historial de la era Jenkins se respaldó comprimido el 31/12/2026:

| Dato | Valor |
| --- | --- |
| Archivo | `~/Backups/OVA-Nequi/Jenkins-y-SonarQube-2026-12-31.tar.gz` |
| Tamaño | 1.1 GB (permisos 600) |
| Contenido | `~/Documents/Jenkins` (113 builds) y `~/Documents/SonarQube` (scanner, compose) |
| SHA-256 | `4f8c017a9f9111cbe1d0e6226c9a591a6e151edd73aebcf2a8c15c94bb34e294` |

Verificar con `sha256sum -c` antes de restaurar. **No se commitea al
repositorio**: puede contener credenciales, claves y datos del historial;
guardarlo fuera del repo y copiarlo a otro medio para tener un respaldo
real.



---



# Conclusión



OVA Nequi posee una arquitectura suficientemente modular para facilitar mantenimiento.



Las áreas que requieren mayor cuidado durante futuras actualizaciones son:



- StorageService.

- DatabaseService.

- Offline Queue.

- Seguridad.

- Integración Android.



Mantener estos componentes estables garantiza la continuidad del proyecto.

