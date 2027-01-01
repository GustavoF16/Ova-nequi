import { describe, it, expect } from 'vitest';
import {
  sanitizarObjeto,
  camposPermitidos,
  verificarSinSecretos,
  verificarEvidencias,
  construirCapturaSanitizada,
  PATRON_JWT,
  PATRON_CLAVE_SUPABASE
} from './auth-sanitize.mjs';

// U21 — sanitización del parser (O2, condición 5.7.1 P1–P8)

describe('U21 sanitizador de evidencias (5.7.1 P1–P8)', () => {
  it('P3: elimina contraseñas (campo password → [REDACTED])', () => {
    const out = sanitizarObjeto({ email: 'a@b.com', password: 'Secreta-123' });
    expect(out.password).toBe('[REDACTED]');
    expect(out.email).toBe('a@b.com');
  });

  it('P4: elimina access_token / refresh_token / Authorization / apikey', () => {
    const out = sanitizarObjeto({
      access_token: 'eyJabc.def.ghi',
      refresh_token: 'rt-123',
      Authorization: 'Bearer eyJx.y.z',
      apikey: 'sb_publishable_xxx',
      status: 200
    });
    expect(out.access_token).toBe('[REDACTED]');
    expect(out.refresh_token).toBe('[REDACTED]');
    expect(out.Authorization).toBe('[REDACTED]');
    expect(out.apikey).toBe('[REDACTED]');
    expect(out.status).toBe(200);
  });

  it('P4: redacta JWTs y claves Supabase que aparezcan en valores', () => {
    const out = sanitizarObjeto({ mensaje: 'token eyJaaa.bbb.ccc recibido, key sb_publishable_abcdefghij1234567890' });
    expect(out.mensaje).not.toMatch(PATRON_JWT);
    expect(out.mensaje).not.toMatch(PATRON_CLAVE_SUPABASE);
    expect(out.mensaje).toContain('[REDACTED]');
  });

  it('P2: camposPermitidos conserva solo status, error_code/msg y categoría', () => {
    const out = camposPermitidos({
      status: 400,
      error_code: 'invalid_credentials',
      message: 'Invalid login',
      category: 'credenciales-invalidas',
      access_token: 'eyJx.y.z',
      password: 'secreta'
    });
    expect(out).toEqual({
      status: 400,
      error_code: 'invalid_credentials',
      message: 'Invalid login',
      category: 'credenciales-invalidas'
    });
  });

  it('P8: verificarSinSecretos pasa con texto limpio', () => {
    const r = verificarSinSecretos('{"status":400,"error_code":"invalid_credentials"}');
    expect(r.ok).toBe(true);
    expect(r.hallazgos).toEqual([]);
  });

  it('P8: detecta eyJ, refresh_token, access_token, contraseña y clave anon', () => {
    const r = verificarSinSecretos('eyJabc.def.ghi refresh_token access_token', {
      password: 'Secreta-123',
      anonKey: 'sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD'
    });
    // Añadimos los secretos al texto para que se detecten
    const texto = 'eyJabc.def.ghi refresh_token access_token Secreta-123 sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD';
    const r2 = verificarSinSecretos(texto, { password: 'Secreta-123', anonKey: 'sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD' });
    expect(r2.ok).toBe(false);
    expect(r2.hallazgos).toContain('JWT (eyJ)');
    expect(r2.hallazgos).toContain('refresh_token');
    expect(r2.hallazgos).toContain('access_token');
    expect(r2.hallazgos).toContain('contraseña del caso');
    expect(r2.hallazgos).toContain('clave anon completa');
  });

  it('P8: construirCapturaSanitizada lanza si la salida contiene un secreto no redactado', () => {
    expect(() => construirCapturaSanitizada({
      caso: 'signIn-incorrecto',
      esperado: 'rechazado',
      observado: { status: 400, message: 'error: access_token leaked' },
      secretos: []
    })).toThrow(/P8 falló/);
  });

  it('P8: verifica TODOS los secretos del caso, no solo el primero', () => {
    const secretos = [
      { valor: 'Clave1234', tipo: 'password' },
      { valor: 'ClaveIncorrecta9', tipo: 'password' },
      { valor: 'NuevaClave9', tipo: 'password' },
      { valor: 'sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD', tipo: 'clave-supabase' }
    ];

    for (const secreto of secretos) {
      const r = verificarSinSecretos(`contenido con ${secreto.valor} dentro`, { secretos });
      expect(r.ok).toBe(false);
    }

    expect(verificarSinSecretos('x ClaveIncorrecta9 y', { secretos }).hallazgos).toContain('contraseña del caso');
    expect(verificarSinSecretos('x NuevaClave9 y', { secretos }).hallazgos).toContain('contraseña del caso');
    expect(verificarSinSecretos(`x ${secretos[3].valor} y`, { secretos }).hallazgos).toContain('clave anon completa');
  });

  it('P8: una clave anon heredada (JWT eyJ...) se clasifica como JWT + clave anon, NUNCA como contraseña', () => {
    const jwtAnon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.firma-de-prueba';
    const r = verificarSinSecretos(`texto ${jwtAnon} fin`, {
      secretos: [{ valor: jwtAnon, tipo: 'clave-supabase' }]
    });

    expect(r.ok).toBe(false);
    expect(r.hallazgos).toContain('JWT (eyJ)');
    expect(r.hallazgos).toContain('clave anon completa');
    expect(r.hallazgos).not.toContain('contraseña del caso');
  });

  it('P8: un formato de credencial desconocido se detecta igualmente (sin falsos negativos)', () => {
    const futuro = 'credencial_v2_abc123xyz';
    const r = verificarSinSecretos(`texto con ${futuro} dentro`, {
      secretos: [{ valor: futuro, tipo: 'formato-futuro' }]
    });

    expect(r.ok).toBe(false);
    expect(r.hallazgos).toContain('secreto del caso');
  });

  it('P8: un secreto sin tipo declarado (string) se detecta igualmente', () => {
    const r = verificarSinSecretos('x ClaveIncorrecta9 y', { secretos: ['ClaveIncorrecta9'] });

    expect(r.ok).toBe(false);
    expect(r.hallazgos).toContain('secreto del caso');
  });

  it('P8: las claves Supabase modernas se detectan también por patrón aunque no estén en la lista', () => {
    const r = verificarSinSecretos('texto sb_publishable_abcdefghij1234567890 fin', { secretos: [] });

    expect(r.ok).toBe(false);
    expect(r.hallazgos).toContain('clave Supabase (sb_)');
  });

  it('redacta también secretos tipados { valor, tipo }', () => {
    const out = sanitizarObjeto(
      { message: 'pista ClaveIncorrecta9', otro: 'dato' },
      [{ valor: 'ClaveIncorrecta9', tipo: 'password' }]
    );

    expect(out.message).not.toContain('ClaveIncorrecta9');
    expect(out.message).toContain('[REDACTED]');
    expect(out.otro).toBe('dato');
  });

  it('P8: verificarEvidencias detecta un secreto en el Markdown aunque el JSON esté limpio', () => {
    const json = '{"status":400,"error_code":"invalid_credentials"}';
    const md = '| signin-incorrecto | 400 | x | error | la contraseña era ClaveIncorrecta9 |';
    const r = verificarEvidencias({ json, md }, [
      { valor: 'Clave1234', tipo: 'password' },
      { valor: 'ClaveIncorrecta9', tipo: 'password' }
    ]);

    expect(r.ok).toBe(false);
    expect(r.hallazgos).toEqual(['md: contraseña del caso']);
  });

  it('P8: verificarEvidencias pasa cuando JSON y Markdown están limpios', () => {
    const r = verificarEvidencias({
      json: '{"status":400,"error_code":"invalid_credentials"}',
      md: '# Códigos de error observados — Integration'
    }, [
      { valor: 'Clave1234', tipo: 'password' },
      { valor: 'ClaveIncorrecta9', tipo: 'password' },
      { valor: 'NuevaClave9', tipo: 'password' }
    ]);

    expect(r.ok).toBe(true);
    expect(r.hallazgos).toEqual([]);
  });

  it('P8: construirCapturaSanitizada devuelve captura limpia si no hay secretos', () => {
    const captura = construirCapturaSanitizada({
      caso: 'signIn-incorrecto',
      esperado: 'rechazado',
      observado: { status: 400, error_code: 'invalid_credentials' },
      secretos: ['Secreta-123']
    });
    expect(captura.caso).toBe('signIn-incorrecto');
    expect(JSON.stringify(captura)).not.toContain('Secreta-123');
    expect(verificarSinSecretos(JSON.stringify(captura)).ok).toBe(true);
  });
});
