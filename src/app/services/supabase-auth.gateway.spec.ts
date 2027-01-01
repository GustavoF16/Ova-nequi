import { describe, expect, it, vi } from 'vitest';
import { SupabaseAuthGateway } from '../services/supabase-auth.gateway';

describe('SupabaseAuthGateway — recuperación con deep link (A4 APK)', () => {
  it('parsea el fragmento de la URL de retorno de Supabase', () => {
    const url = 'ovanequi://recuperar#access_token=abc123&refresh_token=xyz789&type=recovery';
    expect(SupabaseAuthGateway.parsearUrlDeRecuperacion(url)).toEqual({
      accessToken: 'abc123',
      refreshToken: 'xyz789',
      type: 'recovery'
    });
  });

  it('devuelve null si no hay access_token', () => {
    const url = 'ovanequi://recuperar#type=recovery';
    expect(SupabaseAuthGateway.parsearUrlDeRecuperacion(url)).toBeNull();
  });

  it('en web usa redirectTo con el origen actual', () => {
    const original = (globalThis as any).Capacitor;
    (globalThis as any).Capacitor = { isNativePlatform: () => false };
    const url = SupabaseAuthGateway.redirectUrlDeRecuperacion();
    expect(url).toContain('/recuperar');
    expect(url).not.toBe('ovanequi://recuperar');
    (globalThis as any).Capacitor = original;
  });

  it('en nativo usa el esquema propio ovanequi://recuperar', () => {
    const original = (globalThis as any).Capacitor;
    (globalThis as any).Capacitor = { isNativePlatform: () => true };
    expect(SupabaseAuthGateway.redirectUrlDeRecuperacion()).toBe('ovanequi://recuperar');
    (globalThis as any).Capacitor = original;
  });
});

type AsyncMock = ReturnType<typeof vi.fn>;

/** Sustituye el cliente real por un doble con el `auth` indicado (sin red). */
function crearGateway(authFalso: Record<string, AsyncMock>): SupabaseAuthGateway {
  const gateway = new SupabaseAuthGateway();
  (gateway as unknown as { client: { auth: Record<string, AsyncMock> } }).client = {
    auth: authFalso
  };
  return gateway;
}

/** Sustituye el cliente real por un doble con solo `auth.signUp` (sin red). */
function crearGatewayConSignUp(signUp: AsyncMock): SupabaseAuthGateway {
  return crearGateway({ signUp });
}

describe('SupabaseAuthGateway.signUp', () => {
  it('devuelve ok con el userId cuando Supabase crea el usuario (identities no vacÃ­o)', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid-real', identities: [{ provider: 'email' }] }, session: null },
      error: null
    });
    const gateway = crearGatewayConSignUp(signUp);

    expect(await gateway.signUp('ovanequi.integration.e2e@gmail.com', 'Clave1234')).toEqual({
      ok: true,
      userId: 'uuid-real'
    });
  });

  it('detecta el usuario ofuscado (identities: []) de Confirm email ON + email existente y devuelve user_already_exists', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid-ofuscado', identities: [] }, session: null },
      error: null
    });
    const gateway = crearGatewayConSignUp(signUp);

    const resultado = await gateway.signUp('ovanequi.integration.e2e@gmail.com', 'Clave1234');

    expect(resultado.ok).toBe(false);
    expect(resultado.error).toEqual({ code: 'user_already_exists', message: 'User already registered' });
    expect(resultado.userId).toBeUndefined();
  });

  it('propaga el error de Supabase sin reinterpretarlo', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: null, session: null },
      error: { code: 'email_address_invalid', message: 'Email address is invalid' }
    });
    const gateway = crearGatewayConSignUp(signUp);

    expect(await gateway.signUp('x@example.com', 'Clave1234')).toEqual({
      ok: false,
      error: { code: 'email_address_invalid', message: 'Email address is invalid' }
    });
  });

  it('no trata como existente un usuario nuevo aunque no haya sesiÃ³n (confirmaciÃ³n ON)', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid-nuevo', identities: [{ provider: 'email' }] }, session: null },
      error: null
    });
    const gateway = crearGatewayConSignUp(signUp);

    expect(await gateway.signUp('nuevo@example.com', 'Clave1234')).toEqual({
      ok: true,
      userId: 'uuid-nuevo'
    });
  });

  it('si la respuesta no trae identities no lo trata como ofuscado (sin falsos positivos)', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid-sin-identities' }, session: null },
      error: null
    });
    const gateway = crearGatewayConSignUp(signUp);

    expect(await gateway.signUp('x@example.com', 'Clave1234')).toEqual({
      ok: true,
      userId: 'uuid-sin-identities'
    });
  });
});

