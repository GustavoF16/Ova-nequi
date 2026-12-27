import { describe, it, expect } from 'vitest';
import {
  identificarTipoClave,
  decodificarJwtPayload,
  extraerClaims,
  refCoincide,
  expVigente,
  validarCombinado,
  clasificarError,
  DECLARACION_LIMITE
} from './k-checks.mjs';

// U23 — K2 en 5 pasos: identificación de tipo de clave + evidencia combinada (O5 + P2)

describe('U23 identificación de tipo de clave (K2 PASO 1–3)', () => {
  it('JWT heredada: 3 segmentos → jwt-legacy, decodificable', () => {
    const r = identificarTipoClave('eyJhbGciOiJIUzI1NiJ9.eyJyZWYiOiJhYmMifQ.sig');
    expect(r.tipo).toBe('jwt-legacy');
    expect(r.decodificable).toBe(true);
  });

  it('publicable moderna: sb_publishable_ → publishable, NO decodificable', () => {
    const r = identificarTipoClave('sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD');
    expect(r.tipo).toBe('publishable');
    expect(r.decodificable).toBe(false);
  });

  it('desconocida: formato no reconocido → unknown, NO se rechaza', () => {
    const r = identificarTipoClave('clave-rara-sin-formato');
    expect(r.tipo).toBe('unknown');
    expect(r.decodificable).toBe(false);
  });

  it('vacía/nula → unknown (nunca se rechaza por formato)', () => {
    expect(identificarTipoClave('').tipo).toBe('unknown');
    expect(identificarTipoClave(null).tipo).toBe('unknown');
  });

  it('decodificarJwtPayload solo funciona para JWT legacy', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyZWYiOiJhYmMifQ.sig';
    expect(decodificarJwtPayload(jwt)).toEqual({ ref: 'abc' });
    expect(decodificarJwtPayload('sb_publishable_xxx')).toBeNull();
  });

  it('extraerClaims devuelve null si el claim no existe (no se inventa)', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.e30.sig'; // payload {}
    const claims = extraerClaims(jwt);
    expect(claims).not.toBeNull();
    expect(claims.ref).toBeNull();
    expect(claims.iss).toBeNull();
    expect(claims.exp).toBeNull();
    expect(claims.role).toBeNull();
  });

  it('refCoincide: ref distinto → incoherencia (hallazgo)', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyZWYiOiJvdHJvLXByb3llY3RvIn0.sig';
    const r = refCoincide(jwt, 'mi-proyecto');
    expect(r.aplicable).toBe(true);
    expect(r.coincide).toBe(false);
  });

  it('refCoincide: claim ausente → no aplicable (no se inventa)', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.e30.sig';
    const r = refCoincide(jwt, 'mi-proyecto');
    expect(r.aplicable).toBe(false);
  });

  it('expVigente: exp vencido → hallazgo', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjEwMDAwMDB9.sig';
    const r = expVigente(jwt, Date.now());
    expect(r.aplicable).toBe(true);
    expect(r.vigente).toBe(false);
  });
});

