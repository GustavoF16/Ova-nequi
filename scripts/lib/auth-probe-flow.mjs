// Flujo de la captura C1 en DOS ETAPAS independientes, separado de la
// ejecución remota: recibe un objeto `auth` con la interfaz de `client.auth`
// de supabase-js (o un doble sintético), una fábrica de clientes Auth para
// updateUser, una función para guardar el registro de limpieza y una de log.
//
//   ETAPA A — REGISTRO:
//     · registra la identidad en el archivo de limpieza ANTES del signUp
//     · ejecuta únicamente el signUp inicial (+ signUp existente/idempotencia
//       SOLO si la cuenta nueva quedó utilizable: precondición e límites)
//     · guarda la respuesta sanitizada y se detiene (para confirmar el correo
//       manualmente desde Gmail cuando Confirm email está activado)
//
//   ETAPA B — AUTENTICACIÓN:
//     · NO repite el signUp inicial
//     · verifica con signin-correcto que la cuenta tiene sesión (correo
//       confirmado + contraseña válida); si no, se detiene con evidencia
//     · si la cuenta quedó en la contraseña TEMPORAL de una corrida previa
//       interrumpida, la restaura antes de medir (auto-recuperación)
//     · ejecuta signin incorrecto/inexistente, updateUser con/sin sesión y
//       rate-limit (2.º intento solo si el 1.º no indicó límite)
//     · tras el cambio de updateUser-con-sesion RESTAURA la contraseña
//       vigente al instante: una corrida C1 jamás deja la cuenta desviada
//
// El catálogo conserva los 10 escenarios originales del diseño v10.
//
// Lo usan:
//  - scripts/auth-probe-capture.mjs     → ejecución real contra Integration
//  - scripts/simulate-auth-probe.mjs    → simulación local sin red
//  - scripts/lib/auth-probe-flow.spec.mjs → pruebas unitarias del flujo

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  sanitizarObjeto,
  verificarSinSecretos,
  verificarEvidencias
} from './auth-sanitize.mjs';
import {
  extraerObservadoSignUp,
  extraerObservadoOperacion,
  evaluarRegistroAuth,
  debeEjecutarSignUpsRepetidos,
  esLimiteDeSolicitudes,
  registrarCuentaPendienteLimpieza,
  actualizarCuentaPendienteLimpieza
} from './auth-probe-guards.mjs';
import {
  construirEvidenciaC1,
  construirMarkdownErrores,
  casoOmitido
} from './auth-probe-evidence.mjs';

/**
 * Contraseñas SINTÉTICAS para los dobles de prueba (fakes, spec y simulación
 * local). No son credenciales reales ni abren ninguna cuenta: en una corrida
 * real las contraseñas llegan obligatoriamente como el parámetro
 * `contrasenas` de `ejecutarCapturaC1`, que `auth-probe-capture.mjs` resuelve
 * desde `OVA_E2E_PASSWORD_<AMBIENTE>` (fuera del repo; ver lib/e2e-accounts.mjs).
 */
export const CONTRASENAS_SINTETICAS = Object.freeze({
  actual: 'sintetica-actual-c1',
  incorrecta: 'sintetica-incorrecta-c1',
  nueva: 'sintetica-nueva-c1'
});

/** Descripción de las dos etapas. */
export const ETAPAS_C1 = Object.freeze({
  A: 'registro',
  B: 'autenticacion'
});

/**
 * Catálogo ORIGINAL de los 10 escenarios del diseño v10 (id y etapa).
 * Se conserva íntegro: la evidencia siempre incluye los 10 (los no ejecutados
 * en la etapa en curso quedan marcados como omitidos con su motivo).
 */
