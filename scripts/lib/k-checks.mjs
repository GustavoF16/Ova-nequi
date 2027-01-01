// Comprobaciones K1–K5 (paso 0) — funciones puras (U22, U23).
//
// Uso: importar en e2e-check-projects.mjs. Las funciones son puras (sin I/O, sin
// red) para poder probarlas en vitest (entorno node) sin tocar Supabase.
//
// Reglas (O5 + P2):
//  - Identificar el tipo de clave PRIMERO; solo decodificar si es JWT.
//  - Nunca rechazar una clave pública válida por no ser JWT.
//  - La decodificación local es COHERENCIA PRELIMINAR, no prueba criptográfica.
//  - La correspondencia clave↔proyecto se concluye con la EVIDENCIA COMBINADA
//    (a) URL/ref esperado + (b) tipo de clave + (c) respuestas del servidor +
//    (d) configuración esperada. La aceptación por endpoints (PASO 4) es
//    necesaria pero NO suficiente por sola.

const TIPOS = ['jwt-legacy', 'publishable', 'unknown'];

export function identificarTipoClave(clave) {
  if (typeof clave !== 'string' || clave.trim() === '') {
    return { tipo: 'unknown', decodificable: false };
  }
  const partes = clave.split('.');
  if (partes.length === 3 && partes.every((p) => p.length > 0)) {
    return { tipo: 'jwt-legacy', decodificable: true };
  }
  if (clave.startsWith('sb_publishable_')) {
    return { tipo: 'publishable', decodificable: false };
  }
  return { tipo: 'unknown', decodificable: false };
}

export function decodificarJwtPayload(clave) {
  const info = identificarTipoClave(clave);
  if (info.tipo !== 'jwt-legacy') return null;
  const partes = clave.split('.');
  try {
    const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    const parsed = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Claims disponibles (si existen). Claim ausente → null (no se inventa).
export function extraerClaims(clave) {
  const payload = decodificarJwtPayload(clave);
  if (!payload) return null;
  return {
    ref: payload.ref ?? null,
    iss: payload.iss ?? null,
    exp: typeof payload.exp === 'number' ? payload.exp : null,
    role: payload.role ?? null
  };
}

export function refCoincide(clave, refEsperado) {
  const claims = extraerClaims(clave);
  if (!claims || claims.ref === null) return { aplicable: false, coincide: null };
  return { aplicable: true, coincide: claims.ref === refEsperado };
}

export function expVigente(clave, ahoraMs = Date.now()) {
  const claims = extraerClaims(clave);
  if (!claims || claims.exp === null) return { aplicable: false, vigente: null };
  return { aplicable: true, vigente: claims.exp * 1000 > ahoraMs };
}

// EVIDENCIA COMBINADA (P2): los 4 elementos deben ser coherentes.
export function validarCombinado({ refEsperado, tipoClave, respuestasServidor, configEsperada }) {
  const incoherencias = [];
  if (!refEsperado) incoherencias.push('ref-esperado-ausente');
  if (!TIPOS.includes(tipoClave)) incoherencias.push('tipo-no-identificado');
  const aceptado = respuestasServidor?.aceptado === true;
  const credencial401 = respuestasServidor?.status401 === true;
  if (!aceptado && !credencial401) incoherencias.push('sin-aceptacion-ni-401');
  if (!configEsperada?.coincidente) incoherencias.push('config-no-coincidente');
  return { ok: incoherencias.length === 0, incoherencias };
}

// K5: clasificación de errores (2.6.3). Devuelve una etiqueta de diagnóstico.
export function clasificarError({
  networkError,
  status,
  body,
  keyType,
  combinadoCoherente,
  endpoint,
  sostenido,
  mensajePausa,
  hipotesisDifiere
}) {
  const bodyStr = typeof body === 'string' ? body : JSON.stringify(body ?? '');
  if (networkError) {
    const msg = String(networkError?.message ?? networkError ?? '');
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout|fetch failed|ECONNRESET/i.test(msg)) {
      return 'sin-red-local';
    }
  }
  if (status === 401) {
    if (/invalid api key|invalid jwt/i.test(bodyStr)) return 'credencial-incorrecta';
    // En /rest/v1/ un 401 es rechazo por RLS (esperado), no anomalía de clave.
    if (endpoint === 'rest') return 'rest-responde';
    if (combinadoCoherente) return 'anomalia-grave';
    return 'credencial-incorrecta';
  }
  if (mensajePausa || (sostenido && (status === 404 || (status >= 500 && status < 600)))) {
    return 'proyecto-pausado-o-caido';
  }
  if (hipotesisDifiere) return 'contrastar-y-ajustar';
  if (keyType === 'publishable' && status === 200) return 'configuracion-publica-valida';
  if (endpoint === 'health' && status === 200) return 'auth-disponible';
  if (endpoint === 'rest' && status === 200) return 'rest-responde';
  if (status === 200) return 'auth-disponible';
  return 'contrastar-y-ajustar';
}

// Declaración de límite (PASO 5) — obligatoria en la evidencia.
export const DECLARACION_LIMITE =
  'La comprobación local de claims (PASO 2) es COHERENCIA PRELIMINAR, no prueba ' +
  'criptográfica. La aceptación del servidor (PASO 4) confirma la clave EN ESE ' +
  'CONTEXTO, no valida por sí sola todos los claims. La EVIDENCIA OPERATIVA DE ' +
  'CORRESPONDENCIA clave↔proyecto es la COMBINACIÓN de: (a) URL/ref del proyecto ' +
  'esperado, (b) tipo de clave identificado, (c) respuestas del servidor en los ' +
  'endpoints, (d) configuración esperada (environments.json/dashboard).';

export const TIPOS_CLAVE = TIPOS;
