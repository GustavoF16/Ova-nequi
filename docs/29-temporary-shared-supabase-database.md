# 29 - Limitación temporal: base de datos Supabase compartida

> **Estado: sustituida el 22 de diciembre de 2026.** Los ambientes ya se
> separan por base de datos; ver
> [31 - Base de datos Supabase por ambiente](./31-per-environment-supabase.md).
> Este documento se conserva como registro histórico de la decisión anterior.

## Decisión vigente — 14 de diciembre de 2026

Durante la etapa académica, los tres ambientes de OVA Nequi utilizan
**el mismo proyecto Supabase**:

- `Integration`
- `Laboratory`
- `main`

Es una limitación temporal aceptada para poder validar el pipeline
completo, no una decisión definitiva de arquitectura.

## Qué implica

- No se crean bases de datos nuevas.
- No se modifican los esquemas.
- No se alteran las credenciales actuales.
- Los tres ambientes leen y escriben los mismos registros: un error de
  datos en cualquiera de ellos afecta a los tres.
- La configuración de Supabase vive en `src/environments/environment.ts`
  y `src/environments/environment.prod.ts`. No existen archivos de entorno
  por rama: `Integration`, `Laboratory` y `main` contienen exactamente los
  mismos archivos (comprobado con `git diff` entre las tres ramas de
  `origin` el 14 de diciembre de 2026).

## Reglas para las pruebas mientras la base sea compartida

- Utilizar datos ficticios.
- Evitar operaciones destructivas.
- No comprometer los registros existentes.

Estas reglas aplican a cualquier prueba manual o automatizada que llegue
a tocar el proyecto Supabase, en cualquier ambiente.

## Relación con la promoción entre ambientes

Compartir la base de datos no cambia la estrategia de promoción. Esta
sigue siendo `Integration → Laboratory → main` mediante Pull Requests
aprobados manualmente, sin promociones automáticas entre ramas.

## Cuándo deja de aplicar

Cuando OVA Nequi evolucione a producción real, cada ambiente tendrá su
propia base de datos y su configuración independiente. Hasta entonces,
la separación de ambientes es solo lógica (una rama y un contenedor web
por ambiente) y no de datos.
