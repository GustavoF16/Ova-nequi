// Identidades E2E por ambiente (SOLO direcciones de correo; NUNCA contraseñas).
//
// - Una cuenta Gmail E2E propia por ambiente (identidades independientes).
// - La contraseña vigente NO vive en el repositorio: se suministra localmente
//   por variable de entorno `OVA_E2E_PASSWORD_<AMBIENTE>` (p. ej.
//   OVA_E2E_PASSWORD_INTEGRATION). Nunca se imprime ni se escribe en evidencias.
// - El segundo usuario de las pruebas usa un alias `+etiqueta` de la misma
//   cuenta (Gmail entrega todo en el mismo buzón; Supabase lo trata como otro
//   correo/usuario).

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
