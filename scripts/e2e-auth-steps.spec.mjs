import { describe, it, expect } from 'vitest';
import {
  ESCENARIOS_WEB,
  ESCENARIOS_APK,
  ejecutarNegativasRls,
  ejecutarLecturaPropia,
  resumirEscriturasA1
} from './e2e-auth-steps.mjs';

const UID = '6f576503-32bd-4f56-ac3f-0a1d3bce2127';
const OTRO = 'beb7d018-b8fd-4997-8964-9cfffeb005d';

function respuesta(status, body) {
  return {
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}

function fetchFalso(respuestas) {
  const llamadas = [];
  const fn = async (url, options = {}) => {
    llamadas.push({ url, options });
    const siguiente = respuestas.shift();
    if (!siguiente) throw new Error(`llamada inesperada a ${url}`);
    return respuesta(siguiente.status, siguiente.body);
  };
  fn.llamadas = llamadas;
  return fn;
}

describe('Catálogo de escenarios A1 (e2e-auth-steps)', () => {
  it('mantiene los 21 escenarios W0–W20 y los escenarios de la suite A', () => {
    expect(ESCENARIOS_WEB).toHaveLength(21);
    expect(ESCENARIOS_WEB.map(e => e.id)).toEqual([
      'W0', 'W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9', 'W10',
      'W11', 'W12', 'W13', 'W14', 'W15', 'W16', 'W17', 'W18', 'W19', 'W20'
    ]);
    expect(ESCENARIOS_APK.length).toBeGreaterThanOrEqual(10);
    expect(ESCENARIOS_APK.map(e => e.id)).toEqual(expect.arrayContaining([
      'A0', 'A-P1', 'A-P2', 'A-P3', 'A-P4', 'A-P5', 'A-B1', 'A-B2',
      'A-OF1', 'A-OF2', 'A-RL1', 'A-HY1', 'A-T14'
    ]));
    expect(ESCENARIOS_WEB.every(e => typeof e.cobertura === 'string' && e.cobertura.length > 0)).toBe(true);
    expect(ESCENARIOS_APK.every(e => typeof e.cobertura === 'string' && e.cobertura.length > 0)).toBe(true);
  });
});

describe('ejecutarNegativasRls (módulo compartido web/APK)', () => {
  it('acepta que INSERT anónimo, SELECT anónimo e INSERT con user_id ajeno sean rechazados', async () => {
    const fetchImpl = fetchFalso([
      { status: 401, body: { message: 'permission denied' } },
      { status: 401, body: { message: 'permission denied' } },
      { status: 403, body: { message: 'new row violates row-level security policy' } }
    ]);

    const r = await ejecutarNegativasRls({
      restUrl: 'https://proyecto.supabase.co/rest/v1',
      anonKey: 'sb_publishable_xxx',
      accessToken: 'jwt-propio',
      uid: UID,
      email: 'ovanequi.integration.e2e@gmail.com',
      fetchImpl
    });

    expect(r).toEqual({
      insertAnon: 401,
      selectAnon: 401,
      insertAjeno: 403,
      detalle: 'INSERT anon HTTP 401 · SELECT anon HTTP 401 · INSERT user_id ajeno HTTP 403 → rechazados'
    });

    // La 1.ª llamada usa la clave anon (no el JWT); la 3.ª usa el JWT propio con user_id ajeno
    expect(fetchImpl.llamadas[0].options.headers.Authorization).toBe('Bearer sb_publishable_xxx');
    expect(fetchImpl.llamadas[2].options.headers.Authorization).toBe('Bearer jwt-propio');
    expect(JSON.parse(fetchImpl.llamadas[2].options.body).user_id).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('falla si el INSERT anónimo NO es rechazado', async () => {
    const fetchImpl = fetchFalso([
      { status: 201, body: '' }
    ]);

    await expect(ejecutarNegativasRls({
      restUrl: 'https://proyecto.supabase.co/rest/v1',
      anonKey: 'sb_publishable_xxx',
      accessToken: 'jwt-propio',
      uid: UID,
      email: 'ovanequi.integration.e2e@gmail.com',
      fetchImpl
    })).rejects.toThrow(/INSERT anónimo NO fue rechazado: HTTP 201/);
  });

  it('falla si el SELECT anónimo NO es rechazado', async () => {
    const fetchImpl = fetchFalso([
      { status: 401, body: '' },
      { status: 200, body: '[]' }
    ]);

    await expect(ejecutarNegativasRls({
      restUrl: 'https://proyecto.supabase.co/rest/v1',
      anonKey: 'sb_publishable_xxx',
      accessToken: 'jwt-propio',
      uid: UID,
      email: 'ovanequi.integration.e2e@gmail.com',
      fetchImpl
    })).rejects.toThrow(/SELECT anónimo NO fue rechazado: HTTP 200/);
  });

  it('falla si el INSERT con user_id ajeno NO es rechazado', async () => {
    const fetchImpl = fetchFalso([
      { status: 401, body: '' },
      { status: 401, body: '' },
      { status: 201, body: '' }
    ]);

    await expect(ejecutarNegativasRls({
      restUrl: 'https://proyecto.supabase.co/rest/v1',
      anonKey: 'sb_publishable_xxx',
      accessToken: 'jwt-propio',
      uid: UID,
      email: 'ovanequi.integration.e2e@gmail.com',
      fetchImpl
    })).rejects.toThrow(/INSERT con user_id ajeno NO fue rechazado: HTTP 201/);
  });

  it('exige uid y accessToken', async () => {
    await expect(ejecutarNegativasRls({ restUrl: 'x', anonKey: 'k', accessToken: 'jwt', uid: null, email: 'e' }))
      .rejects.toThrow(/Falta uid/);
    await expect(ejecutarNegativasRls({ restUrl: 'x', anonKey: 'k', accessToken: '', uid: UID, email: 'e' }))
      .rejects.toThrow(/Falta el JWT/);
  });
});

describe('ejecutarLecturaPropia (SELECT con JWT propio, T16)', () => {
  it('acepta 200 con solo filas del uid autenticado', async () => {
    const fetchImpl = fetchFalso([
      { status: 200, body: [{ user_id: UID, user_email: 'a@example.com' }, { user_id: UID, user_email: 'a@example.com' }] }
    ]);

    const r = await ejecutarLecturaPropia({
      restUrl: 'https://proyecto.supabase.co/rest/v1',
      anonKey: 'sb_publishable_xxx',
      accessToken: 'jwt-propio',
      uid: UID,
      fetchImpl
    });

    expect(r).toEqual({
      status: 200,
      filas: 2,
      detalle: `SELECT autenticado HTTP 200: 2 fila(s), todas de ${UID}`
    });
    expect(fetchImpl.llamadas[0].options.headers.Authorization).toBe('Bearer jwt-propio');
  });

  it('falla si devuelve una fila de otro usuario (RLS no filtra)', async () => {
    const fetchImpl = fetchFalso([
      { status: 200, body: [{ user_id: UID }, { user_id: OTRO }] }
    ]);

    await expect(ejecutarLecturaPropia({
      restUrl: 'x', anonKey: 'k', accessToken: 'jwt', uid: UID, fetchImpl
    })).rejects.toThrow(/filas de otro usuario/);
  });

  it('falla si el SELECT autenticado no devuelve 200 (p. ej. 403 sin política SELECT)', async () => {
    const fetchImpl = fetchFalso([
      { status: 403, body: { message: 'permission denied' } }
    ]);

    await expect(ejecutarLecturaPropia({
      restUrl: 'x', anonKey: 'k', accessToken: 'jwt', uid: UID, fetchImpl
    })).rejects.toThrow(/SELECT autenticado debería ser 200: HTTP 403/);
  });

  it('falla si la respuesta no es JSON o no es array', async () => {
    await expect(ejecutarLecturaPropia({
      restUrl: 'x', anonKey: 'k', accessToken: 'jwt', uid: UID,
      fetchImpl: fetchFalso([{ status: 200, body: 'no-json' }])
    })).rejects.toThrow(/no devolvió JSON/);

    await expect(ejecutarLecturaPropia({
      restUrl: 'x', anonKey: 'k', accessToken: 'jwt', uid: UID,
      fetchImpl: fetchFalso([{ status: 200, body: { a: 1 } }])
    })).rejects.toThrow(/no devolvió un array/);
  });
});

describe('resumirEscriturasA1', () => {
  it('detecta escrituras mal firmadas y las identidades distintas', () => {
    const ok = { bearer: true, esJwt: true, esClaveAnon: false, coincideSubUserId: true, jwtSub: UID };
    const r = resumirEscriturasA1([
      ok,
      { ...ok, jwtSub: OTRO },
      { ...ok, esClaveAnon: true, jwtSub: UID },
      { ...ok, coincideSubUserId: false }
    ]);

    expect(r.malFirmadas).toHaveLength(2);
    expect(r.uids.sort()).toEqual([UID, OTRO].sort());
  });

  it('sin escrituras devuelve listas vacías', () => {
    expect(resumirEscriturasA1([])).toEqual({ malFirmadas: [], uids: [] });
  });
});
