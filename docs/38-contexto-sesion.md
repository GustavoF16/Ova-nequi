# 38 - Contexto completo de la sesión (exportado)

> **Propósito:** archivo de contexto detallado para retomar el trabajo en otra
> sesión o con otra persona. Contiene el estado real del proyecto, lo que se
> hizo, lo que falta y cómo continuar. **No contiene contraseñas ni secretos.**
> **Fecha de exportación:** 01/01/2027. Rama temporal
> `docs/plan-laboratory-y-pendientes-main` creada desde `origin/Integration`.

## 1. Proyecto

- **Nombre:** OVA Nequi (Objeto Virtual de Aprendizaje).
- **Stack:** Angular 22 + Ionic 9 + Capacitor 9 + TypeScript.
- **Backend:** Supabase (Auth + PostgreSQL + RLS).
- **Correo transaccional:** Brevo (reset de contraseña).
- **CI/CD:** GitHub Actions en el runner `ubuntu-katana` (Jenkins retirado).
- **Calidad:** SonarQube local (3 ramas) + SonarCloud (main).
- **Repositorio:** `GustavoF16/Ova-nequi` (GitHub).
- **Ruta local:** `~/Documents/Politecnico Gran Colombiano Gustavo Forero/OVA NEQUI/Ova-nequi`.

## 2. Flujo de ambientes (estricto)

```
rama temporal → PR → Integration (8082) → PR → Laboratory (8083) → PR → main (8080, productivo)
```

- Validar localmente antes de runs reales.
- Merges y promociones solo las hace el usuario mediante PR.
- Las ramas locales `Integration`, `Laboratory` y `main` deben quedar
  idénticas a sus remotas tras cada merge (script `scripts/sincronizar-ramas.mjs`
  + hook `.githooks/post-merge`, activo con `core.hooksPath=.githooks`).
- Un solo ambiente local encendido a la vez (G4).
- SonarQube apagado al final del pipeline (G5).

## 3. Ambientes y puertos

| Ambiente | Puerto | Supabase project | APK package |
|---|---|---|---|
| main | 8080 | (producción) | `io.github.gustavof16.ovanequi` |
| Integration | 8082 | `veuiarvqulhtufdedbay` | `io.github.gustavof16.ovanequi.integration` |
| Laboratory | 8083 | (promovido desde Integration) | `io.github.gustavof16.ovanequi.laboratory` |

Emulador Android: `Pixel_6` API 37, `emulator-5554`.

## 4. Reglas G1–G6 (no negociables)

- **G1:** no cambiar esquema ni credenciales de Supabase sin aprobación.
- **G2:** no borrar datos ni usuarios sin autorización.
- **G3:** no tocar main sin aprobación (es producción).
- **G4:** un solo ambiente local activo a la vez.
- **G5:** SonarQube apagado al final del pipeline.
- **G6:** no borrar imágenes/volúmenes Docker; nunca tocar `.tsupgrader/`.

## 5. Secretos (nunca en el chat)

- Contraseña E2E por ambiente: `~/.config/ova-e2e-credentials.env` (600):
  - `OVA_E2E_PASSWORD_INTEGRATION`
  - `OVA_E2E_PASSWORD_LABORATORY`
  - `OVA_E2E_PASSWORD_MAIN`
- Admin de SonarQube: `~/.config/sonarqube-local-credentials.txt` (rotada
  31/12/2026 por exposición).

## 6. Estado actual (01/01/2027)

- **Integration (8082):** estable y probada. Commit desplegado `e4152b0`.
- **Laboratory (8083):** promoción #131 fusionada (incluye la corrección #133).
  Despliegue en curso/pendiente de validación.
- **main (8080):** sin promoción. Falta migración A1 en su BD, Brevo, despliegue,
  cuenta E2E y batería completa.
- **PRs fusionados en Integration:** #121, #122, #124, #125, #127, #128, #129,
  #130, #132, #133.
- **PRs pendientes:** #131 (Integration → Laboratory), listo para fusionar
  (`MERGEABLE`/`CLEAN`).

## 7. Trabajo completado en esta sesión (resumen)

### Autenticación A1 (Supabase Auth)
- Migración A1 aplicada en Integration y verificada (políticas/roles/índices).
- Rotación B1 de la contraseña E2E de Integration + refactor auth-probe
  (env + PBKDF2 + restauración).