export const CASOS_C1 = Object.freeze([
  { id: 'signup-nuevo', etapa: 'A', descripcion: 'signUp con email nuevo' },
  { id: 'signup-existente', etapa: 'A', descripcion: 'signUp con email ya registrado (idempotencia)' },
  { id: 'signin-correcto', etapa: 'B', descripcion: 'signIn con contraseña correcta' },
  { id: 'signin-incorrecto', etapa: 'B', descripcion: 'signIn con contraseña incorrecta' },
  { id: 'signin-inexistente', etapa: 'B', descripcion: 'signIn con email inexistente' },
  { id: 'updateUser-con-sesion', etapa: 'B', descripcion: 'updateUser con sesión activa' },
  { id: 'updateUser-sin-sesion', etapa: 'B', descripcion: 'updateUser sin sesión' },
  { id: 'idempotencia-signup', etapa: 'A', descripcion: 'signUp repetido (no debe duplicar)' },
  { id: 'rate-limit-1', etapa: 'B', descripcion: 'intento adicional (rate-limit)' },
  { id: 'rate-limit-2', etapa: 'B', descripcion: 'intento adicional (rate-limit)' }
]);

/** Casos del catálogo que pertenecen a una etapa. */
export function casosDeEtapa(etapa) {
  return CASOS_C1.filter((caso) => caso.etapa === etapa);
}

/** Error de la verificación P8 (la corrida aborta sin escribir evidencia). */
export class ErrorP8 extends Error {
  constructor(hallazgos, prefijo = 'P8 FALLÓ — no se escribe evidencia') {
    super(`${prefijo}: ${hallazgos.join(', ')}`);
    this.name = 'ErrorP8';
    this.hallazgos = hallazgos;
    this.exitCode = 2;
  }
}

/**
 * Crea la función que persiste el registro de cuentas E2E pendientes de
 * limpieza manual (siempre en el directorio indicado; en la simulación es un
 * directorio temporal).
 */
export function crearGuardadorRegistroLimpieza({ ruta, secretos = [] }) {
  return (email, resultado) => {
    let actual = { cuentas: [] };
    try {
      actual = JSON.parse(readFileSync(ruta, 'utf8'));
    } catch {
      actual = { cuentas: [] };
    }

    const actualizado = resultado === null
      ? registrarCuentaPendienteLimpieza(actual, email)
      : actualizarCuentaPendienteLimpieza(actual, email, resultado);
    const serializado = JSON.stringify(actualizado, null, 2);
    const verificacion = verificarSinSecretos(serializado, { secretos });
    if (!verificacion.ok) {
      throw new ErrorP8(verificacion.hallazgos, 'P8 FALLÓ — no se escribe el registro de limpieza');
    }

    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, serializado);
    return ruta;
  };
}

/**
 * Ejecuta la etapa A o B de la captura C1 y devuelve la evidencia construida y
 * verificada con P1–P8 (JSON y Markdown), lista para que el llamador la escriba.
 *
 * @param {object} opciones
 * @param {'A'|'B'} opciones.etapa              etapa independiente
 * @param {object} opciones.auth                cliente auth principal (supabase-js o doble)
 * @param {() => object} [opciones.crearClienteAuth] fábrica de clientes auth para updateUser
 * @param {string} opciones.proyecto            nombre del proyecto (Integration)
 * @param {string} opciones.email               cuenta E2E del proyecto
 * @param {{actual: string, incorrecta: string, nueva: string}} opciones.contrasenas
 *        obligatorio: contraseña vigente (`actual`), temporal de la etapa B
 *        (`nueva`) y errónea deliberada (`incorrecta`). Se resuelven en el
 *        caller desde el entorno; NUNCA se toman de constantes del repo.
 * @param {Array}  opciones.secretos            secretos tipados a redactar/verificar (P1–P8)
 * @param {(email: string, resultado: {status: number|null, error_code: string|null}|null) => string} [opciones.guardarRegistroLimpieza]
 *        obligatorio en la etapa A
 * @param {(mensaje: string) => void} [opciones.onLog]
 * @param {() => number} [opciones.ahora]       reloj inyectable
 */
