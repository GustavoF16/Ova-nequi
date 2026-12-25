\# 16 - Testing Strategy

> **Estado (25 de diciembre de 2026):** la suite activa tiene **249
> pruebas** que se ejecutan en Chrome real mediante Playwright, con
> cobertura de líneas **95.97 %** y de sentencias **95.11 %** (mínimo
> exigido: 90 %; meta actual: 95 %) y lint limpio.
> Desde la rama \`chore/signals-zoneless\` la aplicación corre sin zone.js
> (zoneless), con refresco de vista basado en signals.
> Se ejecuta en cada build de Jenkins (Integration, Laboratory y main) y
> en GitHub Actions. El pipeline también ejecuta 82 pruebas Pester de los
> scripts de PowerShell. E2E web y E2E de la APK implementados (ver docs/33 y docs/35); las cifras
> históricas de este documento conservan su fecha.

\# Estrategia de Pruebas



\## Introducción



Este documento describe la estrategia actual de pruebas de OVA Nequi.



Incluye:



\- Frameworks utilizados.

\- Cobertura existente.

\- Casos de prueba.

\- Limitaciones actuales.

\- Plan futuro de calidad.



\---



\# Objetivos



Las pruebas buscan garantizar:



\- Estabilidad.

\- Correcto funcionamiento.

\- Integridad del progreso.

\- Integridad de usuarios.

\- Persistencia correcta.

\- Compatibilidad Android.

\- Correcto funcionamiento Offline First.



\---



\# Tecnologías de Testing



\## Vitest

Framework principal de pruebas unitarias. Las suites se encuentran en
`src/app/**/*.spec.ts`.



Uso:



```text

Ejecución y aserciones

```



\---



\## Playwright

Vitest ejecuta las pruebas en Chrome real mediante Playwright.



Responsabilidades:



```text

Navegador Chromium
Modo headless
Automatización

```



\---



\## Angular TestBed



Responsabilidades:



```text

Creación de Componentes

Mocks

Testing Angular

```



\---



\# Configuración



\## Archivo Principal



```text
vitest.config.ts
```



\---



\## Frameworks



```text

Vitest
Angular TestBed

```



\---



\## Navegador de Pruebas



Actual:



```text

Chrome real a través de Playwright

```



\---



\## Cobertura



Se generan:



```text

HTML Reports

Text Summary

```



Salida:



```text

coverage/app

```



\---



\# Bootstrap de Testing



Archivo:



```text

src/test.ts

```



\---



\## Inicialización

\---

\# Validación de accesibilidad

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



\---



\# Estado Actual de Cobertura



\## Cobertura Existente



La aplicación posee archivos:



```text

\*.spec.ts

```



para múltiples componentes.



\---



\## Componentes Cubiertos



\### AppComponent



```text

app.component.spec.ts

```



\---



\### Ho\*e



```text

home.page.spec.ts

```



\*--



\### Modulos



```text

modulos.p\*ge.spec.ts

```



\---



\### Encuestas\*

```text

encuestas.page.spec.ts

``\*



\---



\### Progreso



```text

progr\*so.page.spec.ts

```



\---



\### Cert\*ficados



```text

certificados.page\*spec.ts

```



\---



\# Tipo de Cobert\*ra Actual



La mayoría de pruebas a\*tuales verifican:



```typescript

e\*pect(component).toBeTruthy()

```



\*--



\## Objetivo



Validar:



```text\*Creación de Componentes

```



\---



\* Cobertura Faltante



Actualmente n\* existen pruebas específicas para:\*

\## Login



\- Hashing

\- Verificació\*

\- Migración de credenciales



\---

\*## Registro



\- Salt

\- PBKDF2

\- Per\*istencia



\---



\## StorageService



\* Persistencia

\- Sesiones

\- Progres\*



\---



\## DatabaseService



\- Creac\*ón tablas

\- SQLite



\---



\## Offlin\* Queue



\- pendingSyncQueue

\- flush\*endingSyncQueue



\---



\## Certifica\*os



\- Generación PDF

\- Descarga An\*roid



\---



\## Seguridad



\- verifyP\*ssword

\- hashPassword



\---



\# Estr\*tegia de Testing Recomendada



\## N\*vel 1



Pruebas Unitarias.



