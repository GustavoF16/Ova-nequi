# 30 - Migración a signals + zoneless

> Documento vivo. Cada paso de la migración actualiza su entrada en el
> registro final con fecha, commit, validación y resultado.

## Objetivo

Eliminar el marcado manual de la vista (`markForCheck`) y la dependencia de
`zone.js`, usando signals de Angular. Al terminar, la aplicación debe:

- Seguir funcionando igual en web y en Android (APK).
- Pasar lint, pruebas y build en **cada paso** (no solo al final).
- Mantener la documentación actualizada dentro de la misma rama.

## Estrategia

- Rama temporal `chore/signals-zoneless` creada desde `Integration`.
- Pasos pequeños y reversibles; cada paso termina con:
  `npm run lint` limpio, `npm test` en verde y `npm run build` correcto.
- No se tocan Supabase, el `Jenkinsfile` ni los scripts de despliegue.
- Si un paso no se puede validar, se revierte aislado (cada paso es un
  commit independiente).

## Estado de partida (línea base)

| Dato | Valor |
|---|---|
| Fecha | 21 de diciembre de 2026 |
| Commit base | `430b79e` (Integration) |
| Pruebas | 191 en verde |
| Cobertura de líneas | 90.96 % |
| Estrategia de detección | OnPush por defecto (Angular 22) con `markForCheck` manual |
| Motor actual | Zone.js (`provideZoneChangeDetection()` en `main.ts`) |
| Componentes | 13 (11 páginas + `home` + `app.component`) |

## Fases

### Fase 0 - Plan y línea base (este commit)
- Crear este documento con la estrategia, riesgos y registro.
- Sin cambios de código.

### Fase 1 - Piloto en una página
- Elegida: `progreso` (estado simple: conexión, progreso, mensaje).
- Patrón a replicar:
  - `toSignal()` para observables de servicios.
  - `signal()` para el estado propio de la página.
  - Se eliminan suscripciones manuales, `ChangeDetectorRef` y `ngOnDestroy`
    cuando dejan de hacer falta.
  - Plantilla con `estado()` en lugar de `estado`.
- Validar y registrar el patrón en este documento para el resto.

### Fase 2 - Resto de páginas, una por una
- Mismo patrón, una página por commit (con su spec actualizado).
- Orden propuesto (de menor a mayor complejidad): home, encuestas,
  simulaciones, enviar-dinero, recibir-pagos, pagar-servicios,
  certificados, módulos, login, register, configuración, `app.component`.

### Fase 3 - Servicios
- Evaluar exponer signals donde aporte (`NetworkService`, estado de
  sincronización). Mantener los observables existentes si algo externo
  los consume, para no romper compatibilidad.

### Fase 4 - Zoneless
- Cambiar `provideZoneChangeDetection()` por
  `provideZonelessChangeDetection()` en `main.ts`.
- Quitar `zone.js` de `polyfills.ts` y de `package.json`.
- Ejecutar pruebas, build y validación manual completa (web y APK).
- Este es el único paso que cambia el motor; debe hacerse al final, cuando
  todo el estado ya sea signal.

### Fase 5 - Cierre
- Actualizar README, 16, 17, 18, 19 y 26.
- Validación completa y promoción por PR como siempre.

## Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Una vista no se actualiza porque un cambio de estado no es signal ni marca la vista | Usar signals en todo estado que la plantilla lea; las pruebas y la revisión manual por página lo detectan |
| Los specs llaman `fixture.detectChanges()` y pueden enmascarar fallos de refresco | Revisar manualmente cada página cambiada en la app real |
| Ionic con zoneless | Hacer la fase 4 al final y validar todas las pantallas (toasts, alerts, modales) |
| Regresión silenciosa | Cada paso es un commit aislado y revertible; Jenkins valida al promover |

## Registro de pasos

