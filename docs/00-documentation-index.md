# 00 - Documentation Index



# OVA Nequi Documentation Index

> **Línea base vigente:** consultar primero
> [`26-current-state-baseline.md`](./26-current-state-baseline.md). Este
> documento consolida las verificaciones funcionales realizadas el 14 de
> noviembre de 2026 y la actualización de CI del 5 de diciembre de 2026.
> **Última actualización general: 19 de diciembre de 2026** (ciclo
> Capacitor 9 / Ionic 9, cadena Integration → Laboratory → main desplegada
> en `43c18b7`): ver [`19-change-history.md`](./19-change-history.md),
> [`24-ci-cd-strategy.md`](./24-ci-cd-strategy.md) y
> [`26-current-state-baseline.md`](./26-current-state-baseline.md).
> Los informes fechados conservan su fotografía histórica; para el estado
> vigente, prevalecen esta línea base y los documentos técnicos actualizados.



## Introducción



Este documento constituye el índice maestro de la documentación del proyecto OVA Nequi.



Su propósito es servir como punto único de entrada para cualquier persona que necesite:



- Comprender el proyecto.

- Mantener el sistema.

- Implementar nuevas funcionalidades.

- Corregir errores.

- Desplegar la aplicación.

- Actualizar dependencias.

- Planificar futuras versiones.



Toda la documentación oficial debe mantenerse actualizada y alineada con este índice.



---

# Documento de Estado Vigente

## 26 - Línea Base Técnica Actual

```text

docs/26-current-state-baseline.md

```

Incluye:

- Estado funcional verificado en Android.
- Persistencia, seguridad y aislamiento por usuario.
- Cola offline y conectividad nativa.
- Integración Supabase Free configurada, validada y con operación offline.
- Comandos reproducibles.
- Límites actuales y orden recomendado de trabajo.

---



# Visión General



## Documentación de Negocio



### 01 - Executive Summary



```text

docs/01-executive-summary.md

```



Resumen ejecutivo del proyecto.



Incluye:



- Objetivos.

- Alcance.

- Estado actual.

- Tecnologías.



---



### 02 - Business Context



```text

docs/02-business-context.md

```



Contexto del proyecto.



Incluye:



- Problema identificado.

- Público objetivo.

- Inclusión digital.

- Personas adultas mayores con discapacidad auditiva.

- Beneficios esperados.



---



### 03 - Functional Requirements



```text

docs/03-functional-requirements.md

```



Catálogo de requisitos funcionales.



Incluye:



- RF01 a RF20.

- Estado de implementación.

- Accesibilidad.

- Persistencia.

- Seguridad.



---



# Arquitectura



### 04 - System Architecture



```text

docs/04-system-architecture.md

```



Arquitectura global del sistema.



Incluye:



- Capas.

- Componentes.

- Android.

- Docker.

- Persistencia.

- Seguridad.



---



### 05 - Repository Inventory



```text

docs/05-repository-inventory.md

```



Inventario completo de carpetas y archivos.



---



### 06 - Frontend Architecture



```text

docs/06-frontend-architecture.md

```



Arquitectura Angular + Ionic.



Incluye:



- Routing.

- Componentes.

- Diseño visual.

- Responsive.



---



### 07 - Services Architecture



```text

docs/07-services-architecture.md

```



Arquitectura de servicios.



Incluye:



- StorageService.

- DatabaseService.

- NetworkService.

- ApiService.



---



# Persistencia



### 08 - Storage and Database



```text

docs/08-storage-and-database.md

```



Persistencia global del sistema.



Incluye:



- SQLite.

- LocalStorage.

- Configuración.

- Usuarios.

- Offline Queue.



---



### 09 - Offline First Strategy



```text

docs/09-offline-first-strategy.md

```



Arquitectura Offline First.



Incluye:



- pendingSyncQueue.

- Reconexión.

- Sincronización.

- Riesgos.



---



# Seguridad



### 10 - Security Architecture



```text

docs/10-security-architecture.md

```



Arquitectura de seguridad.



Incluye:



- PBKDF2.

