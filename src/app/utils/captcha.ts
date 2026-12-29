/**
 * Soporte opcional de CAPTCHA (Supabase Auth Attack Protection: hCaptcha o
 * Cloudflare Turnstile).
 *
 * Si se configura CAPTCHA en Supabase, el widget debe dejar el token en
 * `window.__OVA_CAPTCHA_TOKEN__` antes de enviar el formulario; el gateway lo
 * reenvía en `options.captchaToken` a signUp/signIn/resetPasswordForEmail.
 * Si no hay token (CAPTCHA desactivado), el comportamiento es el de siempre.
 */
export const CAPTCHA_TOKEN_GLOBAL = '__OVA_CAPTCHA_TOKEN__';

export function leerCaptchaToken(globalObj: Record<string, unknown> = globalThis as Record<string, unknown>): string | undefined {
  const token = globalObj?.[CAPTCHA_TOKEN_GLOBAL];
  if (typeof token !== 'string') {
    return undefined;
  }
  const limpio = token.trim();
  return limpio.length > 0 ? limpio : undefined;
}
