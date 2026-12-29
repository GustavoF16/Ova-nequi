// Modo de preparación del segundo usuario E2E (alias +usuario2 de la cuenta
// Gmail del ambiente). Crea la identidad Auth del alias si no existe y clasifica
// la respuesta con la misma lógica que C1 (auth-probe-guards.mjs).
// Funciones puras probadas en scripts/lib/e2e-prepare.spec.mjs.

import { extraerObservadoSignUp, evaluarRegistroAuth } from './auth-probe-guards.mjs';

/** Referencia Supabase (subdominio) de una URL de proyecto. */
export function refDeUrl(url) {
  try {
    return new URL(url).hostname.split('.')[0] || null;
  } catch {
    return null;
  }
}

/**
 * Evalúa la respuesta del signUp del segundo usuario (alias):
 *  - observado      : { status, error_code, message, user_id, category, identidades,
 *                       correo_confirmado, sesion_disponible }
 *  - clasificacion  : { aceptada, cuentaExistente, usuarioCreado, correoConfirmado,
 *                       sesionDisponible, utilizable }
 *  - listoParaE2E   : la cuenta del alias es utilizable ya (sesión o correo confirmado)
 *  - codigoSalida   : 0 si se creó, ya existía o ya es utilizable; 1 si el signUp falló
 *  - siguientePaso  : texto guía para el usuario (sin secretos)
 */
export function evaluarPreparacionSegundoUsuario({ data, error } = {}) {
  const observado = extraerObservadoSignUp({ data, error });
  const clasificacion = evaluarRegistroAuth(observado);
  const listoParaE2E = clasificacion.utilizable === true;
  const creada = clasificacion.usuarioCreado === true;
  const existente = clasificacion.cuentaExistente === true;

  let siguientePaso;
  if (listoParaE2E) {
    siguientePaso = 'Cuenta del segundo usuario utilizable: se puede ejecutar el E2E web completo.';
  } else if (creada) {
    siguientePaso = 'Cuenta creada pendiente de confirmar: abre el buzón del alias, pulsa el enlace de confirmación de Supabase y verifica email_confirmed_at en Supabase (Authentication → Users / SQL) antes de ejecutar el E2E completo.';
  } else if (existente) {
    siguientePaso = 'La cuenta ya existe: si está confirmada y la contraseña es la vigente, el E2E puede usarla; si no, revisa Supabase → Authentication → Users.';
  } else {
    siguientePaso = 'No se creó la cuenta del segundo usuario: revisa error_code/message antes de repetir (no repetir automáticamente si es un límite).';
  }

  return {
    observado,
    clasificacion,
    listoParaE2E,
    codigoSalida: (creada || existente || listoParaE2E) ? 0 : 1,
    siguientePaso
  };
}

/**
 * Resumen imprimible del modo `--preparar-segundo-usuario` (sin contraseña ni
 * tokens; solo clasificación y UUID/sub no aplica aquí porque signUp no expone JWT).
 */
export function construirResumenPreparacion({ ambiente, url, email, data, error } = {}) {
  const { observado, clasificacion, listoParaE2E, codigoSalida, siguientePaso } =
    evaluarPreparacionSegundoUsuario({ data, error });

  return {
    modo: 'preparar-segundo-usuario',
    ambiente,
    proyectoRef: refDeUrl(url),
    email,
    status: observado.status,
    error_code: observado.error_code,
    message: observado.message,
    identidades: observado.identidades,
    clasificacion,
    listoParaE2E,
    siguientePaso,
    codigoSalida
  };
}