- SHA-256.

- Salt.

- Login.

- Sesiones.



---



# Funcionalidad



### 11 - Modules Detailed



```text

docs/11-modules-detailed.md

```



Documentación funcional de:



- Login.

- Registro.

- Configuración.

- Enviar Dinero.

- Recibir Pagos.

- Pagar Servicios.

- Simulación.

- Encuesta.

- Progreso.

- Certificados.



---



### 12 - User Flows



```text

docs/12-user-flows.md

```



Flujos completos de usuario.



Incluye:



- Registro.

- Login.

- Progreso.

- Certificados.

- Offline.



---



# Plataforma



### 13 - PWA Architecture



```text

docs/13-pwa-architecture.md

```



Arquitectura PWA.



Incluye:



- Service Worker.

- Manifest.

- NGSW.

- Estado actual.



---



### 14 - Android Platform



```text

docs/14-android-platform.md

```



Arquitectura Android.



Incluye:



- Capacitor.

- Gradle.

- Android SDK.

- Persistencia móvil.



---



### 15 - Docker Deployment



```text

docs/15-docker-deployment.md

```



Infraestructura Docker.



Incluye:



- Dockerfile.

- Docker Compose.

- Nginx.

- Publicación.



---



# Calidad



### 16 - Testing Strategy



```text

docs/16-testing-strategy.md

```



Estrategia de pruebas.



Incluye:



- Vitest.

- Cobertura Istanbul.

- Cobertura.

- Roadmap Testing.



---



### 17 - Known Issues and Technical Debt



```text

docs/17-known-issues-and-tech-debt.md

```



Inventario oficial de:



- Bugs.

- Riesgos.

- Pendientes.

- Deuda técnica.



---



# Planeación



### 18 - Roadmap



```text

docs/18-roadmap.md

```



Plan de evolución futura.



---



### 19 - Change History



```text

docs/19-change-history.md

```



Historial de cambios del proyecto.



---



# Desarrollo



### 20 - Development Guide



```text

docs/20-development-guide.md

```



Guía para desarrolladores.



---



### 21 - API Reference



```text

docs/21-api-reference.md

```



Referencia de integración API.



---



### 22 - Storage Reference



```text

docs/22-storage-reference.md

```



Diccionario oficial de persistencia.



---



### 23 - Maintenance Guide



```text

docs/23-maintenance-guide.md

```



Guía de mantenimiento.



---



### 24 - CI/CD Strategy



```text

docs/24-ci-cd-strategy.md

```



Estado de CI con GitHub Actions/SonarQube y pendientes de webhook, registry y despliegue.

---

### 27 - Informe de integración de CI y entrega académica

```text
docs/27-ci-platform-integration-report.md
docs/27-ci-platform-integration-report.docx
```

Consolida resultados de GitHub Actions y SonarQube local, la coexistencia
propuesta con SonarQube Cloud, diagnóstico, evidencias, responsabilidad
individual y guía de sustentación. La integración Cloud y la promoción a
`main` permanecen pendientes.

### 28 - Checklist de entrega final

```text
docs/28-entrega-checklist.xlsx
```

Checklist detallado de requisitos, estado, prioridad, responsables, evidencia
por capturar y pasos reproducibles para GitHub Actions, Jenkins, SonarQube,
SonarQube Cloud, pull request y video.

### 29 - Limitación temporal: base de datos Supabase compartida

```text

docs/29-temporary-shared-supabase-database.md

```

Registra que `Integration`, `Laboratory` y `main` compartieron el mismo
proyecto Supabase durante la etapa académica, las reglas de prueba que
protegieron los datos existentes y la condición para separar los ambientes.
Fue sustituida el 22 de diciembre de 2026 por
[31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md).

### 30 - Migración a signals + zoneless

```text

docs/30-signals-zoneless-migration.md

```

Registro paso a paso de la migración de toda la app a signals y a detección de
cambios zoneless, con las pruebas y el coverage de cada paso.

### 31 - Base de datos Supabase por ambiente

```text

docs/31-per-environment-supabase.md

```

