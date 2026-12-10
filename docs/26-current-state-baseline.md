# 26 - Línea Base Técnica Actual

## Propósito

Este documento es el punto de partida oficial para las siguientes fases de
desarrollo. Describe el estado verificado del proyecto al 14 de noviembre de
2026. El estado de CI/CD se complementa con la actualización del 5 de
diciembre de 2026; los resultados anteriores conservan sus fechas y no deben
interpretarse como una nueva ejecución.

## Actualización verificada — 9 de diciembre de 2026

El runner activo es Vitest 4 con Chrome mediante Playwright. `npm test`
ejecuta las pruebas y genera cobertura Istanbul en `coverage/app`, conservando
la ruta que consume SonarQube. La línea base histórica posterior conserva las
versiones y comandos que estaban vigentes en su fecha.

## Identidad del proyecto

- Nombre: OVA Nequi.
- Rama de trabajo utilizada: `feature/entrega-semana5-jenkins`.
- Tipo: aplicación educativa web, PWA y Android.
- Público principal: personas adultas mayores con discapacidad auditiva.
- Frontend: Angular 20 e Ionic 8.
- Runtime móvil: Capacitor 8.
- Lenguaje: TypeScript 5.9.
- Persistencia local: `localStorage` en Web y SQLite en Android.
- Persistencia sensible nativa: `@aparajita/capacitor-secure-storage` 8.0.1.
- Pruebas: Jasmine, Karma y Angular TestBed.
- Backend remoto: Supabase Free mediante API REST.

## Estado CI/CD actualizado — 5 de diciembre de 2026

- Jenkins tiene una pipeline CI configurada para checkout, lint, pruebas,
  cobertura, análisis SonarQube, build Angular y build Docker.
- Jenkins #8 confirmó checkout, lint, 17/17 pruebas, 44.85% de cobertura de
  statements, build Angular y build Docker. Esa ejecución es anterior a la
  incorporación de SonarQube y no valida el scanner.
- El `Jenkinsfile` configura polling SCM cada cinco minutos; su disparo
  automático aún debe comprobarse en un build posterior. El webhook de
  GitHub queda pendiente hasta disponer de una URL HTTPS accesible desde
  GitHub.
- El último build falló al buscar el scanner porque el `Jenkinsfile` usaba el
  nombre de la sección de Tools (`instalaciones de SonarQube Scanner`) en vez
  de su campo **Name** (`SonarScanner`). La referencia ya está corregida; se
  requiere otra ejecución para confirmar el análisis. Jenkins no espera el
  webhook de Quality Gate; el resultado es informativo.
- No hay publicación de imagen en un registry ni despliegue automatizado
  (CD). Son etapas separadas de la integración con GitHub.

## Estado funcional verificado

Las siguientes funciones fueron probadas en un teléfono Android con la APK
debug más reciente:

| Funcionalidad | Estado |
|---|---|
| Registro y redirección al login | Verificado |
| Login con contraseña hasheada | Verificado |
| Cierre de sesión | Verificado |
| Protección de rutas internas | Verificado |
| Progreso por usuario | Verificado |
| Persistencia después de reiniciar | Verificado |
| Certificado PDF | Verificado |
| Modo avión y estado “Sin conexión” | Verificado |
| Guardado local de encuesta offline | Verificado |
| Restauración del estado “En línea” | Verificado |
| Separación entre tres usuarios | Verificado: 100%, 17% y 0% |
| Sincronización online de encuesta | Verificado |
| Sincronización online de simulación | Verificado |
| Sincronización online de certificado | Verificado |
| Sincronización offline y reintento | Verificado |
| Prevención de registros duplicados | Verificado: un registro por envío |

El mensaje offline de la encuesta informa que los datos se guardaron
localmente y se enviarán al recuperar la conexión.

## Estado de accesibilidad e interfaz

La rama `feat/accessibility-ui-improvements` contiene una fase aislada de
mejoras que no modifica la rama estable remota. Se verificaron los siguientes
cambios:

- `lang="es"`, título descriptivo, `theme-color` y zoom permitido.
- Enlace “Saltar al contenido” y estructura semántica para el login.
- Etiquetas y estados requeridos para login, registro y configuración.
- Foco visible, contraste base, modo oscuro y escalas de texto globales.
- Soporte de `prefers-reduced-motion`.
- Alternativa de teclado para el reto de arrastrar y soltar de recibir pagos.

La página de login fue cargada desde el contenedor Docker actualizado y
respondió `HTTP 200`. El árbol de accesibilidad mostró un formulario nombrado,
campos de correo y contraseña etiquetados, botón “Iniciar sesión” y enlace de
registro.

