import { CUENTAS_E2E } from './e2e-accounts.mjs';

// Guardas del guion de captura C1 (auth-probe-capture.mjs).
// Funciones puras (sin I/O ni red) para poder probarlas localmente con vitest.
//
// Reglas:
//  - Ejecución RESTRINGIDA EXCLUSIVAMENTE al proyecto Integration
//    (veuiarvqulhtufdedbay). Otra referencia o proyecto aborta antes de crear
//    nada. Cada ejecución indica el proyecto con `--project Integration`.
//  - Las cuentas Gmail E2E son independientes por ambiente (CUENTAS_E2E); ahora
//    solo se autoriza la de Integration. Nunca se guardan contraseñas en el repo.
//  - Toda cuenta Auth que se intente crear queda registrada ANTES del signUp como
//    pendiente de verificación, y se actualiza su estado con la respuesta. Si la
//    solicitud falla o la corrida se interrumpe, el registro se conserva para
//    comprobar manualmente si la cuenta fue creada. La limpieza es manual:
//    Supabase Dashboard → Authentication → Users (tablas ≠ cuentas, §15.2).

/**
 * Cuenta Gmail E2E propia de cada ambiente (solo direcciones; sin contraseñas).
 * Fuente única: scripts/lib/e2e-accounts.mjs (compartida con las suites E2E).
 * Cada ambiente tiene su identidad independiente para no mezclar evidencias.
 * Las de Laboratory y main quedan reservadas para cuando se autoricen.
 */
export { CUENTAS_E2E };

/** Único proyecto autorizado para ejecutar la captura C1 en esta etapa. */
export const PROYECTO_CAPTURA = 'Integration';

/** Referencia Supabase del proyecto autorizado (identificador exacto). */
export const PROYECTO_REF_AUTORIZADO = 'veuiarvqulhtufdedbay';

/** Proyectos actualmente autorizados (solo Integration). */
export const PROYECTOS_CAPTURA = Object.freeze([PROYECTO_CAPTURA]);

/** Etapas independientes de la captura C1. */
export const ETAPAS_CAPTURA = Object.freeze(['A', 'B']);

/**
 * Resuelve la etapa de la captura desde `argv`.
 * OBLIGATORIO: `--etapa A` (registro: solo signUp) o `--etapa B`
 * (autenticación: sin repetir el registro inicial).
 */
export function resolverEtapaCaptura(argv = []) {
  const idx = argv.indexOf('--etapa');
  const solicitado = idx >= 0 ? argv[idx + 1] : undefined;

  if (!ETAPAS_CAPTURA.includes(solicitado)) {
    throw new Error('Debes indicar --etapa A (registro) o --etapa B (autenticación)');
  }

  return solicitado;
}

/** Estados de una cuenta E2E en el registro de limpieza. */
export const ESTADO_CUENTA = {
  /** Escrito antes de intentar signUp; aún no se sabe si la cuenta existe. */
  VERIFICACION_PENDIENTE: 'verificacion-pendiente',
  /** signUp respondió 200: la cuenta existe y debe eliminarse manualmente. */
  PENDIENTE_LIMPIEZA: 'pendiente-limpieza',
  /** signUp falló o no respondió: el registro se conserva para revisión manual. */
  REVISAR_MANUALMENTE: 'revisar-manualmente'
};

/**
 * Resuelve el proyecto de la captura desde `argv`.
 * OBLIGATORIO: `--project Integration`. Solo Integration
 * (veuiarvqulhtufdedbay) está autorizado; cualquier otro valor o la ausencia
 * del parámetro aborta.
 */
export function resolverProyectoCaptura(argv = []) {
  const idx = argv.indexOf('--project');
  const solicitado = idx >= 0 ? argv[idx + 1] : undefined;

  if (!solicitado) {
    throw new Error(`Debes indicar --project ${PROYECTO_CAPTURA} (único proyecto autorizado para C1)`);
  }

  if (solicitado !== PROYECTO_CAPTURA) {
    throw new Error(
      `La captura C1 solo está autorizada para ${PROYECTO_CAPTURA} (${PROYECTO_REF_AUTORIZADO}); se pidió: ${solicitado}`
    );
  }

  return PROYECTO_CAPTURA;
}

/**
 * Comprueba que la URL configurada para el proyecto corresponde EXACTAMENTE a
 * la referencia autorizada (veuiarvqulhtufdedbay.supabase.co). No basta el
 * nombre visible del proyecto en Supabase.
 */