Mapeo de cada ambiente a su proyecto Supabase y cómo se inyecta la
configuración en el build (Docker/GitHub Actions y APK/GitHub Actions) a partir de
`supabase/environments.json`.

### 32 - Almacenamiento local y puertos por ambiente

```text

docs/32-storage-and-ports-per-environment.md

```

Separa SQLite, SecureStorage, localStorage e IndexedDB por ambiente con el
mismo `OVA_ENVIRONMENT`, y asigna un puerto local a cada contenedor (8080
`main`, 8082 `Integration`, 8083 `Laboratory`) manteniendo un solo ambiente
encendido a la vez.

### 33 - Prueba E2E del curso (navegador visible y APK Android)

```text

docs/33-e2e-web-smoke.md

```

Prueba de extremo a extremo contra la aplicación desplegada: recorre el curso
completo en Chrome visible, valida el almacenamiento local por ambiente,
muestra los logs de la aplicación y verifica las escrituras en Supabase.
Incluye el resumen del E2E de la APK, que comparte los mismos 44 checks (40 pasos originales + 4 A1: JWT/`user_id`/RLS/P8).

### 34 - applicationId por ambiente (flavors de Android)

```text

docs/34-android-application-id.md

```

Define un applicationId distinto por ambiente para que las APK coexistan en el
dispositivo con datos aislados, y documenta el flavor que compila el workflow de
APK según la rama.

### 35 - Prueba E2E de la APK Android

```text

docs/35-e2e-apk-smoke.md

```

Detalle completo del E2E sobre la APK debug instalada (teléfono físico o emulador):
conexión CDP a la WebView, lectura de SQLite y Secure Storage con los plugins de
la app, PDF con el selector nativo de documentos, exportación de logs con
Filesystem, lanzador supervisado `scripts/run-e2e-apk.ps1`, variables de entorno,
criterio de `RESULTADO: OK`, evidencias, corridas validadas (40/40 históricas; 44/44 con A1 en TECNO KN8 y emulador) y
hallazgos pendientes de decisión.

### 36 - A1 (Supabase Auth): pendientes y próximos pasos

```text

docs/36-pendientes-a1.md

```

Lista detallada de pendientes para retomar A1 en otra rama temporal: validación
de los checks nuevos tras desplegar en Integration, limpieza manual de datos de
prueba, promoción a Laboratory/main (G5), cobertura E2E aún no automatizada y
decisiones vigentes (Confirm email ON, contraseña E2E).

### Evidencias SonarQube local

```text
docs/evidencias/sonarqube/
```

Capturas compartidas del Overview, Quality Gate, métricas e issues abiertos.

---

# Auditoría



### 25 - Audit Report



```text

docs/25-audit-report.md

```



Resultado de la auditoría completa del proyecto.



---



# Documentación Histórica



## Implementation Gap Report



```text

docs/implementation-gap-report.md

```



Evaluación histórica de brechas de implementación.



---



## Testing Instructions



```text

docs/testing-instructions.md

```



Instrucciones históricas de pruebas.



---



# Orden Recomendado de Lectura



## Para entender el proyecto



1. Executive Summary

2. Business Context

3. Functional Requirements

4. System Architecture



---



## Para desarrollar



1. Repository Inventory

2. Frontend Architecture

3. Services Architecture

4. Storage Reference

5. Development Guide



---



## Para despliegue



1. Android Platform

2. Docker Deployment

3. PWA Architecture



---



## Para mantenimiento



1. Known Issues and Technical Debt

2. Roadmap

3. Audit Report



---



# Estado de la Documentación



## Cobertura Actual



✅ Negocio



✅ Requisitos



✅ Arquitectura



✅ Frontend



✅ Persistencia



✅ Seguridad



✅ Android



✅ Docker



✅ Testing



✅ Roadmap



✅ Auditoría



---



# Conclusión



Este índice constituye el punto central de navegación documental del proyecto OVA Nequi.



Antes de realizar cualquier modificación significativa se recomienda consultar los documentos asociados a la funcionalidad que será afectada.