- Limpieza B3: 0 filas `e2e.*@example.com`; 36 filas Gmail E2E borradas.
- Recuperación de contraseña desde la APK vía deep link `ovanequi://recuperar`
  (intent-filter VIEW + `setSession`), con revalidación de la página al llegar
  un enlace nuevo.

### Pipeline
- Jenkins retirado (`legacy/Jenkinsfile`, historial en `~/Documents/Jenkins`).
- GitHub Actions único pipeline en runner `ubuntu-katana`.
- SonarQube local con project key por rama (`OVA-Nequi-Integration`,
  `OVA-Nequi-Laboratory`, `OVA-Nequi` para main), scanner con `sonar.login`
  (SonarQube 9.9) y `metadataFilePath` fijo.
- Política Docker de retención (`scripts/limpiar-docker.mjs`): conserva imágenes
  en uso, 3 últimas por rama y lo de los últimos 10 días (en vez de
  `docker system prune -a`).

### Sincronización local
- Opción A + C: `scripts/sincronizar-ramas.mjs` + hook `.githooks/post-merge`
  (activo con `core.hooksPath=.githooks`). Hook ahora ejecutable (PR #132).

### Multi-navegador
- `E2E_BROWSER=chrome|edge|firefox` compartido.
- Firefox usa el navegador de Playwright con `slowMo` 800 visible.
- `scripts/e2e-navegadores.mjs`: solo carga `/login` en los 3.
- `scripts/e2e-todos.mjs`: orquestador de toda la matriz E2E con logs y
  `resumen.json` (siempre).
- `scripts/lib/e2e-browser.mjs`: resolución de navegador y foco del emulador.

### Recuperación de contraseña
- `src/app/services/supabase-auth.gateway.ts`: `redirectUrlDeRecuperacion`,
  `parsearUrlDeRecuperacion`, `consumirUrlDeRecuperacion`.
- `src/app/utils/recuperacion-deep-link.ts`: listener `appUrlOpen` + launch URL.
- `android/app/src/main/AndroidManifest.xml`: intent-filter de
  `ovanequi://recuperar`.

### Documentación
- Barrido de ~20 archivos en 5 commits (`fe31c77`, `373dba9`, `4f7e6b5`,
  `1192a7f`, `068fb65`).
- `docs/33-e2e-web-smoke.md`: documentación de uso del E2E (actualizada con
  compatibilidad de navegadores).
- `docs/36-pendientes-a1.md`: pasos de promoción.
- `docs/37-plan-pruebas-laboratory.md`: plan de pruebas de Laboratory y
  pendientes de main (nuevo en esta sesión).
- Excluidos de actualización: `docs/27-...docx`, `docs/28-...xlsx`,
  `docs/OVA-Nequi-Sustentacion-CI-CD.pptx` (se actualizan después).

## 8. PRs de esta sesión

| PR | Título | Estado |
|---|---|---|
| #130 | `feat/e2e-multinavegador` → Integration | Fusionado |
| #132 | hook post-merge ejecutable + artefactos ignorados | Fusionado |
| #133 | revisión Copilot del deep link y selección de APK por ambiente | Fusionado |
| #131 | promoción Integration → Laboratory | Abierto, listo para fusionar |

## 9. Matriz de pruebas en Integration (validada)

| Entorno | web smoke | auth offline | cambio contraseña |
|---|---|---|---|
| Chrome | OK | OK | OK |
| Edge | OK | OK | OK |
| Firefox | OK 46/46 | limitado* | 7/7 checks OK |
| APK emulador | — | — | 51/51 OK |

\* En Firefox, Playwright no cambia `navigator.onLine` al emular "offline",
así que la app no detecta el modo sin red: es una limitación del entorno de
prueba, no de la aplicación. Documentado en `docs/33`.

Última matriz E2E en Integration: Chrome 3/3 suites OK, Edge 3/3 OK,
Firefox inestable pero smoke 46/46 OK, APK 51/51 OK.

## 10. Revisión Copilot (PR #133) — qué se corrigió

1. **APK por ambiente:** `e2e-apk-smoke.mjs` deriva el paquete de
   `E2E_ENVIRONMENT` y rechaza un `E2E_APK_PACKAGE` que no coincida.
2. **Deep link re-entrante:** cada navegación añade `entrada=<n>` para que
   `queryParams` vuelva a emitir y `RecuperarPage` revalide la sesión y
   limpie el estado anterior.
3. **APK_PATH validado:** se lee el `applicationId` del archivo con `aapt`
   antes de instalarlo (probado: APK de Laboratory con ambiente Integration
   → error claro).

## 11. Archivos clave

- `scripts/e2e-todos.mjs`: orquestador de la matriz E2E con logs y resumen.
- `scripts/lib/e2e-browser.mjs`: resolución de navegador y foco del emulador.
- `scripts/e2e-navegadores.mjs`: escenario de carga en los 3 navegadores.
- `scripts/e2e-web-smoke.mjs`: suite web principal (multi-navegador).
- `scripts/e2e-auth-offline.mjs`: suite de autenticación offline.
- `scripts/e2e-auth-password.mjs`: suite de cambio de contraseña.
- `scripts/e2e-apk-smoke.mjs`: suite APK en el emulador.
- `src/app/services/supabase-auth.gateway.ts`: deep link de recuperación.
- `src/app/utils/recuperacion-deep-link.ts`: listener `appUrlOpen`.
- `android/app/src/main/AndroidManifest.xml`: intent-filter `ovanequi://recuperar`.
- `supabase/schema.sql`: bloque de migración A1.
- `docs/33-e2e-web-smoke.md`: documentación del E2E.
- `docs/36-pendientes-a1.md`: pasos de promoción.
- `docs/37-plan-pruebas-laboratory.md`: plan de pruebas de Laboratory y
  pendientes de main.

## 12. Pendientes de main (producción) — NO tocar sin aprobación

| # | Pendiente | Detalle | Estado |
|---|---|---|---|
| 1 | Migración A1 de la BD de main | Ejecutar el bloque de migración A1 de `supabase/schema.sql` (políticas/roles/índices) en el proyecto Supabase de main. Las políticas/roles que ya están en Integration **aún no están en main**. | Pendiente |
| 2 | Brevo para main | Configurar SMTP/Brevo en el proyecto Supabase de main para los correos de recuperación. | Pendiente |
| 3 | Cuenta E2E de main | Crear y confirmar la cuenta E2E en Supabase main; guardar su contraseña en `~/.config/ova-e2e-credentials.env`. | Pendiente |
| 4 | Despliegue en 8080 | Desplegar main en `http://main.localhost:8080` y verificar el pipeline. | Pendiente |
| 5 | Batería E2E completa en main | Repetir la batería completa contra main antes de darlo por productivo. | Pendiente |
| 6 | PR `Laboratory → main` | Solo después de Laboratory estable y con los pendientes 1–4 resueltos. | Pendiente |

## 13. Próximo paso inmediato

1. Fusionar PR #131 (Integration → Laboratory) — listo para mergear.
2. Esperar despliegue de Laboratory (8083).
3. Ejecutar la batería completa en Laboratory según
   `docs/37-plan-pruebas-laboratory.md` sección 4.
4. Registrar resultados en la sección 6 de ese documento (commit separado).
5. Si todo OK, abrir PR `Laboratory → main` y resolver los pendientes de main.

## 14. Notas operativas

- Firefox: documentado como pendiente; probar `E2E_SLOWMO` más alto antes de
  darlo por bueno. Ya se fijó en 800 ms por defecto en visible.
- El alias `+usuario2` de Integration fue recreado y su signin verificado
  (HTTP 200); usa la misma contraseña E2E vigente.
- Contraseña admin de SonarQube rotada 31/12/2026 (la anterior quedó
  expuesta); valor vigente solo en `~/.config/sonarqube-local-credentials.txt`.
- Respaldo D1: `~/Backups/OVA-Nequi/Jenkins-y-SonarQube-2026-12-31.tar.gz`
  (1.1 GB, 600, SHA-256 verificado; no se commitea).
- Emulador `Pixel_6` (API 37) en `emulator-5554`; APK Integration
  `1.0.378-integration` y Laboratory `1.0.370-laboratory`.
- Navegadores en Ubuntu: Chrome 159, Firefox 162, Edge 159; Playwright Firefox
  instalado (`npx playwright install firefox`); `wmctrl`/`xdotool` instalados.
- Supabase Integration: Site URL `http://integration.localhost:8082`; Redirect
  URLs incluyen `/recuperar`, `/**` y `ovanequi://recuperar`.
- Las pruebas E2E deben verse en pantalla (navegador y emulador) y funcionar
  en Chrome, Edge y Firefox; siempre registrar logs y resultados, haya éxito
  o fallo.
- Cada ítem en commit aparte con explicación; documentación en commit separado.
- Nunca compartir contraseñas en el chat; viven en `~/.config/*` (permisos 600).
