import { classifyAuthError, esRespuestaExplicita, noPermiteConcluir } from './auth-error-codes';

/**
 * U19 (C1): código desconocido → estado conservador + crudo para el log.
 * U20: mapa `auth-error-codes.ts` → transición esperada por categoría.
 */
describe('auth-error-codes', () => {
  describe('U20 — mapa de hipótesis', () => {
    it('clasifica los códigos hipotéticos de GoTrue', () => {
      expect(classifyAuthError({ code: 'invalid_credentials' }).categoria)
        .toBe('credenciales-invalidas');
      expect(classifyAuthError({ code: 'user_already_exists' }).categoria)
        .toBe('cuenta-existente');
      expect(classifyAuthError({ code: 'email_exists' }).categoria).toBe('cuenta-existente');
      expect(classifyAuthError({ code: 'rate_limit_exceeded' }).categoria).toBe('rate-limit');
    });

    it('marca como hipotéticos los códigos aún no confirmados por la evidencia C1', () => {
      expect(classifyAuthError({ code: 'invalid_credentials' }).hipotetico).toBe(true);
      expect(classifyAuthError({ code: 'user_already_exists' }).hipotetico).toBe(true);
    });

    it('conserva el código crudo para el log técnico', () => {
      expect(classifyAuthError({ code: 'invalid_credentials' }).crudo).toBe('invalid_credentials');
    });
  });

  describe('U19 — conservadurismo ante lo desconocido', () => {
    it('un código desconocido cae en «desconocido», jamás en una categoría más específica', () => {
      const info = classifyAuthError({ code: 'mfa_challenge_required' });

      expect(info.categoria).toBe('desconocido');
      expect(info.hipotetico).toBe(true);
      expect(info.crudo).toBe('mfa_challenge_required');
    });

    it('un objeto sin código cae en «desconocido» con el mensaje crudo', () => {
      const info = classifyAuthError(new Error('algo inesperado'));

      expect(info.categoria).toBe('desconocido');
      expect(info.crudo).toBe('algo inesperado');
    });

    it('sin error no hay nada que concluir («sin-respuesta»)', () => {
      expect(classifyAuthError(undefined).categoria).toBe('sin-respuesta');
      expect(classifyAuthError(null).categoria).toBe('sin-respuesta');
    });

    it('un fallo de red nunca se clasifica como respuesta del servidor', () => {
      expect(classifyAuthError(new TypeError('Failed to fetch')).categoria).toBe('sin-red');
      expect(classifyAuthError({ code: 'ENOTFOUND' }).categoria).toBe('sin-red');
      expect(classifyAuthError({ message: 'Network request failed' }).categoria).toBe('sin-red');
      expect(classifyAuthError({ code: 'ERR_SOCKET_NOT_CONNECTED' }).categoria).toBe('sin-red');
    });

    it('la red y la ausencia de respuesta impiden concluir nada', () => {
      expect(noPermiteConcluir('sin-red')).toBe(true);
      expect(noPermiteConcluir('sin-respuesta')).toBe(true);
      expect(noPermiteConcluir('desconocido')).toBe(false);
      expect(noPermiteConcluir('credenciales-invalidas')).toBe(false);
    });

    it('solo las respuestas explícitas del servidor se marcan como tales', () => {
      expect(esRespuestaExplicita('cuenta-existente')).toBe(true);
      expect(esRespuestaExplicita('credenciales-invalidas')).toBe(true);
      expect(esRespuestaExplicita('rate-limit')).toBe(true);
      expect(esRespuestaExplicita('desconocido')).toBe(false);
      expect(esRespuestaExplicita('sin-red')).toBe(false);
    });
  });
});
