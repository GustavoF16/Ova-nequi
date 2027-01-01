# 16 - Testing Strategy

> **Estado (31 de diciembre de 2026):** la suite activa tiene **507
> pruebas** (375 de la app Angular en 29 archivos + 132 de scripts en 9
> archivos) ejecutadas con Vitest, con cobertura de la app: líneas
> **93.95 %**, sentencias **92.26 %**, ramas **86.36 %** y funciones
> **82.55 %** (mínimo exigido: 90 % de líneas y sentencias) y lint limpio.
> Se ejecuta en Ubuntu 26.04 (Node 24) desde GitHub Actions (`ci.yml`:
> lint, pruebas, build y smoke Docker) y en local con `npm test`.
> Desde la rama `chore/signals-zoneless` la aplicación corre sin zone.js
> (zoneless), con refresco de vista basado en signals.
> E2E web y E2E de la APK implementados (ver docs/33 y docs/35); las cifras
> históricas de este documento conservan su fecha.

# Estrategia de Pruebas



## Introducción



Este documento describe la estrategia actual de pruebas de OVA Nequi.



Incluye:



- Frameworks utilizados.

- Cobertura existente.

- Casos de prueba.

- Limitaciones actuales.

- Plan futuro de calidad.



---



# Objetivos



Las pruebas buscan garantizar:



- Estabilidad.

- Correcto funcionamiento.

- Integridad del progreso.

- Integridad de usuarios.

- Persistencia correcta.

- Compatibilidad Android.

- Correcto funcionamiento Offline First.



---



# Tecnologías de Testing



## Vitest

Framework principal de pruebas unitarias. Las suites se encuentran en
`src/app/**/*.spec.ts`.



Uso:



```text

Ejecución y aserciones

```



---



## Playwright

Vitest ejecuta las pruebas en Chrome real mediante Playwright.



Responsabilidades:



```text

Navegador Chromium
Modo headless
Automatización

```



---



## Angular TestBed



Responsabilidades:



```text

Creación de Componentes

Mocks

Testing Angular

```



---



# Configuración



## Archivo Principal



```text
vitest.config.ts
```



---



## Frameworks



```text

Vitest
Angular TestBed

```



---



## Navegador de Pruebas



Actual:



```text

Chrome real a través de Playwright

```



---



## Cobertura



Se generan:



```text

HTML Reports

Text Summary

```



Salida:



```text

coverage/app

```



---



# Bootstrap de Testing



Archivo:



```text

src/test.ts

```



---



## Inicialización

---

# Validación de accesibilidad

La fase de accesibilidad se valida junto con las pruebas funcionales y de
compilación. Los criterios incorporados son:

- Documento HTML con idioma español (`lang="es"`), título descriptivo y
  viewport que permite ampliar el contenido.
- Enlace de salto al contenido principal y regiones semánticas en las pantallas
  principales.
- Campos de login y registro con etiquetas, `required`, `aria-required` y
  valores `autocomplete` apropiados.
- Foco visible consistente para teclado y objetivos táctiles de tamaño
  suficiente.
- Alternativa de teclado para el reto de arrastrar y soltar.
- Preferencia de tamaño de texto, modo oscuro y reducción de movimiento.

La verificación manual en navegador debe comprobar:

1. Recorrido completo con `Tab`, `Shift+Tab`, `Enter` y `Espacio`.
2. Zoom del navegador sin pérdida de contenido ni desplazamiento horizontal
   innecesario.
3. Contraste y legibilidad en modo claro, modo oscuro y tamaños de texto
   disponibles.
4. Mensajes de error y éxito comprensibles sin depender únicamente del color.

Resultado de la fase actual:

- Tests unitarios: 17/17 exitosos, incluidos los tests del sistema de logging.
- Lint: correcto.
- Build de producción: correcto.
- Contenedor Docker: `HTTP 200`.
- Revisión de la página de login en navegador: estructura semántica y nombres
  accesibles verificados.
- Docker Compose reconstruido y validado con `/`, `/login`, `manifest.webmanifest`
  y `ngsw.json` respondiendo HTTP 200.
- Rotación de logs verificada en ambos contenedores con `json-file`, `max-size`
  de 10 MB y `max-file` de 3.

### Validación de Fase 4 — 14 de noviembre de 2026

Se ejecutó una validación E2E en el navegador integrado contra Docker:

- Creación de cuenta sintética y confirmación del mensaje de éxito.
- Inicio de sesión y redirección a `/home`.
- Navegación verificada en `/modulos`, `/simulaciones`, `/encuestas`,
  `/configuracion`, `/progreso` y `/certificados`.
