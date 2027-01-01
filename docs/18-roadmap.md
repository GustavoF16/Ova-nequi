# 18 - Roadmap



# Roadmap de Evolución

> **Revisión:** 5 de diciembre de 2026. Las fases históricas descritas más
> abajo no deben interpretarse como pendientes actuales sin consultar
> [`26-current-state-baseline.md`](./26-current-state-baseline.md). Las fases
> completadas incluyen estabilización, aislamiento por usuario, cola offline,
> PWA, seguridad nativa, validación Android y configuración inicial de CI.
> GitHub Actions/SonarQube son el CI vigente (runner self-hosted
> `ubuntu-katana`): `ci.yml`, `android-apk.yml`, `deploy.yml` y
> `sonar-local.yml`, con Sonar local en 3 ramas y Cloud en `main`. Jenkins fue
> retirado el 31/12/2026 (`Jenkinsfile` archivado en `legacy/`). La publicación
> de imagen sigue como CD pendiente. Las menciones antiguas de
> `serviceWorker=false` describen una auditoría histórica y han sido superadas
> por la configuración actual.

> **Revisión 14 de diciembre de 2026:** el despliegue local de Integration ya
> se validó de extremo a extremo en el build #4 (SUCCESS), con SonarQube
> encendido y apagado automático y `main` detenido. Próximos pasos:
> 1. (Hecho) El trabajo `OVA-Nequi-Laboratory` existe y está validado (build #1).
> 2. (Hecho) Angular 22 con 0 vulnerabilidades de npm, promovido a producción (build #24).
> 3. Actualizar las ramas locales atrasadas con `git pull --ff-only`.
> 4. (Hecho) El `Jenkinsfile` nuevo ya está en `Laboratory` y `main`.
> 5. Evaluar convertir el Quality Gate en bloqueante cuando haya una línea
>    base alcanzable.
> 6. Migrar `ChangeDetectionStrategy.Eager` a OnPush: diferido con
>    justificación; requiere validación página por página.
> Ver [`26-current-state-baseline.md`](./26-current-state-baseline.md).

> **Revisión 19 de diciembre de 2026:** la cadena completa
> Integration → Laboratory → main se promovió con PRs manuales y producción
> quedó en `43c18b7` (builds #37, #5 y #26, todos `SUCCESS`; 188 pruebas,
> cobertura 90.93 %, `npm audit` 0). Migraciones completadas: **Capacitor 9**
> (SDK 37, AGP 9.4.1, Gradle 9.8.2), **Ionic 9** (`ionic.imports.ts` sin
> `IonicModule`), logs con versión/rama/commit y eco de depuración opcional.
> Quality Gate informativo con el gate «OVA Nequi - Código completo».
> Próximos pasos:
> 1. (Hecho) Cadena de tres ambientes validada de extremo a extremo.
> 2. (Hecho) Capacitor 9 e Ionic 9 en producción, validados en web y APK.
> 3. (Hecho) Cabecera de log con commit real en web y APK; 50 000 entradas.
> 4. Mantener actualizadas las ramas locales con `git pull --ff-only`.
> 5. Evaluar convertir el Quality Gate en bloqueante cuando haya una línea
>    base alcanzable.
> 6. (Hecho) OnPush es el default de Angular 22; las 3 suscripciones a
>    `online$` sin `markForCheck()` se corrigieron con pruebas en
>    `fix/onpush-mark-for-check`.
> 7. (Hecho en rama) Migración a signals + zoneless implementada en
>    `chore/signals-zoneless` (sin zone.js); pendiente la validación manual
>    y su promoción.
> 8. Actualizar ESLint 10, Vitest 5, TypeScript 7 y zone.js 0.16 cuando el
>    ecosistema de Angular lo permita.
> 9. Firma release de la APK y publicación (Fase 7) siguen pendientes.
> Ver [`26-current-state-baseline.md`](./26-current-state-baseline.md).

## Fase de sincronización remota completada

La integración inicial con Supabase Free ya fue activada y validada:

1. Proyecto creado y esquema ejecutado.
2. URL y clave pública `anon` configuradas.
3. `remoteSyncEnabled` activo.
4. Sincronización online y reintentos offline probados.
5. Duplicados por doble envío corregidos y validados.

La autenticación remota (A1, Supabase Auth), la idempotencia persistente y las
pruebas E2E web/APK ya están implementadas y validadas en Integration
(28/12/2026: G2 aplicado, C1 en dos etapas, E2E web + teléfono + emulador
44/44). La recuperación de contraseña (Fase 2) y la publicación release son
fases posteriores.



## Introducción



Este documento describe la evolución planificada de OVA Nequi.



El roadmap fue construido a partir de:



- Auditoría completa del proyecto.

- Estado actual del repositorio.

- Deuda técnica identificada.

- Funcionalidades pendientes.

- Recomendaciones de arquitectura.



Su propósito es proporcionar una guía clara para la evolución futura de la aplicación.



---



# Estado Actual



## Nivel de Madurez



Actualmente OVA Nequi dispone de:



✅ Frontend completo.



✅ Módulos educativos completos.



✅ Seguridad básica implementada.



✅ Persistencia híbrida.



✅ Android funcional.



✅ Docker funcional.



✅ Certificados PDF.



✅ Arquitectura Offline First.



✅ Gestión de progreso académico.



---



# Visión Futura



La visión de largo plazo contempla una plataforma educativa financiera capaz de:



- Operar en web.

- Operar en Android.

- Operar como PWA completa.

- Sincronizar información con backend central.

- Gestionar usuarios remotos.

- Utilizar almacenamiento seguro.

- Integrarse con CI/CD.



---



# Fase 1



## Estabilización



### Estado



Pendiente.



### Prioridad



Muy Alta.



---



# Objetivos



Corregir inconsistencias detectadas durante la auditoría.



---



## Actividad 1



### Corregir navegación Home



Validar:



```text

Configuración

```



Actualmente aparenta apuntar a:



```text

/encuestas

```



Debe validar:



```text

/configuracion

```



---



## Actividad 2



### Revisar PWA



Actualmente existe:



```text

manifest.webmanifest

Service Worker

ngsw-config

```



pero:



```text

serviceWorker=false

```



en producción.



---



## Actividad 3



### Validar UI Android



Confirmar:



- Inputs.

- Certificados.

- Simulaciones.

- Configuración.



---



# Resultado Esperado



Arquitectura consistente.



---



# Fase 2



## Seguridad



### Estado



Pendiente.



### Prioridad



Muy Alta.



---



# Objetivos



Fortalecer protección de credenciales.



---



## Actividad 1



### Secure Storage



Implementar:



```text

Android Keystore

iOS Keychain

```



---



### Opciones



- Capacitor Secure Storage.

- Cordova Secure Storage Echo.

- Plugin equivalente compatible con Capacitor.



---



## Actividad 2



### Confirmación Contraseña



Añadir:



```text

Confirm Password

```



durante registro.



---



## Actividad 3



### Cambio Contraseña



Agregar módulo.



---



## Actividad 4



### Recuperación Contraseña



Diseñar flujo.



---



# Resultado Esperado



Protección avanzada de usuarios.



---



# Fase 3



## Backend



### Estado



Pendiente.



### Prioridad



Muy Alta.



---



# Objetivos



Migrar de autenticación local hacia autenticación centralizada.



---



## Opciones Tecnológicas



### Node.js



```text

Express

NestJS

```



---



### Java



```text

Spring Boot

```



---



### Backend Serverless



```text

Firebase

Supabase

```



---



# Endpoints Propuestos



## Autenticación



```text

/auth/register

/auth/login

/auth/logout

/auth/refresh

```



---



## Encuestas



```text

/survey

```



---



## Simulaciones



```text

/simulation

```



---



## Certificados



```text

/certificate

```



---



## Progreso



```text

/progress

```



---



# Resultado Esperado



Datos centralizados.



---



# Fase 4



## Offline First Avanzado



### Estado



Parcial.



### Prioridad



Alta.



---



# Objetivos



Robustecer sincronización.



---



## Actividad 1



### Reintentos Automáticos



Implementar:



```text

Retry

Backoff

Reintentos programados

```



---



## Actividad 2



### Resolución de Conflictos



Implementar:



```text

Versionado

Timestamps

Detección duplicados

```



---



## Actividad 3



### Métricas



Monitorear:



```text

Pending Queue

```



---



# Resultado Esperado



Sincronización robusta.



---



# Fase 5



## Testing



### Estado



Parcial.



### Prioridad



Alta.



---



# Objetivos



Aumentar confiabilidad.



---



## Unit Testing



Cubrir:



```text

StorageService

DatabaseService

NetworkService

ApiService

```



---



## Functional Testing



Cubrir:



```text

Login

Registro

Progreso

Certificados

```



---



## End To End



Herramientas sugeridas:



```text

Playwright

Cypress

```



---



# Resultado Esperado



Cobertura superior al 80%.



---



# Fase 6



## CI/CD



### Estado



No implementado.



### Prioridad



Media.



---



# Objetivos



Automatizar calidad y despliegue.



---



## Jenkins (histórico)

Retirado el 31/12/2026; su lógica quedó reemplazada por GitHub Actions:

```text

legacy/Jenkinsfile  (historial de 113 builds en ~/Documents/Jenkins)

```



---



## Pipeline Propuesto



```text

Git

&#x20;│

&#x20;▼

GitHub Actions

&#x20;│

&#x20;├── npm install

&#x20;├── lint

&#x20;├── test

&#x20;├── build

&#x20;├── docker build

&#x20;└── deploy

```



---



## SonarQube



Integrar análisis:



```text

Bugs

Code Smells

Coverage

Security

```



---



# Resultado Esperado



Integración Continua completa.



---



# Iniciativa futura: contenido 3D educativo

## Contenido 3D educativo

### Estado

Propuesta futura. No implementado.

### Prioridad

Baja-media, posterior a la estabilización, las pruebas integrales y la
preparación de la versión release.

### Objetivo

Incorporar modelos tridimensionales creados en Blender para hacer más
interactivas las explicaciones de enviar dinero, recibir pagos, pagar servicios
y otros módulos educativos, sin convertir el contenido 3D en un requisito para
comprender la lección.

### Enfoque técnico recomendado

- Crear modelos propios en Blender y exportarlos en formato `.glb` o `.gltf`.
- Optimizar polígonos, texturas y animaciones para dispositivos móviles.
- Integrar un visor mediante Three.js o Babylon.js.
- Cargar los modelos bajo demanda desde los assets de la aplicación.
- Mantener compatibilidad con Web, PWA, Docker y Android/Capacitor.
- Mantener una alternativa textual, estática o 2D para accesibilidad y bajo
  rendimiento.
- Mantener disponibles offline los modelos de las lecciones descargadas.

### Actividades

1. Definir el objetivo pedagógico de un modelo piloto.
2. Crear y optimizar un modelo de baja complejidad en Blender.
3. Integrar un visor aislado en un módulo educativo.
4. Implementar rotación, zoom, reinicio y etiquetas accesibles.
5. Añadir descripción textual y alternativa 2D.
6. Aplicar carga diferida para no aumentar el tiempo de inicio.
7. Medir tamaño, memoria, batería y rendimiento en Android y navegador.
8. Validar modo offline, responsive, teclado y lector de pantalla.
9. Documentar licencias, formatos, tamaños máximos y actualización.
10. Ejecutar tests, lint, build y E2E antes de ampliar la iniciativa.

### Costos e impacto

Blender, Three.js y Babylon.js son alternativas gratuitas. No se prevé un
costo obligatorio si los modelos son propios y se distribuyen con la
aplicación existente. Podrían aparecer costos opcionales por modelos
comerciales, diseñadores externos, CDN, almacenamiento adicional o servicios
de realidad aumentada.

El impacto esperado es principalmente técnico: mayor tamaño de la aplicación,
consumo de memoria y GPU, mayor consumo de batería y necesidad de pruebas
adicionales. La iniciativa debe comenzar con un único modelo piloto y
continuar solo si el rendimiento y la accesibilidad son aceptables.

### Resultado esperado

Contenido 3D educativo opcional, optimizado, accesible, compatible con Offline
First y sin degradar los módulos existentes.

---

# Fase 7



## Android Productivo



### Estado



Pendiente.



### Prioridad



Media.



---



## Actividad 1



Cambiar:



```text

io.github.gustavof16.ovanequi

```



por identificador definitivo.



---



## Actividad 2



Preparar firma APK.



---



## Actividad 3



Optimizar recursos Android.



---



## Actividad 4



Publicación Play Store.



---



# Resultado Esperado



Aplicación lista para distribución.



---



# Fase 8



## PWA Completa



### Estado



Parcial.



### Prioridad



Media.



---



# Objetivos



Convertir OVA Nequi en PWA funcional.



---



## Actividades



### Activar Service Worker



### Personalizar Manifest



### Verificar instalación



### Optimizar caches



---



# Resultado Esperado



Instalable desde navegador.



---



# Prioridades Globales



## Prioridad 1



Backend.



Secure Storage.



---



## Prioridad 2



Testing.



Offline avanzado.



---



## Prioridad 3



CI/CD.



SonarQube.



---



## Prioridad 4



PWA.



Play Store.



---



# Visión Final



La evolución esperada de OVA Nequi es pasar de una plataforma educativa local y offline a una solución educativa financiera completa con:



- Backend.

- Sincronización centralizada.

- Seguridad avanzada.

- CI/CD.

- PWA.

- Android productivo.

- Observabilidad.

- Alta mantenibilidad.



---



# Conclusión



OVA Nequi posee una base técnica sólida.



La arquitectura actual fue diseñada correctamente para permitir crecimiento progresivo sin necesidad de rediseños radicales, facilitando la incorporación futura de backend, seguridad avanzada y despliegues empresariales.
