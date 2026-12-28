import { describe, it, expect } from 'vitest';
import {
  construirEvidenciaC1,
  construirMarkdownErrores,
  casoOmitido
} from './auth-probe-evidence.mjs';

// Estructura JSON (observado plano, campos P2) y tabla Markdown (columnas reales).

const SECRETOS = [
  { valor: 'Clave1234', tipo: 'password' },
  { valor: 'ClaveIncorrecta9', tipo: 'password' },
  { valor: 'NuevaClave9', tipo: 'password' },
  { valor: 'sb_publishable_McQlCAobqv8bZXkWBFrxIQ_3-kq-6dD', tipo: 'clave-supabase' }
];

const CAPTURAS = [
  {
    caso: 'signup-nuevo',
    duracionMs: 120,
    observado: {
      status: 400,
      error_code: 'email_address_invalid',
      message: 'Email address "e2e.1@example.com" is invalid',
      user_id: null,
      category: 'error'
    }
  },
  {
    caso: 'signin-incorrecto',
    duracionMs: 30,
    observado: {
      status: 400,
      error_code: 'invalid_credentials',
      message: 'Invalid login credentials',
      user_id: null,
      category: 'error'
    }
  },
  casoOmitido('signup-existente', 'Omitido: el signUp inicial no creó la cuenta (email_address_invalid)')
];

function construir(capturas = CAPTURAS) {
  return construirEvidenciaC1({
    proyecto: 'Integration',
    fecha: '2026-12-28T00:00:00.000Z',
    emailPrueba: 'e2e.1@example.com',
    capturas,
    limpieza: { cuentasAuthPendientes: ['e2e.1@example.com'] },
    secretos: SECRETOS
  });
}

describe('Evidencias C1: estructura JSON y tabla Markdown', () => {
  it('no anida observado.observado y conserva solo los campos P2', () => {
    const payload = construir();

    expect(payload.proyecto).toBe('Integration');
    expect(payload.emailPrueba).toBe('e2e.1@example.com');
    expect(payload.limpieza).toEqual({ cuentasAuthPendientes: ['e2e.1@example.com'] });
    expect(payload.casos).toHaveLength(3);

    const caso = payload.casos[0];
    expect(caso.caso).toBe('signup-nuevo');
    expect(caso.observado).toEqual({
      status: 400,
      error_code: 'email_address_invalid',
      message: 'Email address "e2e.1@example.com" is invalid',
      category: 'error'
    });
    // Sin anidamiento ni objeto `campos` duplicado ni user_id fuera de P2.
    expect(caso.observado.observado).toBeUndefined();
    expect(caso.campos).toBeUndefined();
    expect(caso.observado.user_id).toBeUndefined();
    expect(caso.duracionMs).toBe(120);
    expect(caso.fecha).toBeTruthy();
  });

  it('la tabla Markdown muestra status, error_code y categoría reales (sin celdas vacías)', () => {
    const md = construirMarkdownErrores(construir());

    expect(md).toContain('# Códigos de error observados — Integration');
    expect(md).toContain('| signup-nuevo | 400 | email_address_invalid | error |');
    expect(md).toContain('| signin-incorrecto | 400 | invalid_credentials | error |');
    expect(md).toContain('| signup-existente |  | omitido | precondicion |');
    expect(md).not.toContain('| signup-nuevo |  |  |  |');
    expect(md).not.toContain('| signin-incorrecto |  |  |  |');
  });

  it('la tabla Markdown tiene una fila por caso más la cabecera y separador', () => {
    const md = construirMarkdownErrores(construir());
    const filasDeTabla = md.split('\n').filter((linea) => linea.startsWith('|'));

    expect(filasDeTabla).toHaveLength(2 + CAPTURAS.length); // cabecera + separador + casos
  });

  it('mantiene la sanitización P8: un secreto en el mensaje se redacta', () => {
    const payload = construir([{
      caso: 'prueba',
      duracionMs: 1,
      observado: {
        status: 400,
        error_code: null,
        message: 'la clave era ClaveIncorrecta9',
        user_id: null,
        category: 'error'
      }
    }]);

    expect(JSON.stringify(payload)).not.toContain('ClaveIncorrecta9');
    expect(payload.casos[0].observado.message).toContain('[REDACTED]');
  });

  it('aborta con P8 si aparece un secreto no redactado (access_token)', () => {
    expect(() => construir([{
      caso: 'prueba',
      duracionMs: 1,
      observado: {
        status: 400,
        error_code: null,
        message: 'respuesta con access_token filtrado',
        user_id: null,
        category: 'error'
      }
    }])).toThrow(/P8 falló/);
  });

  it('un caso omitido queda marcado como precondicion', () => {
    const omitido = casoOmitido('signup-existente', 'motivo');

    expect(omitido).toEqual({
      caso: 'signup-existente',
      duracionMs: 0,
      observado: {
        status: null,
        error_code: 'omitido',
        message: 'motivo',
        user_id: null,
        category: 'precondicion'
      }
    });
  });

  it('incluye la etapa en el JSON y en el Markdown cuando se indica', () => {
    const payload = construirEvidenciaC1({
      etapa: 'A',
      proyecto: 'Integration',
      fecha: '2026-12-28T00:00:00.000Z',
      emailPrueba: 'ovanequi.integration.e2e@gmail.com',
      capturas: CAPTURAS,
      secretos: SECRETOS
    });

    expect(payload.etapa).toBe('A');
    expect(construirMarkdownErrores(payload)).toContain('Etapa: A');
  });

  it('incluye el registroInicial clasificado en el JSON y en el Markdown', () => {
    const registroInicial = {
      aceptada: true,
      cuentaExistente: false,
      usuarioCreado: true,
      correoConfirmado: false,
      sesionDisponible: false,
      utilizable: false
    };
    const payload = construirEvidenciaC1({
      proyecto: 'Integration',
      fecha: '2026-12-28T00:00:00.000Z',
      emailPrueba: 'ovanequi.integration.e2e@gmail.com',
      registroInicial,
      capturas: CAPTURAS,
      secretos: SECRETOS
    });

    expect(payload.registroInicial).toEqual(registroInicial);
    expect(construirMarkdownErrores(payload)).toContain(
      'Registro inicial: aceptada=true cuentaExistente=false usuarioCreado=true correoConfirmado=false sesionDisponible=false utilizable=false'
    );
  });
});