El enlace `Saltar al contenido` apunta a `#main-content` y únicamente acelera
la navegación hacia el formulario o contenido principal. No valida credenciales,
no inicia sesión y no permite evadir la protección de rutas.

Las mejoras anteriores ya están publicadas en
`feature/entrega-semana3-docker`. Las correcciones de esta auditoría avanzada
están en el árbol de trabajo y requieren aprobación antes de publicarse. La
revisión visual en Android y la prueba con lector de pantalla real permanecen
como validaciones manuales adicionales; la aplicación ya fue verificada con
pruebas estructurales, de teclado, responsive y flujo E2E.

### Resultado de validación E2E de accesibilidad

El 14 de noviembre de 2026 se ejecutó en Docker un flujo E2E con datos
sintéticos. Se verificaron registro, login, redirección a `/home`, navegación
por las seis rutas principales, nombres accesibles en el árbol del navegador,
activación del enlace `Saltar al contenido` con teclado y vista móvil de
390 × 844 px sin desbordamiento horizontal.

La prueba con lector de pantalla real queda pendiente porque el entorno actual
no dispone de uno activo. Puede realizarse gratuitamente con Narrador de
Windows mediante `Win + Ctrl + Enter`. Las pruebas automatizadas, de teclado,
estructura semántica y responsive sí fueron ejecutadas.

La auditoría CLI de axe-core no pudo ejecutarse por incompatibilidad del driver
del entorno de validación (ChromeDriver 152 frente a Chrome 157). Como
alternativa, se ejecutó axe-core 4.10.2 directamente en el navegador integrado
después de limpiar el Service Worker. El resultado final fue cero violaciones
en los criterios auditados: contraste, nombres de controles, landmarks y
texto alternativo de imágenes. La limitación restante es la validación manual
con lector de pantalla real.

### Flujo funcional verificado

Se completó y revisó el flujo:

1. Crear una cuenta de prueba sintética.
2. Iniciar sesión con esa cuenta.
3. Navegar por módulos, progreso y configuración.
4. Verificar regreso al menú y permanencia de la sesión.

También se verificó el cierre de sesión y la protección de rutas: después de
cerrar sesión, acceder directamente a `/home` redirige al formulario de login.

El resultado debe quedar respaldado por tests, lint, build, smoke test Docker y
evidencia de navegación del navegador.

### Resultado de la prueba funcional del 14 de noviembre de 2026

Se ejecutó en Docker sobre `http://localhost:8080` usando únicamente datos de
prueba sintéticos:

| Paso | Resultado |
|---|---|
| Abrir registro | Correcto |
| Crear cuenta de prueba | Correcto |
| Redirección al login | Correcto |
| Iniciar sesión con la cuenta creada | Correcto |
| Abrir módulos | Correcto: `/modulos` |
| Abrir progreso | Correcto: `/progreso` |
| Abrir configuración | Correcto: `/configuracion` |
| Abrir certificados | Correcto: `/certificados` |
| Mantener la sesión durante la navegación | Correcto |
| Cerrar sesión | Correcto: redirige a `/login` |
| Intentar abrir `/home` sin sesión | Correcto: redirige a `/login` |

### Resultado de regresión posterior a la auditoría

| Verificación | Resultado |
|---|---|
| Tests unitarios | 17/17 exitosos |
| Lint | Correcto |
| Build de producción | Correcto, con advertencias CommonJS preexistentes |
| Docker Compose | Contenedores activos |
| `http://localhost:8080/login` | HTTP 200 |
| axe-core 4.10.2 en navegador integrado | 0 violaciones en los criterios auditados |
| Logs Nginx | Sin respuestas 504 |

El enlace `Saltar al contenido` fue verificado como navegación hacia
`#main-content`; no ejecuta autenticación ni permite acceder a rutas protegidas.
Durante la prueba se observaron advertencias de Ionicons y respuestas `504` de
recursos no críticos en el navegador; no bloquearon el registro, el login ni la
navegación validada y quedan como deuda técnica separada.

### Diagnóstico del 504

Se comparó el comportamiento del navegador con el servidor:

- Docker/Nginx respondió `HTTP 200` para `/`, `/login`, `manifest.webmanifest`
  y `ngsw.json`.
- Los logs del contenedor no registraron respuestas `504`.
- El navegador tenía activo `ngsw-worker.js` y varias cachés de Angular Service
  Worker de una versión anterior.
- Después de desregistrar el Service Worker, limpiar sus cachés y recargar,
  la aplicación volvió a cargar correctamente sin reproducir el `504`.

