-- ═════════════════════════════════════════════════════════════════════════
--  LIMPIEZA DE FILAS E2E  (hallazgo F — docs/35-e2e-apk-smoke.md)
--  Generado: 31/12/2026 · aprobado por el usuario (B3)
--
--  DÓNDE EJECUTARLO: Supabase Dashboard → SQL Editor → New query → Run.
--  Repetir UNA VEZ POR PROYECTO: Integration, Laboratory y main (cada
--  proyecto tiene su propia base de datos; el script es idéntico).
--
--  EJECUTAR POR BLOQUES Y EN ORDEN (copiar un bloque a la vez):
--    Bloque 1 → conteo ANTES   (revisa los números antes de borrar)
--    Bloque 2 → detalle de correos (control: solo deben aparecer E2E)
--    Bloque 3 → BORRADO       (solo user_email LIKE 'e2e.%@example.com')
--    Bloque 4 → conteo DESPUÉS (la columna e2e_example_com debe ser 0)
--    Bloque 5 → cuentas Auth E2E (SOLO LECTURA; se borran a mano)
--
--  QUÉ TOCA: solo filas ficticias de las corridas E2E en
--  surveys / simulations / certificates. NO toca usuarios Auth, NO toca
--  filas de otros correos. (El borrado de cuentas Auth es manual en
--  Authentication → Users: ver bloque 5 y el hallazgo F.)
--
--  ESTADO (31/12/2026): INTEGRATION LIMPIO — el bloque 1 dio 0 filas
--  e2e.*@example.com (las cifras 276/24/18 de docs/35 venían de los
--  resumen.json locales, no de la base) y 36 filas E2E con correo Gmail
--  (13 surveys + 16 simulations + 7 certificates) → borradas con el
--  bloque 3b → conteo final 0/0/0. Cuentas Auth E2E conservadas en
--  Integration (infraestructura de desarrollo; se eliminan en producción).
--  Laboratory y main: PENDIENTES (paso a paso, tras Integration estable):
--  empezar por el bloque 1 y revisar el bloque 2 — si aparece algún correo
--  real, NO ejecutar el borrado. El bloque 3 (example.com) aplica si la
--  base sí tiene esas filas; en Integration no las tenía.
-- ═════════════════════════════════════════════════════════════════════════

-- ── BLOQUE 1 · CONTEO ANTES ────────────────────────────────────────────────
-- e2e_example_com = filas del hallazgo F (se van a borrar)
-- e2e_gmail       = filas de las cuentas Gmail E2E (decisión aparte, 3b)
-- total           = filas de TODA la tabla (las no-E2E NO cambian)
select 'surveys' as tabla,
       count(*) filter (where user_email like 'e2e.%@example.com')        as e2e_example_com,
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com') as e2e_gmail,
       count(*)                                                          as total
from public.surveys
union all
select 'simulations',
       count(*) filter (where user_email like 'e2e.%@example.com'),
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com'),
       count(*)
from public.simulations
union all
select 'certificates',
       count(*) filter (where user_email like 'e2e.%@example.com'),
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com'),
       count(*)
from public.certificates;

-- ── BLOQUE 2 · DETALLE DE CORREOS (control de seguridad) ───────────────────
-- Revisa la lista: solo deben aparecer correos E2E (example.com o
-- ovanequi.*e2e*). Si ves un correo REAL, NO ejecutes el bloque 3.
select 'surveys' as tabla, user_email, count(*) as filas
from public.surveys
group by 1, 2
union all
select 'simulations', user_email, count(*) from public.simulations group by 1, 2
union all
select 'certificates', user_email, count(*) from public.certificates group by 1, 2
order by 1, 2;

-- ── BLOQUE 3 · BORRADO (patrón autorizado: e2e.*@example.com) ──────────────
delete from public.surveys      where user_email like 'e2e.%@example.com';
delete from public.simulations  where user_email like 'e2e.%@example.com';
delete from public.certificates where user_email like 'e2e.%@example.com';

-- ── BLOQUE 3b · OPCIONAL: filas E2E con correo Gmail de las cuentas ────────
-- (36 en Integration el 31/12: 33 de ovanequi.integration.e2e@gmail.com +
--  3 de +usuario2). Descomenta estas líneas SOLO si quieres eliminarlas
--  también; vuelve a ejecutar el bloque 4 después.
-- delete from public.surveys      where user_email like 'ovanequi.%e2e%@gmail.com';
-- delete from public.simulations  where user_email like 'ovanequi.%e2e%@gmail.com';
-- delete from public.certificates where user_email like 'ovanequi.%e2e%@gmail.com';

-- ── BLOQUE 4 · CONTEO DESPUÉS ──────────────────────────────────────────────
-- Esperado: e2e_example_com = 0 en las tres tablas (y e2e_gmail = 0 si
-- ejecutaste el 3b). `total` solo debe haber bajado en lo borrado.
select 'surveys' as tabla,
       count(*) filter (where user_email like 'e2e.%@example.com')        as e2e_example_com,
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com') as e2e_gmail,
       count(*)                                                          as total
from public.surveys
union all
select 'simulations',
       count(*) filter (where user_email like 'e2e.%@example.com'),
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com'),
       count(*)
from public.simulations
union all
select 'certificates',
       count(*) filter (where user_email like 'e2e.%@example.com'),
       count(*) filter (where user_email like 'ovanequi.%e2e%@gmail.com'),
       count(*)
from public.certificates;

-- ── BLOQUE 5 · CUENTAS AUTH E2E (SOLO LECTURA — no borra nada) ─────────────
-- Las cuentas se borran A MANO: Dashboard → Authentication → Users →
-- buscar el correo → Delete (las tablas y las cuentas son cosas distintas;
-- hallazgo F). Este select solo lista las candidatas.
select email, created_at, last_sign_in_at, confirmation_sent_at
from auth.users
where email like 'ovanequi.%e2e%@gmail.com'
   or email like 'e2e.%@example.com'
order by email;
