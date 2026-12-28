# 04 - System Architecture

# Arquitectura del Sistema OVA Nequi

> **Estado vigente:** consultar [`26-current-state-baseline.md`](./26-current-state-baseline.md)
> para la configuración actual. En este documento, “preparado” o
> “pendiente” puede referirse a una fotografía histórica de la auditoría.

## Introducción

Este documento describe la arquitectura técnica completa del proyecto OVA Nequi, incluyendo los componentes de frontend, persistencia, seguridad, sincronización offline, infraestructura móvil y despliegue.

---

# Arquitectura General

OVA Nequi fue construido siguiendo una arquitectura cliente local con persistencia híbrida y estrategia Offline First.

La aplicación puede ejecutarse en:

- Navegadores web modernos.
- Android mediante Capacitor.
- Entornos Docker.

---

# Arquitectura Lógica

```text
Usuario
    │
    ▼
Angular 22 + Ionic 9
    │
    ▼
Pages / Components
    │
    ▼
Services Layer
    │
    ├── StorageService
    ├── NetworkService
    ├── DatabaseService
    └── ApiService
    │
    ▼
Persistencia
    │
    ├── LocalStorage
    ├── SQLite
    └── Secure Storage (Android/iOS)
    │
    ▼
Offline Sync Queue
    │
    ▼
Supabase REST (Free, configurado y validado)
```

---

# Arquitectura por Capas

## Capa de Presentación

Implementada mediante:

- Angular 22.
- Ionic 9.
- Standalone Components.

### Responsabilidades

- Interfaz gráfica.
- Navegación.
- Captura de información.
- Presentación de progreso.
- Generación de experiencia educativa.

### Archivos principales

```text
app.component
home.page

login.page
register.page

modulos.page
enviar-dinero.page
recibir-pagos.page
pagar-servicios.page

simulaciones.page
encuestas.page

progreso.page
certificados.page

configuracion.page
```

---

## Capa de Servicios

La lógica de negocio se encuentra centralizada en servicios reutilizables.

### StorageService

Responsabilidades:

- Gestión de usuarios.
- Login.
- Logout.
- Persistencia.
- Progreso académico.
- Historiales.
- Cola de sincronización.
- Configuración.
- Certificados.

Es el componente más importante del sistema.

---

### DatabaseService

Responsabilidades:

- Crear SQLite.
- Crear tablas.
- Ejecutar consultas.
- Guardar información local.

### Tablas

```text
progreso
storage
```

---

### NetworkService

Responsabilidades:

- Detectar conectividad.
- Notificar cambios Online/Offline.
- Informar al resto de componentes.

### Flujo

```text
navigator.onLine
      │
      ▼
BehaviorSubject
      │
      ▼
Componentes Angular
```

---

### ApiService

Responsabilidades:

- Encuestas.
- Simulaciones.
- Certificados.

Actualmente utiliza:

```text
Supabase REST configurado mediante `environment.apiUrl`
```

La URL del endpoint y las credenciales cliente se suministran mediante el
archivo de entorno de la aplicación; no se reproducen aquí. La sincronización
remota está habilitada y la operación local/offline mantiene los datos
pendientes cuando no hay conexión.

---

# Arquitectura de Persistencia

## Entorno Web

Persistencia mediante:

```text
LocalStorage
```

### Responsabilidades

- Usuarios.
- Login.
- Progreso.
- Configuración.
- Encuestas.
- Simulaciones.
- Certificados.

---

## Entorno Android

Persistencia mediante:

```text
SQLite
```

utilizando:

```text
@capacitor-community/sqlite
```

---

## Secure Storage

Actualmente existe soporte operativo para:

```text
secureSet()
secureGet()
```

mediante `@aparajita/capacitor-secure-storage` 8.0.1.

En Web se conserva `localStorage`; los datos funcionales nativos usan SQLite.

---

# Arquitectura Offline First

OVA Nequi fue diseñado para mantener operación incluso cuando no existe Internet.

## Concepto

Cuando el usuario pierde conectividad:

- Encuestas.
- Simulaciones.
- Certificados.

continúan funcionando.

---

## Cola de Sincronización

### Componente

```text
pendingSyncQueue
```

### Responsabilidad

- Almacenar operaciones pendientes.
- Reejecutarlas al recuperar conectividad.

---

## Flujo Offline

```text
Usuario
   │
   ▼
Guardar actividad
   │
   ▼
StorageService
   │
   ▼
pendingSyncQueue
```

---

## Flujo Online

```text
Conexión Recuperada
         │
         ▼
NetworkService
         │
         ▼
flushPendingSyncQueue()
         │
         ▼
ApiService
```

---

# Arquitectura de Seguridad

## Registro

Proceso:

```text
Contraseña
      │
      ▼
PBKDF2
      │
      ▼
SHA-256
      │
      ▼
Hash
```

---

## Hashing

Configuración:

```text
PBKDF2
SHA-256
100000 iteraciones
256 bits
```

