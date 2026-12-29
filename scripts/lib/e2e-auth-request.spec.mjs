import { describe, it, expect } from 'vitest';
import { decodificarJwtPayload, resumirAutorizacion } from './e2e-auth-request.mjs';

const jwt = (payload) => `cabecera.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.firma`;
const ANON = 'sb_publishable_EN_1TFHVqjKK5WOVJFz-rA_V6ApeAB3';
const UID = '6f576503-32bd-4f56-ac3f-0afd3bce2127';

describe('Clasificación de Authorization de las escrituras E2E (sin guardar el token)', () => {
  it('decodifica el sub del JWT', () => {
    expect(decodificarJwtPayload(jwt({ sub: UID, role: 'authenticated' })))
      .toEqual({ sub: UID, role: 'authenticated' });
  });

  it('una clave publishable (no JWT) no es decodificable', () => {
    expect(decodificarJwtPayload(ANON)).toBeNull();
  });

  it('rechaza tokens inválidos o payloads no-objeto sin lanzar', () => {
    expect(decodificarJwtPayload('')).toBeNull();
    expect(decodificarJwtPayload('a.b')).toBeNull();
    expect(decodificarJwtPayload('a.no-es-base64.b')).toBeNull();
    expect(decodificarJwtPayload(`a.${Buffer.from('[]').toString('base64url')}.b`)).toBeNull();
  });

  it('resume una escritura firmada con JWT propio y user_id coincidente', () => {
    expect(resumirAutorizacion({
      authorization: `Bearer ${jwt({ sub: UID })}`,
      body: { user_id: UID, user_email: 'ovanequi.integration.e2e@gmail.com' },
      anonKey: ANON
    })).toEqual({
      bearer: true,
      esClaveAnon: false,
      esJwt: true,
      jwtSub: UID,
      bodyUserId: UID,
      coincideSubUserId: true
    });
  });

  it('detecta una escritura con Bearer anon (no JWT)', () => {
    expect(resumirAutorizacion({
      authorization: `Bearer ${ANON}`,
      body: { user_id: UID },
      anonKey: ANON
    })).toEqual({
      bearer: true,
      esClaveAnon: true,
      esJwt: false,
      jwtSub: null,
      bodyUserId: UID,
      coincideSubUserId: false
    });
  });

  it('detecta user_id ajeno (sub ≠ user_id)', () => {
    expect(resumirAutorizacion({
      authorization: `Bearer ${jwt({ sub: UID })}`,
      body: { user_id: '00000000-0000-4000-8000-000000000000' },
      anonKey: ANON
    }).coincideSubUserId).toBe(false);
  });

  it('sin user_id en el body no coincide', () => {
    expect(resumirAutorizacion({
      authorization: `Bearer ${jwt({ sub: UID })}`,
      body: {},
      anonKey: ANON
    })).toEqual({
      bearer: true,
      esClaveAnon: false,
      esJwt: true,
      jwtSub: UID,
      bodyUserId: null,
      coincideSubUserId: false
    });
  });

  it('sin Authorization no hay bearer', () => {
    expect(resumirAutorizacion({ authorization: '', body: {}, anonKey: ANON })).toEqual({
      bearer: false,
      esClaveAnon: false,
      esJwt: false,
      jwtSub: null,
      bodyUserId: null,
      coincideSubUserId: false
    });
    expect(resumirAutorizacion({}).bearer).toBe(false);
  });
});
