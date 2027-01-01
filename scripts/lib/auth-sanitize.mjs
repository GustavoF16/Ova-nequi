// Sanitización de evidencias de autenticación (5.7.1 P1–P8, condición O2).
//
// Uso: importar en scripts/*-capture.mjs y aplicar SIEMPRE antes de escribir
// evidencias a disco. Las funciones son puras (sin I/O) para poder probarlas
// (U21) sin tocar red ni sistema de archivos.
//
// Regla de oro (P8): si la verificación final detecta un secreto, la corrida
// FALLA: no se escribe nada y se aborta.

/** Patrones de secreto (JWT, claves Supabase publicables, tokens). */
export const PATRON_JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
export const PATRON_CLAVE_SUPABASE = /sb_[A-Za-z0-9_-]{20,}/g;

/** Patrón NO global (para .test sin estado) de claves Supabase modernas. */
const CLAVE_SUPABASE_DETECCION = /sb_[A-Za-z0-9_-]{20,}/;

/**
 * Tipos explícitos de secreto. La clasificación de los hallazgos usa el TIPO
 * declarado, nunca el prefijo del valor: una clave anon heredada es un JWT
 * (`eyJ…`) y debe contarse como clave, no como contraseña; y un formato nuevo
 * de credencial sigue detectándose aunque no se conozca su prefijo.
 */
export const TIPO_SECRETO = {
  PASSWORD: 'password',
  CLAVE_SUPABASE: 'clave-supabase',
  /** Sin tipo declarado o tipo no reconocido: se detecta igual, con etiqueta genérica. */
  DESCONOCIDO: 'desconocido'
};

const TIPOS_CONOCIDOS = Object.values(TIPO_SECRETO);

/**
 * Normaliza una lista de secretos a `{ valor, tipo }`.
 * Acepta strings (tipo desconocido) u objetos `{ valor, tipo }`.
 */
export function normalizarSecretos(secretos = []) {
  const salida = [];

  for (const entrada of secretos ?? []) {
    if (typeof entrada === 'string') {
      if (entrada.length > 0) {
        salida.push({ valor: entrada, tipo: TIPO_SECRETO.DESCONOCIDO });
      }
      continue;
    }

    if (entrada && typeof entrada === 'object' && typeof entrada.valor === 'string' && entrada.valor.length > 0) {
      const tipo = TIPOS_CONOCIDOS.includes(entrada.tipo) ? entrada.tipo : TIPO_SECRETO.DESCONOCIDO;
      salida.push({ valor: entrada.valor, tipo });
    }
  }

  return salida;
}

const CLAVES_SENSIBLES = /password|passwd|pwd|access_token|refresh_token|authorization|apikey|api_key|token/i;

/**
 * Redacta secretos de un texto libre. `secretos` = valores concretos a ocultar
 * (strings o `{ valor, tipo }`): contraseñas, clave anon, etc.
 */
export function redactarTexto(texto, secretos = []) {
  if (typeof texto !== 'string') return texto;
  let out = texto;
  out = out.replace(PATRON_JWT, '[REDACTED]');
  out = out.replace(PATRON_CLAVE_SUPABASE, '[REDACTED]');
  for (const secreto of normalizarSecretos(secretos)) {
    const escapado = secreto.valor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(escapado, 'g'), '[REDACTED]');
  }
  return out;
}

/**
 * Recorre un objeto/array y redacta:
 *  - claves sensibles → valor "[REDACTED]" (P3/P4/P5)
 *  - strings con JWT/claves Supabase/secretos → "[REDACTED]" (P4)
 * P1–P8: nunca se guardan contraseñas, tokens ni cabeceras.
 */
export function sanitizarObjeto(objeto, secretos = []) {
  if (objeto === null || objeto === undefined) return objeto;
  if (typeof objeto === 'string') return redactarTexto(objeto, secretos);
  if (Array.isArray(objeto)) return objeto.map((item) => sanitizarObjeto(item, secretos));
  if (typeof objeto === 'object') {
    const salida = {};
    for (const [clave, valor] of Object.entries(objeto)) {
      if (CLAVES_SENSIBLES.test(clave)) {
        salida[clave] = '[REDACTED]';
      } else {
        salida[clave] = sanitizarObjeto(valor, secretos);
      }
    }
    return salida;
  }
  return objeto;
}

/**
 * P2: de una respuesta cruda se extraen SOLO los campos permitidos
 * (status, error_code/msg, categoría). Nada más.
 */
