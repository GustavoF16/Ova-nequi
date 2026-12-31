# 34 - applicationId por ambiente (flavors de Android)

## Objetivo

Que las APK de `main`, `Integration` y `Laboratory` sean **aplicaciones distintas**
en el dispositivo: pueden instalarse a la vez y cada una tiene sus propios datos
(SQLite, almacenamiento seguro, localStorage). Complementa la separación de
Supabase ([31](./31-per-environment-supabase.md)) y del almacenamiento local
([32](./32-storage-and-ports-per-environment.md)).

## Mapeo

| Flavor | Rama | applicationId | versionName |
| --- | --- | --- | --- |
| `production` | `main` | `io.github.gustavof16.ovanequi` | `1.0` |
| `integration` | `Integration` | `io.github.gustavof16.ovanequi.integration` | `1.0-integration` |
| `laboratory` | `Laboratory` | `io.github.gustavof16.ovanequi.laboratory` | `1.0-laboratory` |

Nombre visible en el dispositivo: `ova-nequi` (producción), **OVA Nequi Dev**
(Integration) y **OVA Nequi Lab** (Laboratory), definidos en
`android/app/src/<flavor>/res/values/strings.xml` para distinguir las tres apps
cuando están instaladas a la vez.

El `applicationId` no tiene costo: es un identificador técnico. La convención es
el dominio invertido de algo que se controla; `io.github` refleja la cuenta de
GitHub del autor y no implica pertenencia a ninguna institución.

## Tres identificadores distintos (no confundirlos)

| Concepto | Valor actual | Para qué sirve |
| --- | --- | --- |
| `namespace` (Gradle) | `io.github.gustavof16.ovanequi` | Paquete del código (clase `R`, manifest, `MainActivity`). |
| `applicationId` | `io.github.gustavof16.ovanequi[.ambiente]` | Identidad de la app instalada. |
| `appId` (Capacitor) | `io.github.gustavof16.ovanequi` | Generación/sincronización del proyecto nativo. |

Los tres están alineados en la misma base. El `namespace` es el paquete del
código (por eso `MainActivity` y `CertificateDocumentPlugin` viven en
`android/app/src/main/java/io/github/gustavof16/ovanequi/`), mientras que el
`applicationId` añade el sufijo de cada flavor. El esquema de deep link
(`custom_url_scheme`) usa la misma base.

## Implementación

En [`android/app/build.gradle`](../android/app/build.gradle):

```gradle
defaultConfig {
    applicationId "io.github.gustavof16.ovanequi"
    ...
}

flavorDimensions += "environment"

productFlavors {
    production  { dimension = "environment" }
    integration {
        dimension = "environment"
        applicationIdSuffix ".integration"
        versionNameSuffix "-integration"
    }
    laboratory {
        dimension = "environment"
        applicationIdSuffix ".laboratory"
        versionNameSuffix "-laboratory"
    }
}
```

Una base común + sufijo por flavor es la forma estándar: el sufijo identifica la
variante y todas se reconocen como la misma familia de producto.

En [`.github/workflows/android-apk.yml`](../.github/workflows/android-apk.yml) la
rama elige el flavor (`assembleProductionDebug`, `assembleIntegrationDebug` o
`assembleLaboratoryDebug`), y se firma, verifica y sube
`android/app/build/outputs/apk/<flavor>/debug/app-<flavor>-debug.apk` con el
nombre del flavor en el artefacto.

## Uso local

```bash
cd android
./gradlew assembleProductionDebug assembleIntegrationDebug assembleLaboratoryDebug
```

## Validación ejecutada (23 de diciembre de 2026)

- `./gradlew :app:tasks --all` (en el equipo Windows de esa fecha,
  `.\gradlew.bat`): existen las tres variantes (`BUILD SUCCESSFUL`).
- Compilación de las tres APK debug: `BUILD SUCCESSFUL in 1m 15s` (261 tareas).
- `aapt dump badging` de cada APK:
  - `io.github.gustavof16.ovanequi` (label `OVA Nequi`)
  - `io.github.gustavof16.ovanequi.integration` (label `OVA Nequi Dev`)
  - `io.github.gustavof16.ovanequi.laboratory` (label `OVA Nequi Lab`)
- `launchable-activity`: `io.github.gustavof16.ovanequi.MainActivity` en los tres flavors.

## Versión de la app

`versionCode` y `versionName` son inyectables: por las variables `OVA_VERSION_CODE`
y `OVA_VERSION_NAME`, o por `-PversionCode` / `-PversionName`. Sin valores se
mantiene `1` / `1.0` en los builds locales. El workflow de APK pasa el número de
ejecución de GitHub Actions (`versionCode=<run>`, `versionName=1.0.<run>`), así
que cada APK subida tiene una versión creciente; en Integration y Laboratory el
sufijo del flavor añade `-integration` / `-laboratory` al `versionName`.

Cada `applicationId` tiene su propia secuencia de versiones cuando se publique:
esto deja el mecanismo listo sin cambiar el comportamiento actual.

## Consecuencias

- La APK antigua instalada con `io.ionic.starter` es otra app: se puede desinstalar
  cuando se instalen las nuevas.
- El prefijo `ova-nequi:<ambiente>:` del almacenamiento se mantiene como defensa
  en profundidad (y para la web); en la APK, el aislamiento principal ahora es el
  `applicationId`.
- Si algún día se publica en Play Store, el `applicationId` de producción ya no
  se puede cambiar sin publicar una app nueva.