describe('U23 evidencia combinada (P2) — correspondencia operativa', () => {
  it('los 4 elementos coherentes → ok', () => {
    const r = validarCombinado({
      refEsperado: 'mi-proyecto',
      tipoClave: 'publishable',
      respuestasServidor: { aceptado: true },
      configEsperada: { coincidente: true }
    });
    expect(r.ok).toBe(true);
    expect(r.incoherencias).toEqual([]);
  });

  it('cualquier incoherencia → no ok (no se concluye con un solo elemento)', () => {
    const r = validarCombinado({
      refEsperado: 'mi-proyecto',
      tipoClave: 'publishable',
      respuestasServidor: { aceptado: true },
      configEsperada: { coincidente: false }
    });
    expect(r.ok).toBe(false);
    expect(r.incoherencias).toContain('config-no-coincidente');
  });

  it('401 del servidor cuenta como respuesta válida para la combinación', () => {
    const r = validarCombinado({
      refEsperado: 'mi-proyecto',
      tipoClave: 'jwt-legacy',
      respuestasServidor: { status401: true },
      configEsperada: { coincidente: true }
    });
    expect(r.ok).toBe(true);
  });

  it('DECLARACION_LIMITE obligatoria menciona los 4 elementos y el límite', () => {
    expect(DECLARACION_LIMITE).toContain('(a) URL/ref');
    expect(DECLARACION_LIMITE).toContain('(b) tipo de clave');
    expect(DECLARACION_LIMITE).toContain('(c) respuestas del servidor');
    expect(DECLARACION_LIMITE).toContain('(d) configuración esperada');
    expect(DECLARACION_LIMITE).toContain('COHERENCIA PRELIMINAR');
    expect(DECLARACION_LIMITE).toContain('no prueba criptográfica');
  });
});

// U22 — K5 clasificación de errores (2.6.3)

describe('U22 clasificador de errores (K5, 2.6.3)', () => {
  it('fallo de red (ENOTFOUND) → sin-red-local', () => {
    expect(clasificarError({ networkError: { message: 'getaddrinfo ENOTFOUND foo' } })).toBe('sin-red-local');
  });

  it('timeout → sin-red-local', () => {
    expect(clasificarError({ networkError: { message: 'request timeout' } })).toBe('sin-red-local');
  });

  it('401 + "Invalid API key" → credencial-incorrecta', () => {
    expect(clasificarError({ status: 401, body: 'Invalid API key' })).toBe('credencial-incorrecta');
  });

  it('401 en /rest/v1/ (RLS) → rest-responde, no anomalia', () => {
    expect(clasificarError({ status: 401, body: 'permission denied', keyType: 'publishable', endpoint: 'rest' })).toBe('rest-responde');
  });

  it('401 con clave coherente y combinación coherente → anomalia-grave', () => {
    expect(clasificarError({ status: 401, body: 'Forbidden', combinadoCoherente: true })).toBe('anomalia-grave');
  });

  it('clave publicable que pasa K3/K4 → configuracion-publica-valida', () => {
    expect(clasificarError({ status: 200, keyType: 'publishable', endpoint: 'health' })).toBe('configuracion-publica-valida');
  });

  it('200 en /auth/v1/health → auth-disponible', () => {
    expect(clasificarError({ status: 200, keyType: 'jwt-legacy', endpoint: 'health' })).toBe('auth-disponible');
  });

  it('200 en /rest/v1/ → rest-responde', () => {
    expect(clasificarError({ status: 200, keyType: 'jwt-legacy', endpoint: 'rest' })).toBe('rest-responde');
  });

  it('endpoint responde distinto de la hipótesis → contrastar-y-ajustar (NUNCA supabase-caido)', () => {
    expect(clasificarError({ status: 200, hipotesisDifiere: true })).toBe('contrastar-y-ajustar');
  });

  it('404/5xx sostenido → proyecto-pausado-o-caido', () => {
    expect(clasificarError({ status: 503, sostenido: true })).toBe('proyecto-pausado-o-caido');
    expect(clasificarError({ status: 404, sostenido: true })).toBe('proyecto-pausado-o-caido');
  });

  it('mensaje de pausa → proyecto-pausado-o-caido', () => {
    expect(clasificarError({ status: 200, mensajePausa: true })).toBe('proyecto-pausado-o-caido');
  });

  it('nunca clasifica como "supabase-caido"', () => {
    const casos = [
      { status: 404 },
      { status: 500 },
      { status: 200, hipotesisDifiere: true },
      { networkError: { message: 'ENOTFOUND' } }
    ];
    for (const c of casos) {
      expect(clasificarError(c)).not.toBe('supabase-caido');
      expect(clasificarError(c)).not.toMatch(/caido/i);
    }
  });
});