export async function ejecutarCapturaC1({
  etapa,
  auth,
  crearClienteAuth = null,
  proyecto,
  email,
  contrasenas,
  secretos = [],
  guardarRegistroLimpieza = null,
  onLog = () => {},
  ahora = () => Date.now()
}) {
  if (!Object.prototype.hasOwnProperty.call(ETAPAS_C1, etapa)) {
    throw new Error(`Etapa no válida: ${etapa}`);
  }

  if (
    !contrasenas ||
    typeof contrasenas.actual !== 'string' || contrasenas.actual.length === 0 ||
    typeof contrasenas.nueva !== 'string' || contrasenas.nueva.length === 0 ||
    typeof contrasenas.incorrecta !== 'string' || contrasenas.incorrecta.length === 0
  ) {
    throw new Error(
      'Falta `contrasenas` = { actual, incorrecta, nueva }: se resuelven en el caller ' +
      'desde el entorno (OVA_E2E_PASSWORD_<AMBIENTE> + derivación); nunca del repo'
    );
  }
  if (contrasenas.nueva === contrasenas.actual || contrasenas.incorrecta === contrasenas.actual) {
    throw new Error(
      '`contrasenas`: `nueva` e `incorrecta` deben ser distintas de `actual` ' +
      '(GoTrue rechaza same_password y signin-incorrecto dejaría de fallar)'
    );
  }

  const { actual, incorrecta, nueva } = contrasenas;
  const fabricarClienteAuth = crearClienteAuth ?? (() => auth);
  const capturasPorCaso = new Map();

  const capturar = async (casoId, fn) => {
    const inicio = ahora();
    let observado;
    try {
      observado = await fn();
    } catch (error) {
      observado = {
        status: null,
        error_code: null,
        message: error?.message ?? String(error),
        user_id: null,
        category: 'error',
        identidades: null,
        correo_confirmado: false,
        sesion_disponible: false
      };
    }
    return {
      caso: casoId,
      duracionMs: ahora() - inicio,
      observado: sanitizarObjeto(observado, secretos)
    };
  };

  let registroInicial = null;
  let rutaLimpieza = null;

  if (etapa === 'A') {
    if (typeof guardarRegistroLimpieza !== 'function') {
      throw new Error('La etapa A requiere guardarRegistroLimpieza');
    }

    // ANTES de intentar signUp se registra el correo como pendiente de
    // verificación: si la corrida se interrumpe o la respuesta falla, el
    // registro se conserva para comprobar manualmente si la cuenta fue creada.
    guardarRegistroLimpieza(email, null);

    const signupNuevo = await capturar('signup-nuevo', async () => {
      const { data, error } = await auth.signUp({ email, password: actual });
      return extraerObservadoSignUp({ data, error });
    });
    capturasPorCaso.set('signup-nuevo', signupNuevo);

    rutaLimpieza = guardarRegistroLimpieza(email, {
      status: signupNuevo.observado?.status ?? null,
      error_code: signupNuevo.observado?.error_code ?? null
    });
    onLog(`Cuenta E2E registrada para limpieza manual: ${email} → ${rutaLimpieza}`);

    // Distingue: solicitud aceptada ≠ cuenta existente ≠ usuario creado ≠ correo confirmado ≠ sesión.
    registroInicial = evaluarRegistroAuth(signupNuevo.observado);
    onLog(
      `Registro inicial: aceptada=${registroInicial.aceptada} cuentaExistente=${registroInicial.cuentaExistente} ` +
      `usuarioCreado=${registroInicial.usuarioCreado} correoConfirmado=${registroInicial.correoConfirmado} ` +
      `sesionDisponible=${registroInicial.sesionDisponible} utilizable=${registroInicial.utilizable}`
    );

    // signUp existente e idempotencia: SOLO si la cuenta nueva quedó utilizable.
    // Con Confirm email activado (utilizable=false) se omiten y se documenta.
    if (debeEjecutarSignUpsRepetidos(registroInicial)) {
      capturasPorCaso.set('signup-existente', await capturar('signup-existente', async () => {
        const { data, error } = await auth.signUp({ email, password: actual });
        return extraerObservadoSignUp({ data, error });
      }));
      capturasPorCaso.set('idempotencia-signup', await capturar('idempotencia-signup', async () => {
        const { data, error } = await auth.signUp({ email, password: actual });
        return extraerObservadoSignUp({ data, error });
      }));
    }
  }

  if (etapa === 'B') {
    // signin-correcto es también la verificación de la precondición: si no hay
    // sesión (correo no confirmado, contraseña distinta o cuenta inexistente) se
    // aborta el resto sin hacer más peticiones.
    let sessionActiva = null;

    capturasPorCaso.set('signin-correcto', await capturar('signin-correcto', async () => {
      let respuesta = await auth.signInWithPassword({ email, password: actual });

      // Auto-recuperación: si `actual` no abre y la temporal `nueva` sí, la
      // cuenta quedó desviada por una corrida anterior interrumpida (cambió la
      // contraseña y no llegó a restaurarla). Se restaura `actual` y se vuelve
      // a intentar; la evidencia registra el intento final con la real.
      if (respuesta.error?.code === 'invalid_credentials') {
        const temporal = await auth.signInWithPassword({ email, password: nueva });
        if (!temporal.error && temporal.data?.session) {
          const restauracion = await auth.updateUser({ password: actual });
          if (!restauracion.error) {
            onLog(`Contraseña temporal detectada: restaurada la vigente para ${email}`);
            respuesta = await auth.signInWithPassword({ email, password: actual });
          } else {
            onLog(`Aviso: la auto-recuperación no pudo restaurar la contraseña (${restauracion.error.status ?? 'sin status'})`);
          }
        }
      }

      if (!respuesta.error && respuesta.data?.session) sessionActiva = respuesta.data.session;
      return extraerObservadoOperacion({ data: respuesta.data, error: respuesta.error });
    }));

    if (sessionActiva) {
      capturasPorCaso.set('signin-incorrecto', await capturar('signin-incorrecto', async () => {
        const { data, error } = await auth.signInWithPassword({ email, password: incorrecta });
        return extraerObservadoOperacion({ data, error });
      }));

      capturasPorCaso.set('signin-inexistente', await capturar('signin-inexistente', async () => {
        const { data, error } = await auth.signInWithPassword({
          email: `noexiste.${ahora()}@example.com`,
          password: actual
        });
        return extraerObservadoOperacion({ data, error });
      }));

      capturasPorCaso.set('updateUser-con-sesion', await capturar('updateUser-con-sesion', async () => {
        const c2 = fabricarClienteAuth();
        await c2.setSession({
          access_token: sessionActiva.access_token,
          refresh_token: sessionActiva.refresh_token
        });
        const { data, error } = await c2.updateUser({ password: nueva });

        // Restaura la contraseña vigente DE INMEDIATO (la misma sesión sigue
        // válida tras el cambio): la etapa B jamás deja la cuenta en la
        // temporal. Sin esto, cada corrida desviaba la cuenta E2E (así quedó
        // en NuevaClave9) y rompía los siguientes E2E.
        if (!error && data) {
          const restaurado = await c2.updateUser({ password: actual });
          if (restaurado.error) {
            onLog(
              `Aviso: la restauración inmediata de la contraseña falló (${restaurado.error.status ?? 'sin status'}); ` +
              'el signin-correcto de la próxima corrida la auto-recuperará'
            );
          } else {
            onLog('Contraseña restaurada tras el cambio de updateUser-con-sesion');
          }
        }

        return extraerObservadoOperacion({ data, error });
      }));

      capturasPorCaso.set('updateUser-sin-sesion', await capturar('updateUser-sin-sesion', async () => {
        const c2 = fabricarClienteAuth();
        const { data, error } = await c2.updateUser({ password: nueva });
        return extraerObservadoOperacion({ data, error });
      }));

      const rateLimit1 = await capturar('rate-limit-1', async () => {
        const { data, error } = await auth.signInWithPassword({ email, password: incorrecta });
        return extraerObservadoOperacion({ data, error });
      });
      capturasPorCaso.set('rate-limit-1', rateLimit1);

      // 2.º intento SOLO si el primero no indicó límite de solicitudes
      if (esLimiteDeSolicitudes(rateLimit1.observado)) {
        capturasPorCaso.set('rate-limit-2', casoOmitido(
          'rate-limit-2',
          'Omitido: límite de solicitudes alcanzado en rate-limit-1'
        ));
      } else {
        capturasPorCaso.set('rate-limit-2', await capturar('rate-limit-2', async () => {
          const { data, error } = await auth.signInWithPassword({ email, password: incorrecta });
          return extraerObservadoOperacion({ data, error });
        }));
      }
    }
  }

  // Completar el catálogo de 10: los casos no ejecutados en esta etapa quedan
  // como omitidos con su motivo (evidencia de la omisión).
  const motivoSinSignup = registroInicial
    ? 'Omitido: el signUp inicial no dejó una cuenta nueva utilizable ' +
      `(aceptada=${registroInicial.aceptada}, cuentaExistente=${registroInicial.cuentaExistente}, ` +
      `usuarioCreado=${registroInicial.usuarioCreado}, correoConfirmado=${registroInicial.correoConfirmado}, ` +
      `sesionDisponible=${registroInicial.sesionDisponible})`
    : 'Omitido: Etapa B no repite signUp (los escenarios de registro existente/idempotencia ' +
      'quedan documentados y condicionados a sus precondiciones)';

  const signinCorrecto = capturasPorCaso.get('signin-correcto');
  const motivoSinSesion = signinCorrecto
    ? 'Omitido: Etapa B sin sesión tras signin-correcto ' +
      `(${signinCorrecto.observado?.error_code ?? signinCorrecto.observado?.status ?? 'sin respuesta'}); ` +
      'confirma el correo o revisa la contraseña antes de repetir la Etapa B'
    : 'Omitido: Etapa A (solo registro); los escenarios de autenticación se ejecutan en la Etapa B';

  const capturas = CASOS_C1.map((caso) => {
    if (capturasPorCaso.has(caso.id)) {
      return capturasPorCaso.get(caso.id);
    }

    if (caso.etapa === 'A') {
      return casoOmitido(caso.id, motivoSinSignup);
    }

    // Caso B no ejecutado: en Etapa A (solo registro) o en Etapa B sin sesión
    return casoOmitido(caso.id, motivoSinSesion);
  });

  const limpieza = {
    cuentasAuthPendientes: [email],
    como: 'Supabase Dashboard → Authentication → Users → buscar el correo y eliminar la cuenta (tablas ≠ cuentas)',
    archivo: 'evidencias/e2e-auth-users-pending-cleanup.json'
  };

  // Estructura plana (sin observado.observado): el JSON y el Markdown se generan
  // con funciones puras probadas (auth-probe-evidence.mjs).
  let payload;
  try {
    payload = construirEvidenciaC1({
      etapa,
      proyecto,
      fecha: new Date().toISOString(),
      emailPrueba: email,
      registroInicial,
      capturas,
      limpieza,
      secretos
    });
  } catch (error) {
    if (typeof error?.message === 'string' && error.message.startsWith('P8 falló')) {
      throw new ErrorP8([error.message]);
    }
    throw error;
  }
  const serializado = JSON.stringify(payload, null, 2);
  const md = construirMarkdownErrores(payload);

  // P8 sobre AMBAS salidas (JSON y Markdown) y TODOS los secretos.
  const verificacion = verificarEvidencias({ json: serializado, md }, secretos);
  if (!verificacion.ok) {
    throw new ErrorP8(verificacion.hallazgos);
  }

  return { payload, serializado, md, registroInicial, rutaLimpieza };
}