| # | Fecha | Commit | Paso | Validación | Estado |
|---|---|---|---|---|---|
| 0 | 21/12/2026 | `d6bd73f` | Plan y línea base | Sin cambios de código | ✅ |
| 1 | 21/12/2026 | `2c4fcd8` | Piloto `progreso` a signals | lint, 191 pruebas y build en verde | ✅ |
| 2 | 21/12/2026 | `daed83d` | `home` a signals | lint, 191 pruebas y build en verde | ✅ |
| 3 | 21/12/2026 | `1f72459` | `encuestas` a signals | lint, 192 pruebas y build en verde | ✅ |
| 4 | 21/12/2026 | `7e25cc0` | `simulaciones` a signals | lint, 193 pruebas y build en verde | ✅ |
| 5 | 21/12/2026 | `d6a737e` | `enviar-dinero` a signals | lint, 193 pruebas y build en verde | ✅ |
| 6 | 21/12/2026 | `bdfa468` | `recibir-pagos` a signals | lint, 193 pruebas y build en verde | ✅ |
| 7 | 21/12/2026 | `a7e2721` | `pagar-servicios` a signals | lint, 193 pruebas y build en verde | ✅ |
| 8 | 21/12/2026 | `87ff526` | `certificados` a signals | lint, 193 pruebas y build en verde | ✅ |
| 9 | 21/12/2026 | `2a06a4a` | `módulos` a signals | lint, 193 pruebas y build en verde | ✅ |
| 10 | 21/12/2026 | `7a38043` | `login` a signals | lint, 193 pruebas y build en verde | ✅ |
| 11 | 21/12/2026 | `7ae310c` | `register` a signals | lint, 193 pruebas y build en verde | ✅ |
| 12 | 21/12/2026 | `be609fa` | `configuración` a signals | lint, 193 pruebas y build en verde | ✅ |
| 13 | 21/12/2026 | `7071ba9` | `app.component` a signals | lint, 193 pruebas y build en verde | ✅ |
| 14 | 21/12/2026 | (siguiente) | Zoneless: `provideZonelessChangeDetection()` y quitar zone.js | lint, 193 pruebas y build en verde | ✅ |

**Fase 4 completada:** la aplicación arranca sin zone.js. El refresco de la
vista depende de signals y de los eventos de plantilla. Pendiente la
validación manual en web y APK (toasts, alerts, modales, teclado).

**Fase 2 completa:** los 13 componentes usan signals para el estado que lee la
plantilla y ninguno necesita `markForCheck` manual para refrescar la vista.

## Hallazgos

- La plantilla de `home` es estática: `bienvenida` e `isOnline` no se
  muestran en la vista (solo los usaban las pruebas). Aun así se convirtió
  la página para eliminar la suscripción manual y el `markForCheck`.
- La conversión de `encuestas` encontró que su suscripción a `online$`
  también carecía de `markForCheck()` (un punto adicional a los tres
  corregidos antes); con `toSignal` queda resuelto.
- `[(ngModel)]` con signals no es soportado de forma implícita: se usa
  `[ngModel]` + `(ngModelChange)="signal.set($event)"`, con prueba de
  enlace formulario → signal.
- En `enviar-dinero` los radios usan `[value]` (enlace de propiedad): la
  prueba sintética de `change` no actualiza el control en el entorno de
  pruebas, así que no se añadió esa prueba. La lógica queda cubierta por
  los 4 tests existentes y el binding es el mismo patrón validado en
  `encuestas` (allí los valores son estáticos y la prueba sí pasa).
- En `recibir-pagos` la prueba de conectividad se reescribió: antes espiaba
  `markForCheck` y ahora verifica el valor del signal y el texto de la
  plantilla («Sin conexión»).
- En `pagar-servicios` el array `wordSearchWords` se mutaba en sitio; ahora es
  un signal que se actualiza de forma inmutable (`update` con `map`), y el
  crucigrama usa `setCrosswordAnswer()` con `[ngModel]` + `(ngModelChange)`.
- `certificados` conserva `ionViewWillEnter` (ciclo de vida de Ionic) y la
  generación del PDF lee `nombre`, `cedula` y `fecha` desde signals.

## Patrón validado en el piloto (Fase 1)

- Observable de servicio → `toSignal(observable$, { initialValue })` (se
  desuscribe solo). Requiere que el mock del servicio tenga los mismos
  miembros que usa la página.
- Estado de la página → `signal(valorInicial)` y `set()` en las cargas
  asíncronas; la plantilla lo lee con `()`.
- Métodos que leen signals (por ejemplo `getModuleProgress`) se conservan:
  al leer el signal dentro, la plantilla queda rastreada igualmente.
- Se eliminan `ChangeDetectorRef`, `Subscription`, `ngOnDestroy` cuando ya
  no hacen falta.
- Los specs cambian `component.campo` por `component.campo()` y las
  asignaciones por `component.campo.set(...)`.
