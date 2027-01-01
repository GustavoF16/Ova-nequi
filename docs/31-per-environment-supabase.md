# 31 - Base de datos Supabase por ambiente

## Objetivo

Separar los datos de cada ambiente: `Integration` (desarrollo), `Laboratory`
(pruebas) y `main` (producción) dejan de compartir un único proyecto Supabase.
Cada uno usa su propio proyecto con el mismo esquema
([`supabase/schema.sql`](../supabase/schema.sql)), sin cambiar el esquema ni las
credenciales existentes de producción.

## Mapeo vigente (22 de diciembre de 2026)

| Ambiente | Proyecto Supabase | URL | Estado |
| --- | --- | --- | --- |
| `Integration` | `ova-nequi-development` | `https://veuiarvqulhtufdedbay.supabase.co` | Configurada y validada (build + inserción HTTP 201) |
| `Laboratory` | `OVA-Nequi-Laboratory` | `https://vcphtirpfcpsxxrftzbw.supabase.co` | Configurada y validada (build + inserción HTTP 201) |
| `main` | `ova-nequi` (producción) | `https://izbihbzxspyepwqaemyq.supabase.co` | Activo, sin cambios |

La organización de Supabase de cada proyecto puede ser distinta (por ejemplo,
una organización por ambiente): lo que identifica la base es la URL del
proyecto, no la cuenta con la que se entra al panel.

## Cómo se inyecta la configuración

La única fuente de verdad es
[`supabase/environments.json`](../supabase/environments.json):

```json
{
  "Integration": { "url": "https://<proyecto>.supabase.co", "anonKey": "sb_publishable_..." },
  "Laboratory": { "url": "...", "anonKey": "..." },
  "main": { "url": "...", "anonKey": "..." }
}
```

En cada build (y en `start`, `test` y `lint`), el hook de npm ejecuta
[`scripts/generate-supabase-env.mjs`](../scripts/generate-supabase-env.mjs), que:

1. Lee `OVA_ENVIRONMENT` (por defecto `main`).
2. Toma la entrada correspondiente de `environments.json`.
3. Permite sobreescribir todo con `SUPABASE_URL` y `SUPABASE_ANON_KEY` juntas
   (útil para pruebas locales sin editar el JSON).
4. Si el ambiente no está configurado todavía, usa `main` y lo avisa en el log.
5. Genera `src/environments/supabase-env.ts` (ignorado por Git), que consumen
   `environment.ts` y `environment.prod.ts`.

Quién define `OVA_ENVIRONMENT`:

- **GitHub Actions (despliegue)**: `deploy.yml` resuelve el ambiente por rama
  (`Integration`, `Laboratory` o `main`) y `Dockerfile` lo recibe como
  build-arg, de modo que la imagen desplegada y el APK de esa rama apuntan a la
  base de su ambiente.
- **GitHub Actions (APK)**: `android-apk.yml` usa
  `github.head_ref || github.ref_name`; en un push es la rama destino y en un
  PR la rama de origen.
- **Local**: sin variables se usa `main` (producción, igual que antes). Para
  probar contra desarrollo:
  `$env:OVA_ENVIRONMENT='Integration'; npm start`.

## Seguridad

- La clave `anon`/`publishable` es **pública por diseño**: viaja en el bundle
  del navegador y las políticas RLS son las que protegen las tablas.
- La clave **secreta** (`service_role`/`secret`) y la contraseña de la base
  **nunca** deben guardarse en el repositorio ni en la app.
- Rotar una clave es editar `environments.json` (o las variables del CI) y
  volver a construir; no requiere tocar el código.

## Plan Free de Supabase

- El plan Free limita la cantidad de proyectos por organización: por eso los
  proyectos se reparten en dos organizaciones.
- Los proyectos inactivos se **pausan**: antes de una prueba en `Integration` o
  `Laboratory` hay que reactivarlos desde el panel si estuvieron sin uso.

## Procedimiento para agregar o cambiar un ambiente

1. Crear el proyecto en Supabase (misma región `us-west-2` que producción) y
   guardar la contraseña de la base en un lugar privado.
2. Ejecutar [`supabase/schema.sql`](../supabase/schema.sql) en el SQL Editor.
3. Copiar el **Project URL** y la **Publishable key** (antes `anon`).
4. Completar la entrada del ambiente en `supabase/environments.json`.
5. Reconstruir y verificar en el log la línea
   `supabase-env: entorno <Ambiente> → <url>`.
6. Enviar una encuesta de prueba desde la app de ese ambiente y comprobar en
   **Table Editor** que la fila aparece en el proyecto correcto.
7. Validar la APK de esa rama en el celular y actualizar este documento.

## Verificación del 22 de diciembre de 2026

- `main` sin cambios: el bundle de producción sigue apuntando a
  `izbihbzxspyepwqaemyq`.
- `Integration`: el bundle generado contiene `veuiarvqulhtufdedbay` y no la
  URL de producción. Una inserción de prueba en `surveys` respondió **HTTP 201**
  y la lectura sigue bloqueada por RLS (`permission denied`), igual que en
  producción.
- `Laboratory`: el bundle generado contiene `vcphtirpfcpsxxrftzbw` (ni
  producción ni desarrollo) y la inserción de prueba respondió **HTTP 201**.
- El generador se probó con `main`, con `Integration` y con sobreescritura por
  variables `SUPABASE_URL`/`SUPABASE_ANON_KEY`.
- Lint limpio, **226 pruebas** y build en verde (cobertura de líneas
  96.39 % y sentencias 95.49 % tras ampliar las pruebas de `logging`,
  `storage`, `network` y `app.component`). *(Cifras de esa fecha; estado
  actual de pruebas en [16 - Testing Strategy](./16-testing-strategy.md): 463
  pruebas.)*
- Nota de diagnóstico: la raíz `/rest/v1/` responde 401 incluso con claves
  válidas; para validar una clave se usa una tabla inexistente (404 = clave
  válida, 401 = clave inválida).

## Historial

- 14 de diciembre de 2026: los tres ambientes compartían un solo proyecto
  ([29 - Limitación temporal](./29-temporary-shared-supabase-database.md)).
- 22 de diciembre de 2026: se inicia la separación por ambiente con este
  documento y el mecanismo de inyección descrito arriba.
- 22 de diciembre de 2026: el almacenamiento local (SQLite, SecureStorage,
  localStorage e IndexedDB) y los puertos por ambiente se documentan en
  [32 - Almacenamiento local y puertos por ambiente](./32-storage-and-ports-per-environment.md).