describe('SupabaseAuthGateway.resetPasswordForEmail', () => {
  it('envÃ­a el correo de recuperaciÃ³n con redirectTo /recuperar', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ data: {}, error: null });
    const gateway = crearGateway({ resetPasswordForEmail });

    expect(await gateway.resetPasswordForEmail('ovanequi.integration.e2e@gmail.com')).toEqual({ ok: true });
    expect(resetPasswordForEmail).toHaveBeenCalledWith(
      'ovanequi.integration.e2e@gmail.com',
      expect.objectContaining({ redirectTo: expect.stringMatching(/\/recuperar$/) })
    );
  });

  it('propaga el error de Supabase sin reinterpretarlo', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }
    });
    const gateway = crearGateway({ resetPasswordForEmail });

    expect(await gateway.resetPasswordForEmail('ovanequi.integration.e2e@gmail.com')).toEqual({
      ok: false,
      error: { code: 'over_email_send_rate_limit', message: 'email rate limit exceeded' }
    });
  });
});

describe('SupabaseAuthGateway.getSession', () => {
  it('devuelve userId, accessToken y email de la sesiÃ³n vigente', async () => {
    const getSession = vi.fn().mockResolvedValue({
      data: {
        session: {
          access_token: 'jwt-de-sesion',
          user: { id: 'uuid-real', email: 'ovanequi.integration.e2e@gmail.com' }
        }
      },
      error: null
    });
    const gateway = crearGateway({ getSession });

    expect(await gateway.getSession()).toEqual({
      userId: 'uuid-real',
      accessToken: 'jwt-de-sesion',
      email: 'ovanequi.integration.e2e@gmail.com'
    });
  });

  it('sin sesiÃ³n devuelve null', async () => {
    const getSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
    const gateway = crearGateway({ getSession });

    expect(await gateway.getSession()).toBeNull();
  });
});

describe('SupabaseAuthGateway CAPTCHA opcional', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>)['__OVA_CAPTCHA_TOKEN__'];
  });

  it('sin token global no aÃ±ade options al signUp/signIn', async () => {
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid', identities: [{ provider: 'email' }] }, session: null },
      error: null
    });
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid' }, session: null },
      error: null
    });
    const gateway = crearGateway({ signUp, signInWithPassword });

    await gateway.signUp('a@example.com', 'Clave1234');
    await gateway.signIn('a@example.com', 'Clave1234');

    expect(signUp).toHaveBeenCalledWith({ email: 'a@example.com', password: 'Clave1234' });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'a@example.com', password: 'Clave1234' });
  });

  it('con token global lo envÃ­a como options.captchaToken en signUp y signIn', async () => {
    (globalThis as Record<string, unknown>)['__OVA_CAPTCHA_TOKEN__'] = 'token-captcha';
    const signUp = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid', identities: [{ provider: 'email' }] }, session: null },
      error: null
    });
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: { user: { id: 'uuid' }, session: null },
      error: null
    });
    const gateway = crearGateway({ signUp, signInWithPassword });

    await gateway.signUp('a@example.com', 'Clave1234');
    await gateway.signIn('a@example.com', 'Clave1234');

    expect(signUp).toHaveBeenCalledWith({
      email: 'a@example.com', password: 'Clave1234', options: { captchaToken: 'token-captcha' }
    });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'a@example.com', password: 'Clave1234', options: { captchaToken: 'token-captcha' }
    });
  });

  it('resetPasswordForEmail reenvÃ­a captchaToken y redirectTo cuando existen', async () => {
    (globalThis as Record<string, unknown>)['__OVA_CAPTCHA_TOKEN__'] = 'token-captcha';
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ data: {}, error: null });
    const gateway = crearGateway({ resetPasswordForEmail });

    await gateway.resetPasswordForEmail('a@example.com');

    expect(resetPasswordForEmail).toHaveBeenCalledWith('a@example.com', expect.objectContaining({
      captchaToken: 'token-captcha',
      redirectTo: expect.stringMatching(/\/recuperar$/)
    }));
  });
});