---

## Salt

Cada usuario posee:

```text
Salt independiente
```

almacenado junto al hash.

---

## Validación

Proceso:

```text
Usuario
    │
    ▼
Password
    │
    ▼
verifyPassword()
    │
    ▼
Comparación Hash
```

---

# Arquitectura Académica

## Ruta de Aprendizaje

```text
Registro
   │
   ▼
Login
   │
   ▼
Módulos
   │
   ├── Enviar Dinero
   ├── Recibir Pagos
   └── Pagar Servicios
   │
   ▼
Simulación
   │
   ▼
Encuesta
   │
   ▼
Progreso
   │
   ▼
Certificado
```

---

## Seguimiento

Componentes evaluados:

```text
sendMoney
receivePayments
payServices
simulation
survey
certificate
```

---

# Arquitectura Android

## Capacitor

Versión:

```text
Capacitor 9
```

---

## Main Activity

```java
MainActivity extends BridgeActivity
```

`CertificateDocumentPlugin` abre el selector de documentos de Android para
guardar el PDF del certificado en la ubicación elegida por el usuario.

---

## SDK

```text
minSdkVersion = 24
targetSdkVersion = 36
compileSdkVersion = 36
```

---

# Arquitectura Docker

## Build

```text
Angular Build
      │
      ▼
www/
      │
      ▼
Docker Image
      │
      ▼
Nginx
```

---

## Contenedor

Puerto interno:

```text
80
```

Puerto externo:

```text
8080 (main)
8082 (Integration)
8083 (Laboratory)
```

---

# PWA

Elementos existentes:

```text
manifest.webmanifest
ngsw-config.json
Service Worker
```

Estado actual: Service Worker configurado para producción mediante

```json
"serviceWorker": "ngsw-config.json"
```

La instalación y el comportamiento offline deben verificarse en un servidor
HTTPS real.

en producción.

---

---

# Arquitectura de integración continua

![Arquitectura CI/CD y coexistencia de SonarQube local y Cloud](./evidencias/ci-cd-architecture.png)

El proyecto utiliza dos flujos independientes:

- **GitHub Actions:** pipeline alojado que valida lint, pruebas con cobertura,
  análisis SonarQube Cloud en `main`, build Angular, Compose, build Docker y
  smoke test de `/login`. El análisis Cloud está configurado, pero requiere
  variables/secreto de GitHub y una primera ejecución para verificarse.
  Los runs 47579271233, 47580627707 y 47581742602 finalizaron correctamente
  antes de añadir el paso Cloud.
- **Jenkins + SonarQube Community local:** el `Jenkinsfile` conserva el scanner
  apuntando a `http://localhost:9000`. Las capturas compartidas muestran un
  análisis local con Quality Gate Passed, cobertura de 33,6 % y hallazgos
  abiertos. Las capturas no demuestran por sí mismas que el análisis se haya
  iniciado desde Jenkins.
- **SonarQube Cloud Free:** el workflow analiza `main` después de que el CI
  genera cobertura. Requiere importar el proyecto y configurar `SONAR_TOKEN`,
  `SONAR_ORGANIZATION` y `SONAR_PROJECT_KEY` en GitHub. Free no publica el
  Quality Gate Sonar de un PR antes de fusionarlo. La configuración Cloud usa
  argumentos propios y no reemplaza `sonar.host.url` de
  [sonar-project.properties](../sonar-project.properties).

La arquitectura funcional de dos capas (aplicación y relaciones entre
componentes) está en
[architecture-diagram.md](../.github/modernize/assessment/engines/facts/architecture-diagram.md).
La estrategia y los pasos de habilitación de Cloud están en
[24-ci-cd-strategy.md](./24-ci-cd-strategy.md).

La rama `entrega-integracion-continua` está 62 commits por delante de
`origin/main` y el diff abarca 173 archivos; se recomienda revisar un pull
request antes de integrarla. La fusión no se ha ejecutado.

# Conclusiones

La arquitectura de OVA Nequi se basa en:

- Angular Standalone.
- Ionic.
- Capacitor.
- Persistencia híbrida.
- Offline First.
- Seguridad local mediante PBKDF2.
- Despliegue Docker.
- Compatibilidad Android.

La solución cuenta con CI configurada en Jenkins y GitHub Actions, además de
sincronización de encuestas, simulaciones y certificados mediante Supabase
REST. el `Jenkinsfile` contiene un stage SonarQube local, pero debe confirmarse
con un build reciente. Las capturas prueban un análisis local aprobado. El
workflow Cloud está configurado, pero todavía no hay una ejecución Cloud
verificada.

La autenticación remota (Supabase Auth, A1) y la autorización por identidad
(`auth.uid() = user_id` con RLS) están implementadas y validadas en Integration
(28/12/2026). Permanecen pendientes: recuperación de contraseña (Fase 2), la
verificación del polling SCM/webhooks y CD (publicar la imagen en un registry y
desplegarla).