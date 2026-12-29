import { describe, it, expect } from 'vitest';
import {
  refDeUrl,
  evaluarPreparacionSegundoUsuario,
  construirResumenPreparacion
} from './e2e-prepare.mjs';

const URL_INTEGRATION = 'https://veuiarvqulhtufdedbay.supabase.co';
const EMAIL_B = 'ovanequi.integration.e2e+usuario2@gmail.com';

describe('Preparación del segundo usuario E2E (--preparar-segundo-usuario)', () => {
  it('extrae la referencia del proyecto de la URL', () => {
    expect(refDeUrl(URL_INTEGRATION)).toBe('veuiarvqulhtufdedbay');
    expect(refDeUrl('no-es-url')).toBeNull();
    expect(refDeUrl('')).toBeNull();
  });

  it('cuenta nueva con Confirm email OFF (sesión disponible) → lista para E2E', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: {
        user: { id: 'uuid-b', identities: [{ provider: 'email' }], email_confirmed_at: '2026-12-28T00:00:00Z' },
        session: { access_token: 'jwt-sintetico', refresh_token: 'rt' }
      },
      error: null
    });

    expect(r.observado.status).toBe(200);
    expect(r.observado.identidades).toBe(1);
    expect(r.clasificacion).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: true, utilizable: true
    });
    expect(r.listoParaE2E).toBe(true);
    expect(r.codigoSalida).toBe(0);
    expect(r.siguientePaso).toContain('utilizable');
  });

  it('cuenta nueva con Confirm email ON (pendiente de confirmar) → creada, no utilizable, exit 0', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: {
        user: { id: 'uuid-b', identities: [{ provider: 'email' }], email_confirmed_at: null, confirmed_at: null },
        session: null
      },
      error: null
    });

    expect(r.clasificacion.usuarioCreado).toBe(true);
    expect(r.clasificacion.correoConfirmado).toBe(false);
    expect(r.clasificacion.sesionDisponible).toBe(false);
    expect(r.clasificacion.utilizable).toBe(false);
    expect(r.listoParaE2E).toBe(false);
    expect(r.codigoSalida).toBe(0);
    expect(r.siguientePaso).toContain('pendiente de confirmar');
  });

  it('cuenta existente con Confirm email ON (usuario ofuscado identities []) → cuentaExistente, exit 0', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: {
        user: { id: 'uuid-ofuscado', identities: [], email_confirmed_at: null },
        session: null
      },
      error: null
    });

    expect(r.observado.identidades).toBe(0);
    expect(r.clasificacion.cuentaExistente).toBe(true);
    expect(r.clasificacion.usuarioCreado).toBe(false);
    expect(r.listoParaE2E).toBe(false);
    expect(r.codigoSalida).toBe(0);
    expect(r.siguientePaso).toContain('ya existe');
  });

  it('cuenta existente con Confirm email OFF (error user_already_exists) → cuentaExistente, exit 0', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: { user: null, session: null },
      error: { code: 'user_already_exists', status: 422, message: 'User already registered' }
    });

    expect(r.observado).toEqual(expect.objectContaining({
      status: 422, error_code: 'user_already_exists', category: 'error'
    }));
    expect(r.clasificacion.cuentaExistente).toBe(true);
    expect(r.codigoSalida).toBe(0);
  });

  it('límite de envío (429/rate_limit) → exit 1 y no recomienda repetir automáticamente', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: { user: null, session: null },
      error: { code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' }
    });

    expect(r.observado.status).toBe(429);
    expect(r.observado.error_code).toBe('over_email_send_rate_limit');
    expect(r.clasificacion.utilizable).toBe(false);
    expect(r.codigoSalida).toBe(1);
    expect(r.siguientePaso).toContain('No se creó');
  });

  it('email inválido → exit 1', () => {
    const r = evaluarPreparacionSegundoUsuario({
      data: { user: null, session: null },
      error: { code: 'email_address_invalid', status: 400, message: 'Email address is invalid' }
    });

    expect(r.codigoSalida).toBe(1);
  });

  it('el resumen imprimible identifica ambiente, ref, email y clasificación (sin secretos)', () => {
    const resumen = construirResumenPreparacion({
      ambiente: 'Integration',
      url: URL_INTEGRATION,
      email: EMAIL_B,
      data: {
        user: { id: 'uuid-b', identities: [{ provider: 'email' }], email_confirmed_at: null },
        session: null
      },
      error: null
    });

    expect(resumen).toEqual(expect.objectContaining({
      modo: 'preparar-segundo-usuario',
      ambiente: 'Integration',
      proyectoRef: 'veuiarvqulhtufdedbay',
      email: EMAIL_B,
      status: 200,
      error_code: null,
      listoParaE2E: false,
      codigoSalida: 0
    }));
    expect(JSON.stringify(resumen)).not.toContain('Clave1234');
    expect(JSON.stringify(resumen)).not.toContain('eyJ');
  });
});