El diagnóstico es una caché PWA/Service Worker desactualizada o una solicitud
intermitente del navegador integrado, no un fallo del contenedor ni de las
rutas de la aplicación. La solución para desarrollo es hacer una recarga
forzada (`Ctrl+F5`) o, desde DevTools, ejecutar **Application > Service
Workers > Unregister** y **Storage > Clear site data**. En una publicación
real se debe esperar la actualización del Service Worker antes de evaluar una
nueva versión y conservar el protocolo HTTPS.

## Diagnóstico y registro de errores

La aplicación incorpora un sistema local y gratuito de diagnóstico en
[`LoggingService`](../src/app/services/logging.service.ts). Su objetivo es
conservar evidencia útil para corregir errores sin enviar datos de la
aplicación a terceros:

- Captura errores globales de Angular, del navegador y promesas rechazadas.
- Registra errores HTTP con método, URL, estado y duración mediante el
  interceptor [`logging.interceptor.ts`](../src/app/interceptors/logging.interceptor.ts).
- Registra fallos y recuperaciones de sincronización offline.
- Conserva como máximo 200 entradas en `localStorage`.
- Redacta claves que puedan contener contraseñas, tokens, secretos, API keys,
  autorizaciones o salts.
- Permite exportar un archivo JSON y limpiar los registros desde
  **Configuración > Diagnóstico de la aplicación**.

La exportación es manual y no implica costos de infraestructura. Para
diagnosticar un incidente se debe reproducir el problema, exportar el JSON y
revisar `level`, `source`, `message`, `route` y `details`, verificando que no
contenga credenciales antes de compartirlo.

Docker y Nginx envían sus registros al flujo estándar del contenedor y Docker
aplica rotación automática sin costo adicional mediante el controlador
`json-file`: cada contenedor conserva como máximo tres archivos de 10 MB
(aproximadamente 30 MB por contenedor). Esto evita que los logs ocupen el disco
indefinidamente. Se pueden consultar con:

```powershell
docker compose logs --tail=200 ova-nequi
docker compose logs --tail=200 nginx-helper
docker inspect --format='{{json .HostConfig.LogConfig}}' ova-nequi-app
```

La configuración se encuentra en [`docker-compose.yml`](../docker-compose.yml)
y el servidor principal escribe el acceso en `stdout` y los errores en
`stderr` mediante [`nginx.conf`](../nginx.conf). Los registros se conservan
localmente en el equipo donde se ejecuta Docker; no se envían a servicios
externos.

## Persistencia y aislamiento

`StorageService` es la fachada única de persistencia:

1. En Web usa `window.localStorage`.
2. En Android usa SQLite para datos funcionales.
3. En Android/iOS usa Keychain/Keystore mediante
   `@aparajita/capacitor-secure-storage` para `login`, perfiles y claves
   sensibles.
4. Migra una clave sensible antigua desde SQLite al almacenamiento seguro
   cuando se lee por primera vez.
5. Mantiene claves de progreso, encuesta, simulación, certificado y lecciones
   separadas por correo electrónico.

La contraseña no se almacena como mecanismo principal. El perfil guarda
`passwordHash` y `salt`, calculados con PBKDF2 y SHA-256 mediante Web Crypto.
La sesión local contiene un token aleatorio y expiración de 24 horas.

## Offline First y cola

Las encuestas, simulaciones y certificados se guardan primero localmente.
Cuando no existe conectividad se agregan a `pendingSyncQueue`. Cada elemento
incluye:

```typescript
{
  id: string;
  userEmail: string;
  type: 'survey' | 'simulation' | 'certificate';
  data: object;
  timestamp: number;
}
```

Al recuperar la red solo se procesa la cola del usuario activo. Los elementos
de otras cuentas se conservan. Si el servidor falla, el elemento permanece
pendiente y se reintenta posteriormente.

`NetworkService` combina eventos Web y el plugin nativo
`@capacitor/network` 8.0.1. Esto permite reflejar correctamente el modo avión
en Android.

## Sincronización remota vigente

El proyecto Supabase gratuito está creado, las tablas están desplegadas y la
sincronización está activa en ambos entornos:

```typescript
apiUrl: 'https://TU_PROYECTO.supabase.co/rest/v1';
apiKey: 'CLAVE_PUBLICA_ANON';
remoteSyncEnabled: true;
```

La URL real configurada en el proyecto es:

```text
https://izbihbzxspyepwqaemyq.supabase.co/rest/v1
```

La aplicación conserva el comportamiento local cuando no hay red y reintenta
la sincronización mediante `pendingSyncQueue` al recuperar conectividad.

El API REST utiliza:

