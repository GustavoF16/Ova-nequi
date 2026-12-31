// Identidades E2E por ambiente (SOLO direcciones de correo; NUNCA contraseñas).
//
// - Una cuenta Gmail E2E propia por ambiente (identidades independientes).
// - La contraseña vigente NO vive en el repositorio: se suministra localmente
//   por variable de entorno `OVA_E2E_PASSWORD_<AMBIENTE>` (p. ej.
//   OVA_E2E_PASSWORD_INTEGRATION). Nunca se imprime ni se escribe en evidencias.
// - El segundo usuario de las pruebas usa un alias `+etiqueta` de la misma
//   cuenta (Gmail entrega todo en el mismo buzón; Supabase lo trata como otro
//   correo/usuario).
// - Las contraseñas AUXILIARES de la captura C1 (temporal y errónea) se
//   derivan de la vigente con PBKDF2: nada de material de contraseña en Git.

import { pbkdf2Sync } from 'node:crypto';

export const CUENTAS_E2E = Object.freeze({
  Integration: 'ovanequi.integration.e2e@gmail.com',
  Laboratory: 'ovanequi.laboratory.e2e@gmail.com',
  main: 'ovanequi.main.production.e2e@gmail.com'
});

/** Nombre de la variable de entorno con la contraseña E2E de un ambiente. */
export function variablePasswordPorAmbiente(ambiente) {
  return `OVA_E2E_PASSWORD_${String(ambiente).toUpperCase()}`;
}

/**
 * Lee la contraseña E2E vigente de la variable de entorno del ambiente.
 * Sin valor por defecto: si falta o está vacía, aborta con un mensaje que solo
 * nombra la variable (nunca un valor).
 */
export function resolverPasswordE2E(ambiente, env = process.env) {
  const variable = variablePasswordPorAmbiente(ambiente);
  const valor = env ? env[variable] : undefined;

  if (typeof valor !== 'string' || valor.trim().length === 0) {
    throw new Error(
      `Falta la variable de entorno ${variable} (contraseña E2E vigente de ${ambiente}). ` +
      'No se guarda en el repositorio ni en evidencias.'
    );
  }

  return valor.trim();
}

/**
 * Deriva las contraseñas AUXILIARES de la captura C1 a partir de la vigente:
 *   · `nueva`      → temporal que usa updateUser-con-sesion (etapa B)
 *   · `incorrecta` → errónea deliberada (signin-incorrecto y rate-limit)
 *
 * PBKDF2-SHA256 (100k iteraciones, sal = etiqueta fija): determinísticas —
 * la misma vigente produce siempre las mismas auxiliares, así una corrida
 * posterior puede auto-recuperar una interrumpida —, distintas de la vigente
 * por construcción e irreversibles (no la revelan). No queda ningún material
 * de contraseña en el repositorio.
 *
 * @param {string} actual contraseña E2E vigente (solo memoria/env)
 * @returns {{nueva: string, incorrecta: string}}
 */
export function derivarContrasenasCaptura(actual) {
  if (typeof actual !== 'string' || actual.length === 0) {
    throw new Error('Se requiere la contraseña E2E vigente para derivar las auxiliares de la captura C1');
  }

  const derivar = (etiqueta) =>
    pbkdf2Sync(actual, `ova-nequi-c1:${etiqueta}`, 100000, 32, 'sha256').toString('base64');

  const nueva = derivar('nueva');
  const incorrecta = derivar('incorrecta');
  if (nueva === actual || incorrecta === actual) {
    throw new Error('La derivación produjo la contraseña vigente (imposible); abortando');
  }

  return { nueva, incorrecta };
}

/** Construye un alias Gmail `local+etiqueta@dominio` a partir de la cuenta E2E. */
export function aliasE2E(email, etiqueta) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Email E2E inválido');
  }
  if (typeof etiqueta !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(etiqueta)) {
    throw new Error('La etiqueta del alias debe ser alfanumérica (sin @ ni espacios)');
  }

  const [local, domain] = email.split('@');
  return `${local}+${etiqueta}@${domain}`;
}

/** Segundo usuario de prueba: alias `+usuario2` de la misma cuenta Gmail. */
export function aliasSegundoUsuario(email) {
  return aliasE2E(email, 'usuario2');
}

/**
 * ¿El perfil local ya quedó vinculado con la sesión remota activa?
 * El login NO espera a Supabase (D6), así que el E2E debe esperar a que el
 * `vincular()` asíncrono persista `VINCULADA` + `remoteUserId` = uid de la
 * sesión antes de navegar a otra página.
 */
export function vinculacionCompletaEnPerfil(perfil, sesionUid) {
  return Boolean(
    perfil &&
    perfil.vinculacion === 'VINCULADA' &&
    typeof perfil.remoteUserId === 'string' &&
    perfil.remoteUserId.length > 0 &&
    typeof sesionUid === 'string' &&
    perfil.remoteUserId === sesionUid
  );
}
