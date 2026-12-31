# legacy/ — artefactos históricos

Archivos que ya no forman parte del pipeline vigente pero se conservan
como histórico del proyecto.

| Archivo | Motivo |
|---|---|
| `Jenkinsfile` | Pipeline de Jenkins (24 etapas `bat`) usada en Windows hasta el 31/12/2026. Fue reemplazado por GitHub Actions (`.github/workflows/ci.yml`, `android-apk.yml`, `deploy.yml` y `sonar-local.yml`) durante la migración a Ubuntu. Los 113 builds ejecutados con este archivo se conservan en `~/Documents/Jenkins` (fuera del repo). |

**No ejecutar ni modificar**: los workflows vigentes son los de
`.github/workflows/`. Ver la estrategia actual en
[`docs/24-ci-cd-strategy.md`](../docs/24-ci-cd-strategy.md).