Cobertu\*a:



```text

Servicios

Persistencia\*Seguridad

```



\---



\## Nivel 2



Pr\*ebas de Integración.



Cobertura:



\*``text

Login

Registro

Progreso

Cer\*ificados

```



\---



\## Nivel 3



Pru\*bas End To End.



Cobertura:



```te\*t

Flujo completo usuario

```



\---

\*# Casos de Prueba Manuales



\## Reg\*stro



\### Objetivo



Verificar crea\*ión usuario.



\### Pasos



1\. Abrir \*egistro.

2\. Completar formulario.

\*. Crear usuario.



\### Resultado es\*erado



```text

Usuario persistido.\*```



\---



\# Login



\## Objetivo



Ve\*ificar autenticación.



\### Resulta\*o esperado



```text

Acceso Home.

`\*`



\---



\# Logout



\## Objetivo



Ver\*ficar cierre sesión.



\### Resultad\* esperado



```text

Sesión eliminad\*.

```



\---



\# Enviar Dinero



\## Ob\*etivo



Validar quiz.



\### Resultad\* esperado



```text

Puntaje calcula\*o.

```



\---



\# Recibir Pagos



\## O\*jetivo



Validar Drag \& Drop.



\### \*esultado esperado



```text

Histori\*l actualizado.

```



\---



\# Pagar S\*rvicios



\## Objetivo



Validar:



``\*text

Crucigrama

Sopa de Letras

```\*

\### Resultado esperado



```text

S\*ore actualizado.

```



\---



\# Simul\*ción



\## Objetivo



Validar persist\*ncia.



\### Resultado esperado



```\*ext

simulation actualizado.

```



\-\*-



\# Encuesta



\## Objetivo



Valida\* almacenamiento.



\### Resultado es\*erado



```text

survey actualizado.\*```



\---



\# Certificados



\## Objet\*vo



Validar PDF.



\### Resultado es\*erado



```text

Archivo generado.

`\*`



\---



\# Offline Queue



\## Objeti\*o



Validar sincronización.



\### Pa\*os



1\. Desactivar Internet.

2\. Gua\*dar encuesta.

3\. Guardar simulació\*.

4\. Guardar certificado.



\### Res\*ltado esperado



```text

pendingSyn\*Queue poblada.

```



\---



\# Reconex\*ón



\### Pasos



1\. Restaurar Intern\*t.

2\. Esperar sincronización.



\###\*Resultado esperado



```text

flushP\*ndingSyncQueue ejecutado.

```



\---\*

\# Android



\## Objetivo



Validar p\*rsistencia SQLite.



\### Resultado \*sperado



```text

Datos disponibles\*tras reinicio.

```



\---



\# Problem\*s Detectados



\## Cobertura



Actual\*ente limitada.



\---



\## E2E



No im\*lementado.



\---



\## Automatización\*CI/CD



CI configurada en Jenkins para lint, pruebas, cobertura, análisis SonarQube,
build Angular y build Docker, validada de extremo a extremo en los tres
ambientes (Integration, Laboratory y main) con despliegue local y Quality
Gate informativo. E2E web y de la APK implementados (ver docs/33 y docs/35).



\---



\# He\*ramientas Futuras



\## Playwright



\*ruebas E2E modernas.



\---



\## Cypress



Alternativa E2E.



\---



\## SonarQube



Análisis de calidad configurado en Jenkins; pendiente confirmar una ejecución.



\---



\## Jenkins



Pipeline CI configurada; webhook GitHub, registry y despliegue (CD) pendientes.



\---



\# Roadmap de Testing



\## Corto Plazo



Pruebas unitarias reales.



\---



\## Mediano Plazo



Cobertura servicios.



\---



\## Largo Plazo



Playwright.



SonarQube.



CI/CD.



\---



\# Conclusión



OVA Nequi posee una infraestructura de pruebas configurada correctamente mediante:



\- Vitest.

\- Playwright.

\- Angular TestBed.



La suite activa contiene 249 pruebas y se ejecuta en Chrome
real. El reporte Istanbul se publica en `coverage/app` para la integración
con SonarQube y alcanza 95.97 % de cobertura de líneas (95.11 % de
sentencias). Las pruebas
unitarias no sustituyen las pruebas End To End.
