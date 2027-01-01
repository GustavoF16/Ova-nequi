// Clasificación de la cabecera Authorization y del body de las escrituras E2E
// (POST /rest/v1/surveys|simulations|certificates), SIN conservar el JWT.
// Funciones puras probadas en vitest (scripts/lib/e2e-auth-request.spec.mjs).

/** Decodifica el payload de un JWT (sin verificar firma). null si no es JWT. */
export function decodificarJwtPayload(token) {
  if (typeof token !== 'string' || token.length === 0) {
    return null;
  }

  const partes = token.split('.');
  if (partes.length !== 3) {
    return null;
  }

  try {
    const base64 = partes[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(base64, 'base64').toString('utf8');
    const payload = JSON.parse(json);
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch {
    return null;
  }
}

/**
 * Resume una escritura: si venía con Bearer JWT, si era la clave anon, el `sub`
 * del JWT y el `user_id` del body, y si coinciden. NUNCA devuelve el token.
 */
export function resumirAutorizacion({ authorization, body, anonKey } = {}) {
  const texto = typeof authorization === 'string' ? authorization : '';
  const bearer = texto.startsWith('Bearer ');
  const token = bearer ? texto.slice('Bearer '.length).trim() : '';
  const payload = decodificarJwtPayload(token);

  const bodyUserId = body && typeof body === 'object' && typeof body.user_id === 'string'
    ? body.user_id
    : null;
  const jwtSub = typeof payload?.sub === 'string' ? payload.sub : null;

  return {
    bearer,
    esClaveAnon: token.length > 0 && token === anonKey,
    esJwt: payload !== null,
    jwtSub,
    bodyUserId,
    coincideSubUserId: Boolean(jwtSub) && jwtSub === bodyUserId
  };
}