export function camposPermitidos(respuesta) {
  const r = respuesta && typeof respuesta === 'object' ? respuesta : {};
  return {
    status: r.status ?? r.statusCode ?? null,
    error_code: r.error_code ?? r.code ?? null,
    message: r.message ?? r.msg ?? null,
    category: r.category ?? null
  };
}

/**
 * P8: verificación final. Devuelve { ok, hallazgos }.
 * Si hallazgos.length > 0 la corrida DEBE fallar y no escribir evidencia.
 *
 * `contexto.secretos` = TODOS los valores concretos a buscar
 * (strings o `{ valor, tipo }`). También se admiten `contexto.contrasenas`,
 * `contexto.clavesSupabase` y, por compatibilidad, `contexto.password` y
 * `contexto.anonKey`. Se comprueba CADA secreto, sea cual sea su tipo/forma.
 * El tipo solo decide la etiqueta del hallazgo (p. ej. una clave anon heredada
 * con forma de JWT se etiqueta como JWT + clave anon, nunca como contraseña).
 */
export function verificarSinSecretos(texto, contexto = {}) {
  const hallazgos = [];
  if (typeof texto !== 'string') texto = JSON.stringify(texto ?? '');
  if (/eyJ/.test(texto)) hallazgos.push('JWT (eyJ)');
  if (/refresh_token/i.test(texto)) hallazgos.push('refresh_token');
  if (/access_token/i.test(texto)) hallazgos.push('access_token');
  if (CLAVE_SUPABASE_DETECCION.test(texto)) hallazgos.push('clave Supabase (sb_)');

  const secretos = normalizarSecretos([
    ...(Array.isArray(contexto.secretos) ? contexto.secretos : []),
    ...(Array.isArray(contexto.contrasenas)
      ? contexto.contrasenas.map((valor) => ({ valor, tipo: TIPO_SECRETO.PASSWORD }))
      : []),
    ...(Array.isArray(contexto.clavesSupabase)
      ? contexto.clavesSupabase.map((valor) => ({ valor, tipo: TIPO_SECRETO.CLAVE_SUPABASE }))
      : []),
    ...(contexto.password ? [{ valor: contexto.password, tipo: TIPO_SECRETO.PASSWORD }] : []),
    ...(contexto.anonKey ? [{ valor: contexto.anonKey, tipo: TIPO_SECRETO.CLAVE_SUPABASE }] : [])
  ]);

  // Se comprueba el valor de TODOS los secretos, sin filtrar por prefijo.
  if (secretos.some((s) => s.tipo === TIPO_SECRETO.CLAVE_SUPABASE && texto.includes(s.valor))) {
    hallazgos.push('clave anon completa');
  }
  if (secretos.some((s) => s.tipo === TIPO_SECRETO.PASSWORD && texto.includes(s.valor))) {
    hallazgos.push('contraseña del caso');
  }
  if (secretos.some((s) => s.tipo === TIPO_SECRETO.DESCONOCIDO && texto.includes(s.valor))) {
    hallazgos.push('secreto del caso');
  }

  return { ok: hallazgos.length === 0, hallazgos };
}

/**
 * P8 sobre varias evidencias a la vez (p. ej. JSON y Markdown): si un secreto
 * aparece en CUALQUIERA, `ok` es false y los hallazgos indican el archivo.
 */
export function verificarEvidencias(evidencias, secretos = []) {
  const hallazgos = [];
  for (const [nombre, texto] of Object.entries(evidencias ?? {})) {
    const resultado = verificarSinSecretos(texto, { secretos });
    if (!resultado.ok) {
      for (const hallazgo of resultado.hallazgos) {
        hallazgos.push(`${nombre}: ${hallazgo}`);
      }
    }
  }
  return { ok: hallazgos.length === 0, hallazgos };
}

/**
 * Construye una captura sanitizada a partir de una respuesta cruda.
 * `secretos` = valores a ocultar (contraseñas del caso, clave anon, etc.).
 * La verificación P8 final comprueba TODOS los secretos.
 */
export function construirCapturaSanitizada({ caso, esperado, observado, secretos = [] }) {
  const captura = {
    caso,
    esperado,
    observado: sanitizarObjeto(observado, secretos),
    fecha: new Date().toISOString()
  };
  const serializado = JSON.stringify(captura);
  const verificacion = verificarSinSecretos(serializado, { secretos });
  if (!verificacion.ok) {
    throw new Error(`P8 falló: ${verificacion.hallazgos.join(', ')}`);
  }
  return captura;
}
