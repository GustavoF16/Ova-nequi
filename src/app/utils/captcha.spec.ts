import { CAPTCHA_TOKEN_GLOBAL, leerCaptchaToken } from './captcha';

describe('leerCaptchaToken', () => {
  it('devuelve undefined si no hay token (CAPTCHA desactivado)', () => {
    expect(leerCaptchaToken({})).toBeUndefined();
  });

  it('devuelve el token recortado si el widget lo publicó', () => {
    expect(leerCaptchaToken({ [CAPTCHA_TOKEN_GLOBAL]: '  token-hcaptcha-123  ' })).toBe('token-hcaptcha-123');
  });

  it('ignora valores vacíos o que no son texto', () => {
    expect(leerCaptchaToken({ [CAPTCHA_TOKEN_GLOBAL]: '   ' })).toBeUndefined();
    expect(leerCaptchaToken({ [CAPTCHA_TOKEN_GLOBAL]: 123 })).toBeUndefined();
    expect(leerCaptchaToken({ [CAPTCHA_TOKEN_GLOBAL]: null })).toBeUndefined();
  });

  it('lee el token del objeto global por defecto', () => {
    const g = globalThis as Record<string, unknown>;
    g[CAPTCHA_TOKEN_GLOBAL] = 'token-global';
    try {
      expect(leerCaptchaToken()).toBe('token-global');
    } finally {
      delete g[CAPTCHA_TOKEN_GLOBAL];
    }
  });
});
