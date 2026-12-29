import { SupabaseAuthGateway } from './supabase-auth.gateway';

type SignUpMock = ReturnType<typeof vi.fn>;

/** Sustituye el cliente real por un doble con solo `auth.signUp` (sin red). */
function crearGatewayConSignUp(signUp: SignUpMock): SupabaseAuthGateway {
  const gateway = new SupabaseAuthGateway();
  (gateway as unknown as { client: { auth: { signUp: SignUpMock } } }).client = {
    auth: { signUp }
  };
  return gateway;
}

describe('SupabaseAuthGateway.signUp', () => {
  it('devuelve ok con el userId cuando Supabase crea el usuario (identities no vacío)', async () => {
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

  it('no trata como existente un usuario nuevo aunque no haya sesión (confirmación ON)', async () => {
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
