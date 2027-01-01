import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ENV } from '../../environments/supabase-env';
import { leerCaptchaToken } from '../utils/captcha';
import { AUTH_GATEWAY, AuthGateway, AuthGatewayResult } from './auth-remote.service';

/**
 * Implementación real de `AuthGateway` sobre Supabase Auth (Fase 1, D3).
 *
 * - La URL base se deriva de `SUPABASE_ENV.apiUrl` (que apunta a `/rest/v1`)
 *   quitando ese sufijo: NO se toca `src/environments/*` (inventario 7).
 * - La clave pública (`apikey`) viaja en el cliente de supabase-js; la
 *   *service key* jamás se usa ni se guarda (R12).
 * - Los errores se devuelven crudos en `error` para que
 *   `auth-error-codes.ts` los clasifique (C1): nada se interpreta aquí.
 *
 * Pasos 1.2/1.3 del plan: registro y login con identidad remota.
 */
export class SupabaseAuthGateway implements AuthGateway {
  private client: SupabaseClient;

  constructor() {
    const baseUrl = SUPABASE_ENV.apiUrl.replace(/\/rest\/v1\/?$/, '');

    this.client = createClient(baseUrl, SUPABASE_ENV.apiKey, {
      auth: {
        // La sesión remota se renueva sola; el almacenamiento por defecto
        // (localStorage en web / WebView) es suficiente en la Fase 1.
        persistSession: true,
        autoRefreshToken: true
      }
    });
  }

  // URL a la que Supabase redirige tras el resetPasswordForEmail.
  // En web va a /recuperar del mismo origen; en la APK (WebView en https://localhost)
  // no sirve, así que se usa un esquema propio capturado por un intent-filter.
  static redirectUrlDeRecuperacion(): string {
    const isNative = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.() ?? false;
    return isNative ? 'ovanequi://recuperar' : `${globalThis.location.origin}/recuperar`;
  }

  // Extrae el access_token, refresh_token y type de la URL de retorno de Supabase.
  // Función pura: parseable en tests. Devuelve null si no hay tokens.
  static parsearUrlDeRecuperacion(url: string): { accessToken: string; refreshToken: string; type: string } | null {
    const fragmento = url.includes('#') ? url.slice(url.indexOf('#') + 1) : '';
    const params = new URLSearchParams(fragmento || url);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token') ?? '';
    const type = params.get('type') ?? '';
    if (!accessToken) return null;
    return { accessToken, refreshToken, type };
  }

  async signUp(email: string, password: string): Promise<AuthGatewayResult> {
    const captchaToken = leerCaptchaToken();
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {})
    });

    if (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    // Confirm email ON + email ya existente: Supabase responde 200 con un usuario
    // ofuscado (`identities: []`) para evitar la enumeración de cuentas. Se
    // clasifica como cuenta existente para que `altaCuenta()` marque RESTRINGIDO
    // en vez de VINCULADA con un UUID que NO es el auth.uid() real de la cuenta.
    if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: { code: 'user_already_exists', message: 'User already registered' }
      };
    }

    return { ok: true, userId: data.user?.id };
  }

  async signIn(email: string, password: string): Promise<AuthGatewayResult> {
    const captchaToken = leerCaptchaToken();
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {})
    });

    if (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    return { ok: true, userId: data.user?.id };
  }

  async signOut(): Promise<AuthGatewayResult> {
    const { error } = await this.client.auth.signOut();

    if (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    return { ok: true };
  }

  async updateUserPassword(password: string): Promise<AuthGatewayResult> {
    const { data, error } = await this.client.auth.updateUser({ password });

    if (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    return { ok: true, userId: data.user?.id };
  }

  /** A4: envía el correo de recuperación; el enlace vuelve a /recuperar. */
  async resetPasswordForEmail(email: string): Promise<AuthGatewayResult> {
    const redirectTo = SupabaseAuthGateway.redirectUrlDeRecuperacion();
    const captchaToken = leerCaptchaToken();
    const opciones = {
      redirectTo,
      ...(captchaToken ? { captchaToken } : {})
    };
    const { error } = await this.client.auth.resetPasswordForEmail(email, opciones);

    if (error) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }

    return { ok: true };
  }

  // A4 / deep link: captura la URL de retorno de Supabase (ovanequi://recuperar#access_token=…)
  // y la convierte en sesión de recuperación antes de navegar a /recuperar.
  async consumirUrlDeRecuperacion(url: string): Promise<boolean> {
    const parsed = SupabaseAuthGateway.parsearUrlDeRecuperacion(url);
    if (!parsed) return false;                 // URL ajena: no es un enlace de recuperación
    if (parsed.type !== 'recovery') return false; // enlace de otro tipo (signup, magic link...)
    const { error } = await this.client.auth.setSession({
      access_token: parsed.accessToken,
      refresh_token: parsed.refreshToken
    });
    // Si los tokens expiraron o son inválidos, el enlace se considera fallido:
    // el llamador muestra el aviso de enlace inválido y la opción de solicitar otro.
    return !error;
  }

  async getSessionUserId(): Promise<string | null> {
    return (await this.getSession())?.userId ?? null;
  }

  async getSession(): Promise<{ userId: string; accessToken: string; email?: string | null } | null> {
    // getSession() de supabase-js refresca el token vencido automáticamente
    // (autoRefreshToken): la firma de escritura siempre sale vigente.
    const { data } = await this.client.auth.getSession();
    const session = data.session;

    if (!session) {
      return null;
    }

    return {
      userId: session.user.id,
      accessToken: session.access_token,
      email: session.user.email ?? null
    };
  }
}

/** Fábrica para `main.ts` (token `AUTH_GATEWAY`). */
export function provideSupabaseAuthGateway() {
  return { provide: AUTH_GATEWAY, useClass: SupabaseAuthGateway };
}