export function validarProyectoRef(proyecto, url) {
  if (proyecto !== PROYECTO_CAPTURA) {
    throw new Error(`Proyecto no autorizado para la captura: ${proyecto}. Solo ${PROYECTO_CAPTURA} (${PROYECTO_REF_AUTORIZADO}).`);
  }

  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    host = '';
  }

  if (host !== `${PROYECTO_REF_AUTORIZADO}.supabase.co`) {
    throw new Error(
      `La URL de ${proyecto} no corresponde al proyecto autorizado ${PROYECTO_REF_AUTORIZADO}: ${host || url}`
    );
  }

  return url;
}

/** Valida el formato general de un email. */
export function validarEmailCaptura(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('El email de captura no tiene un formato válido');
  }

  return email;
}

/**
 * Email E2E que corresponde al proyecto: el configurado en CUENTAS_E2E.
 * Solo se autoriza el proyecto Integration. Si se pasa un email explícito,
 * debe coincidir EXACTAMENTE con el del proyecto (no se mezclan identidades).
 */
export function resolverEmailCaptura(proyecto, emailSolicitado) {
  if (proyecto !== PROYECTO_CAPTURA) {
    throw new Error(`Proyecto no autorizado para la captura: ${proyecto}. Solo ${PROYECTO_CAPTURA} (${PROYECTO_REF_AUTORIZADO}).`);
  }

  const esperado = CUENTAS_E2E[proyecto];

  if (emailSolicitado && emailSolicitado !== esperado) {
    throw new Error(
      `El email de la captura para ${proyecto} debe ser ${esperado}; se pidió: ${emailSolicitado}`
    );
  }

  return validarEmailCaptura(esperado);
}

/**
 * Añade (sin duplicar) una cuenta Auth al registro con estado
 * `verificacion-pendiente`. Se llama ANTES de intentar signUp.
 */
export function registrarCuentaPendienteLimpieza(registro, email, fecha = new Date().toISOString()) {
  const cuentas = Array.isArray(registro?.cuentas) ? registro.cuentas : [];

  if (cuentas.some((cuenta) => cuenta.email === email)) {
    return { ...registro, cuentas };
  }

  const nueva = {
    email,
    origen: 'auth-probe-capture (C1)',
    registrada: fecha,
    actualizada: fecha,
    estado: ESTADO_CUENTA.VERIFICACION_PENDIENTE,
    resultadoSignUp: null,
    comoLimpiar:
      'Supabase Dashboard → Authentication → Users → buscar el correo y eliminar la cuenta ' +
      '(las tablas no se tocan: la captura no escribe filas)'
  };

  return {
    actualizado: fecha,
    cuentas: [...cuentas, nueva]
  };
}

/**
 * Actualiza el estado de una cuenta E2E con el resultado observado del signUp:
 *  - status 200                → `pendiente-limpieza` (la cuenta existe)
 *  - error / sin respuesta     → `revisar-manualmente` (pudo crearse o no;
 *                                  el registro se CONSERVA y no se borra nunca)
 * Si el email no estaba registrado, lo registra antes de actualizar.
 */
export function actualizarCuentaPendienteLimpieza(
  registro,
  email,
  resultadoSignUp = null,
  fecha = new Date().toISOString()
) {
  const base = registrarCuentaPendienteLimpieza(registro, email, fecha);
  const creada = resultadoSignUp?.status === 200;
  const estado = creada
    ? ESTADO_CUENTA.PENDIENTE_LIMPIEZA
    : ESTADO_CUENTA.REVISAR_MANUALMENTE;

  const cuentas = base.cuentas.map((cuenta) => cuenta.email === email
    ? {
        ...cuenta,
        estado,
        actualizada: fecha,
        resultadoSignUp: {
          status: resultadoSignUp?.status ?? null,
          error_code: resultadoSignUp?.error_code ?? null
        }
      }
    : cuenta);

  return {
    actualizado: fecha,
    cuentas
  };
}