- Enlace `Saltar al contenido` activado con teclado; el foco llegó a
  `#main-content`.
- Árbol de accesibilidad con nombres para formularios, campos, botones,
  enlaces, regiones y encabezados principales.
- Vista móvil de 390 × 844 px sin desbordamiento horizontal.

La consola del navegador integrado mostró algunos 504 de recursos no críticos,
pero no hubo respuestas 504 en los logs de Nginx y las páginas continuaron
cargando correctamente. Tras desregistrar el Service Worker y reconstruir la
imagen Docker, el flujo volvió a cargar correctamente; no se reprodujo un 504
servido por Nginx.

No se ejecutó todavía una prueba auditiva con lector de pantalla real. Puede
completarse sin adquirir software usando **Narrador de Windows** (`Win` +
`Ctrl` + `Enter`) y recorriendo la prueba manual descrita en esta sección.
Esta limitación no invalida las verificaciones automatizadas y de teclado, pero
impide declarar una validación completa con tecnología asistiva real.

La auditoría CLI de `axe-core` no pudo utilizarse por una incompatibilidad del
entorno: el ChromeDriver disponible soporta Chrome 152, mientras el navegador
instalado es Chrome 157. Como alternativa equivalente, se cargó `axe-core`
4.10.2 directamente en el navegador integrado y se ejecutó sobre la pantalla
de login después de limpiar el Service Worker. La segunda auditoría terminó
con cero violaciones en `color-contrast`,
`label-content-name-mismatch`, `landmark-main-is-top-level`,
`landmark-no-duplicate-main`, `landmark-unique` y `role-img-alt`.

La revisión con lector de pantalla real y la revisión visual completa en
Android siguen siendo actividades manuales posteriores; no se deben
considerar sustitutos de las pruebas funcionales.

Como corrección asociada a esta auditoría, el botón de salida ahora tiene un
nombre accesible coincidente con su texto, el icono decorativo está oculto a
tecnologías asistivas, el contenedor global ya no crea landmarks `main`
duplicados y los colores de enlaces y salida cumplen el contraste WCAG AA.

## Enlace de salto al contenido

Las pantallas principales incluyen el enlace `Saltar al contenido`. Este
control es un mecanismo de navegación para teclado y lectores de pantalla:

- Apunta al elemento `#main-content`.
- Evita recorrer repetidamente encabezados y controles globales.
- Lleva el foco visual al formulario o contenido principal de la pantalla.
- No valida credenciales, no inicia sesión y no permite omitir las guardas de
  autenticación.

La validación de login continúa ejecutándose únicamente al enviar el
formulario con correo y contraseña.

## Prueba funcional manual de accesibilidad y navegación

El flujo mínimo de aceptación es:

1. Abrir la aplicación y activar `Saltar al contenido` con `Tab` y `Enter`.
2. Ir a `Crear cuenta`.
3. Registrar una cuenta de prueba con datos sintéticos.
4. Confirmar el mensaje de creación y volver al login.
5. Iniciar sesión con la cuenta recién creada.
6. Recorrer módulos, progreso, configuración y regresar al menú.
7. Confirmar que no se pierde la sesión ni se rompe la navegación.

La prueba debe ejecutarse sin datos personales reales y debe registrar la fecha,
la rama, el resultado de cada pantalla y cualquier advertencia de consola.



```typescript

BrowserDynamicTestingModule

platformBrowserDynamicTesting()

```



---



# Estado Actual de Cobertura



## Cobertura Existente



La aplicación posee archivos:



```text

*.spec.ts

```



para múltiples componentes.



---



## Componentes Cubiertos



### AppComponent



```text

app.component.spec.ts

```



---



### Home



```text

home.page.spec.ts

```



---



### Modulos



```text

modulos.page.spec.ts

```



---



### Encuestas

```text

encuestas.page.spec.ts

```



---



### Progreso



```text

progreso.page.spec.ts

```



---



### Certificados



```text

certificados.page.spec.ts

```



---



# Tipo de Cobertura Actual



La mayoría de pruebas actuales verifican:



```typescript

expect(component).toBeTruthy()

```



---



## Objetivo



Validar:



```text
Creación de Componentes

```



---



## Cobertura Faltante



Actualmente no existen pruebas específicas para:

## Login



- Hashing

- Verificación

- Migración de credenciales



---

## Registro



- Salt

- PBKDF2

- Persistencia



---



