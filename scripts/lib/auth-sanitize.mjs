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

const CLAVES_SENSIBLES = /password|passwd|pwd|access_token|refresh_token|authorization|apikey|api_key|token/i;

/**
 * Redacta secretos de un texto libre. `secretos` = valores concretos a ocultar
 * (contraseña del caso, clave anon completa, etc.).
 */
export function redactarTexto(texto, secretos = []) {
  if (typeof texto !== 'string') return texto;
  let out = texto;
  out = out.replace(PATRON_JWT, '[REDACTED]');
  out = out.replace(PATRON_CLAVE_SUPABASE, '[REDACTED]');
  for (const secreto of secretos) {
    if (!secreto) continue;
    const escapado = String(secreto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
 */
export function verificarSinSecretos(texto, contexto = {}) {
  const hallazgos = [];
  const { password, anonKey } = contexto;
  if (typeof texto !== 'string') texto = JSON.stringify(texto ?? '');
  if (/eyJ/.test(texto)) hallazgos.push('JWT (eyJ)');
  if (/refresh_token/i.test(texto)) hallazgos.push('refresh_token');
  if (/access_token/i.test(texto)) hallazgos.push('access_token');
  if (password && texto.includes(password)) hallazgos.push('contraseña del caso');
  if (anonKey && texto.includes(anonKey)) hallazgos.push('clave anon completa');
  return { ok: hallazgos.length === 0, hallazgos };
}

/**
 * Construye una captura sanitizada a partir de una respuesta cruda.
 * `secretos` = valores a ocultar (contraseña del caso, clave anon, etc.).
 */
export function construirCapturaSanitizada({ caso, esperado, observado, secretos = [] }) {
  const captura = {
    caso,
    esperado,
    observado: sanitizarObjeto(observado, secretos),
    fecha: new Date().toISOString()
  };
  const serializado = JSON.stringify(captura);
  const verificacion = verificarSinSecretos(serializado, {
    password: secretos.find((s) => s && s.length >= 6 && !s.startsWith('sb_')),
    anonKey: secretos.find((s) => s && s.startsWith('sb_'))
  });
  if (!verificacion.ok) {
    throw new Error(`P8 falló: ${verificacion.hallazgos.join(', ')}`);
  }
  return captura;
}