```text
POST {apiUrl}/surveys
POST {apiUrl}/simulations
POST {apiUrl}/certificates
```

La URL debe terminar en `/rest/v1`. La clave permitida en la app es únicamente
la clave pública `anon`; nunca se debe incluir `service_role`.

El esquema está en [`supabase/schema.sql`](../supabase/schema.sql). Incluye los
permisos `INSERT` para los roles `anon` y `authenticated`, además de RLS para
los tres recursos. Esta configuración permite la demostración actual, pero
`user_email` todavía proviene del cliente y no es una identidad autorizada.
La autenticación remota, políticas por usuario, recuperación de contraseña,
idempotencia persistente y tokens de servidor son fases posteriores.

### Protección contra duplicados

La duplicación se corrigió en dos niveles:

1. Las páginas de simulaciones, encuestas y certificados deshabilitan el botón
   mientras la operación está en curso.
2. `StorageService` impide guardados concurrentes por tipo y serializa
   `flushPendingSyncQueue()`, evitando que dos eventos de conectividad envíen el
   mismo elemento simultáneamente.

La corrección evita nuevos duplicados por interacción repetida. Los registros
duplicados creados antes de esta corrección deben limpiarse manualmente en
Supabase si se desea conservar una sola fila histórica.

## Configuración y artefactos

- Entorno de desarrollo: [`src/environments/environment.ts`](../src/environments/environment.ts).
- Entorno de producción: [`src/environments/environment.prod.ts`](../src/environments/environment.prod.ts).
- Configuración PWA: [`ngsw-config.json`](../ngsw-config.json).
- Configuración Android local: `android/local.properties` (ignorada por Git).
- APK debug verificada:
  `android/app/build/outputs/apk/debug/app-debug.apk`.

No se deben comprometer claves de Supabase ni `android/local.properties`.

## Validación reproducible

Desde la raíz del proyecto:

```powershell
npm install
npm test -- --watch=false --browsers=ChromeHeadless
npm run lint
npm run build
npx cap sync android
Set-Location android
.\gradlew.bat assembleDebug --no-daemon
```

Resultado de la validación del 14 de noviembre de 2026 (histórico):

- Tests: 14/14 exitosos.
- Lint: correcto.
- Build web: correcto.
- Sync Android: correcto.
- Build Android debug: `BUILD SUCCESSFUL`.
- Imagen Docker: construida correctamente.
- Contenedor Docker Compose: operativo.
- Smoke test HTTP: `http://localhost:8080` respondió `HTTP 200`.

El build web todavía muestra advertencias de dependencias CommonJS de
`canvg`, `core-js`, `raf`, `rgbcolor` y `html2canvas`; no impiden compilar,
pero deben tratarse como deuda técnica separada.

## Límites actuales

1. No existe autenticación remota.
2. La autenticación remota y la autorización por identidad aún no están
   implementadas.
3. La APK es debug y no está firmada para distribución.
4. El API actual acepta `user_email` como dato enviado por el cliente; esto no
   debe considerarse control de autorización para producción.
5. La PWA tiene artefactos generados y debe validarse en un servidor HTTPS real.
6. El backend debe diseñar idempotencia persistente y autorización antes de
   un uso multiusuario real.
7. No existe contenido 3D integrado. La integración con Blender queda
   documentada como iniciativa futura y no forma parte del comportamiento
   actual.

## Orden recomendado para continuar

1. Mantener el proyecto Supabase Free y revisar su uso mensual.
2. Añadir autenticación remota y autorización basada en identidad.
3. Diseñar idempotencia persistente para reintentos y recuperación de fallos.
4. Validar la PWA en HTTPS real y añadir pruebas E2E.
5. Preparar firma release y distribución únicamente si el proyecto lo requiere.
6. Evaluar un modelo 3D educativo piloto después de completar las pruebas
   integrales y la preparación release.

## Iniciativa futura: contenido 3D

Se considera viable incorporar modelos creados en Blender mediante archivos
`.glb` o `.gltf` y un visor basado en Three.js o Babylon.js. Esta iniciativa
no está implementada, no cambia el funcionamiento actual y no debe bloquear
las fases de autenticación, pruebas, PWA, CI/CD o Android release.

La implementación futura debe usar carga diferida, modelos optimizados para
móvil y una alternativa textual/2D equivalente. Blender y las librerías
recomendadas no requieren costo financiero obligatorio; sí podrían existir
costos opcionales por modelos comerciales, diseño externo, CDN o almacenamiento
adicional. Antes de adoptarla deben medirse tamaño, memoria, batería,
rendimiento, accesibilidad y funcionamiento offline.