## StorageService



- Persistencia

- Sesiones

- Progreso



---



## DatabaseService



- Creación tablas

- SQLite



---



## Offline Queue



- pendingSyncQueue

- flushPendingSyncQueue



---



## Certificados



- Generación PDF

- Descarga Android



---



## Seguridad



- verifyPassword

- hashPassword



---



# Estrategia de Testing Recomendada



## Nivel 1



Pruebas Unitarias.



Cobertura:



```text

Servicios

Persistencia
Seguridad

```



---



## Nivel 2



Pruebas de Integración.



Cobertura:



```text

Login

Registro

Progreso

Certificados

```



---



## Nivel 3



Pruebas End To End.



Cobertura:



```text

Flujo completo usuario

```



---

# Casos de Prueba Manuales



## Registro



### Objetivo



Verificar creación usuario.



### Pasos



1. Abrir Registro.

2. Completar formulario.

3. Crear usuario.



### Resultado esperado



```text

Usuario persistido.
```



---



# Login



## Objetivo



Verificar autenticación.



### Resultado esperado



```text

Acceso Home.

```



---



# Logout



## Objetivo



Verificar cierre sesión.



### Resultado esperado



```text

Sesión eliminada.

```



---



# Enviar Dinero



## Objetivo



Validar quiz.



### Resultado esperado



```text

Puntaje calculado.

```



---



# Recibir Pagos



## Objetivo



Validar Drag & Drop.



### Resultado esperado



```text

Historial actualizado.

```



---



# Pagar Servicios



## Objetivo



Validar:



```text

Crucigrama

Sopa de Letras

```

### Resultado esperado



```text

Score actualizado.

```



---



# Simulación



## Objetivo



Validar persistencia.



### Resultado esperado



```text

simulation actualizado.

```



---



# Encuesta



## Objetivo



Validar almacenamiento.



### Resultado esperado



```text

survey actualizado.
```



---



# Certificados



## Objetivo



Validar PDF.



### Resultado esperado



```text

Archivo generado.

```



---



# Offline Queue



## Objetivo



Validar sincronización.



### Pasos



1. Desactivar Internet.

2. Guardar encuesta.

3. Guardar simulación.

4. Guardar certificado.



### Resultado esperado



```text

pendingSyncQueue poblada.

```



---



# Reconexión



### Pasos



1. Restaurar Internet.

2. Esperar sincronización.



### Resultado esperado



```text

flushPendingSyncQueue ejecutado.

```



---

# Android



## Objetivo



Validar persistencia SQLite.



### Resultado esperado



```text

Datos disponibles tras reinicio.

```



---



# Problemas Detectados



## Cobertura



Actualmente limitada.



---



## E2E



No implementado.



---



## Automatización CI/CD



CI configurada en GitHub Actions para lint, pruebas, cobertura, análisis SonarQube
(local en las 3 ramas + Cloud en `main`), build Angular y smoke Docker; el
despliegue local portátil corre en el runner self-hosted `ubuntu-katana`,
validado de extremo a extremo en los tres ambientes (Integration, Laboratory y
main) con Quality Gate informativo. E2E web y de la APK implementados (ver
docs/33 y docs/35).



---



# Herramientas Futuras



## Playwright



Pruebas E2E modernas.



---



## Cypress



Alternativa E2E.



---



## SonarQube



Análisis de calidad configurado en GitHub Actions: SonarQube local (3 ramas) y
Cloud (`main`), con Quality Gate informativo.



---



## Jenkins (histórico)

Retirado el 31/12/2026; su lógica quedó reemplazada por GitHub Actions. El
`Jenkinsfile` está archivado en `legacy/` y el historial de 113 builds se
conserva en `~/Documents/Jenkins` (fuera del repo).



---



# Roadmap de Testing



## Corto Plazo



Pruebas unitarias reales.



---



## Mediano Plazo



Cobertura servicios.



---



## Largo Plazo



Playwright.



SonarQube.



CI/CD.



---



# Conclusión



OVA Nequi posee una infraestructura de pruebas configurada correctamente mediante:



- Vitest.

- Playwright.

- Angular TestBed.



La suite activa contiene 463 pruebas (119 de scripts + 344 de Angular) y se
ejecuta en Chrome real. El reporte Istanbul se publica en `coverage/app` para la
integración con SonarQube; última corrida local: 93.41 % de sentencias,
86.41 % de ramas, 89.36 % de funciones y 94.04 % de líneas. Las pruebas
unitarias no sustituyen las pruebas End To End.