/**
 * Transforma la respuesta cruda de `client.auth.signUp()` (supabase-js v2:
 * `{ data: { user, session }, error }`) en el objeto `observado` de la captura.
 *
 * Es la ÚNICA conversión de la respuesta y se prueba localmente con respuestas
 * representativas:
 *  - `identidades`      = user.identities.length (0 = usuario ofuscado de email ya existente)
 *  - `correo_confirmado` = user.email_confirmed_at || user.confirmed_at
 *  - `sesion_disponible` = Boolean(session)
 *
 * Esos tres campos viajan en `observado` a través de `capturar()` (sanitizarObjeto
 * NO los redacta: ni sus nombres ni sus valores coinciden con claves sensibles)
 * y llegan intactos a `evaluarRegistroAuth()`. Después, `construirEvidenciaC1`
 * aplica P2 y solo escribe status/error_code/message/category en la evidencia;
 * la clasificación se guarda aparte en `registroInicial`.
 */
export function extraerObservadoSignUp({ data, error } = {}) {
  return {
    status: statusDeRespuesta(error),
    error_code: error?.code ?? null,
    message: error?.message ?? null,
    user_id: data?.user?.id ?? null,
    category: error ? 'error' : 'ok',
    identidades: Array.isArray(data?.user?.identities) ? data.user.identities.length : null,
    correo_confirmado: Boolean(data?.user?.email_confirmed_at || data?.user?.confirmed_at),
    sesion_disponible: Boolean(data?.session)
  };
}

/** Status HTTP real del error de supabase-js si viene; si no, 400; éxito = 200. */
function statusDeRespuesta(error) {
  if (!error) return 200;
  return typeof error.status === 'number' ? error.status : 400;
}

/**
 * Transformación de una operación Auth distinta de signUp (signInWithPassword,
 * updateUser): { data: { user, session }, error } → observado.
 */
export function extraerObservadoOperacion({ data, error } = {}) {
  return {
    status: statusDeRespuesta(error),
    error_code: error?.code ?? null,
    message: error?.message ?? null,
    user_id: data?.user?.id ?? null,
    category: error ? 'error' : 'ok'
  };
}

/**
 * Clasifica la respuesta del signUp en estados que NO son equivalentes:
 *  - aceptada         : HTTP 200 (Supabase aceptó la solicitud)
 *  - cuentaExistente  : el email ya tiene cuenta (error `user_already_exists`
 *                        o usuario ofuscado con `identities: []`)
 *  - usuarioCreado    : vino `user.id` y no es el usuario ofuscado
 *                        (identities con al menos 1 elemento, o sin dato)
 *  - correoConfirmado : `user.email_confirmed_at` / `confirmed_at` presente
 *  - sesionDisponible : `session` presente (supabase-js la devuelve si puede)
 *
 * `utilizable` = usuarioCreado && (sesionDisponible || correoConfirmado).
 * Con confirmación de correo activada y sin confirmar, el registro puede estar
 * aceptado y el usuario creado, pero la cuenta NO es utilizable todavía: C1 no
 * debe marcar esos escenarios como satisfactorios ni ejecutar signUp repetidos.
 */
export function evaluarRegistroAuth(resultadoSignUp) {
  const r = resultadoSignUp ?? {};
  const aceptada = r.status === 200;
  const errorCode = typeof r.error_code === 'string' ? r.error_code : null;

  const identidades = r.identidades;
  const usuarioOfuscado = identidades === 0;
  const cuentaExistente = errorCode === 'user_already_exists' || usuarioOfuscado;

  const noOfuscado = identidades === null || identidades === undefined || identidades > 0;
  const usuarioCreado = aceptada && Boolean(r.user_id) && noOfuscado;
  const correoConfirmado = Boolean(r.correo_confirmado);
  const sesionDisponible = Boolean(r.sesion_disponible);

  return {
    aceptada,
    cuentaExistente,
    usuarioCreado,
    correoConfirmado,
    sesionDisponible,
    utilizable: usuarioCreado && (sesionDisponible || correoConfirmado)
  };
}

/**
 * ¿Se pueden ejecutar los signUp repetidos (`signup-existente` / `idempotencia-signup`)?
 * Solo cuando el signUp inicial dejó una cuenta NUEVA utilizable (aceptada,
 * usuario creado y con correo confirmado o sesión). Si la cuenta ya existía, si
 * falta confirmar el correo o si falló, no se gastan más solicitudes de registro.
 */
export function debeEjecutarSignUpsRepetidos(registroInicial) {
  return registroInicial?.utilizable === true;
}

/**
 * ¿La respuesta indica un límite de solicitudes (HTTP 429 o código *_rate_limit)?
 * Si es así NO se repite el siguiente intento de rate-limit.
 */
export function esLimiteDeSolicitudes(resultado) {
  return resultado?.status === 429 || /rate_limit/i.test(String(resultado?.error_code ?? ''));
}
