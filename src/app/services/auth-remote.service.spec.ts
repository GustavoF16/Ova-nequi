import { TestBed } from '@angular/core/testing';
import {
  AUTH_GATEWAY,
  AUTH_LOGGER,
  AuthGateway,
  AuthGatewayResult,
  AuthRemoteService,
  AuthSession,
  evaluarProbe,
  REMOTE_STATE_STORE,
  RemoteStateStore,
  VinculacionRecord
} from './auth-remote.service';

/** Doble falso del gateway: cada caso declara su respuesta. */
class FakeGateway implements AuthGateway {
  signInResult: AuthGatewayResult = { ok: false, error: new TypeError('Failed to fetch') };
  signUpResult: AuthGatewayResult = { ok: false, error: new TypeError('Failed to fetch') };
  updateResult: AuthGatewayResult = { ok: false, error: new TypeError('Failed to fetch') };
  resetResult: AuthGatewayResult = { ok: true };
  sessionUserId: string | null = null;
  sessionEmail: string | null = null;
  signInCalls = 0;
  signOutCalls = 0;
  resetCalls = 0;
  signOutError: Error | null = null;

  async signIn(): Promise<AuthGatewayResult> {
    this.signInCalls++;
    return this.signInResult;
  }

  async signUp(): Promise<AuthGatewayResult> {
    return this.signUpResult;
  }

  async signOut(): Promise<AuthGatewayResult> {
    this.signOutCalls++;
    if (this.signOutError) {
      throw this.signOutError;
    }
    return { ok: true };
  }

  async updateUserPassword(): Promise<AuthGatewayResult> {
    return this.updateResult;
  }

  async resetPasswordForEmail(): Promise<AuthGatewayResult> {
    this.resetCalls++;
    return this.resetResult;
  }

  async getSessionUserId(): Promise<string | null> {
    return this.sessionUserId;
  }

  async getSession(): Promise<AuthSession | null> {
    return this.sessionUserId
      ? { userId: this.sessionUserId, accessToken: 'jwt-falso', email: this.sessionEmail }
      : null;
  }
}

/** Doble falso del almacén de estados (1.4 lo implementa de verdad). */
class FakeStore implements RemoteStateStore {
  vinculacion = new Map<string, VinculacionRecord>();
  passwordState = new Map<string, 'IDLE' | 'DESCONOCIDO' | 'LOCAL_PENDIENTE' | 'REQUIERE_PROMPT'>();
  material = new Map<string, 'PERSISTIDO' | 'EN_MEMORIA' | 'PERDIDO'>();

  async loadVinculacion(email: string) {
    return this.vinculacion.get(email) ?? null;
  }

  async saveVinculacion(record: VinculacionRecord) {
    this.vinculacion.set(record.email, record);
  }

  async loadPasswordState(email: string) {
    return this.passwordState.get(email) ?? 'IDLE';
  }

  async savePasswordState(email: string, state: 'IDLE' | 'DESCONOCIDO' | 'LOCAL_PENDIENTE' | 'REQUIERE_PROMPT') {
    this.passwordState.set(email, state);
  }

  async loadMaterialState(email: string) {
    return this.material.get(email) ?? null;
  }

  async saveMaterialState(email: string, state: 'PERSISTIDO' | 'EN_MEMORIA' | 'PERDIDO' | null) {
    if (state === null) {
      this.material.delete(email);
    } else {
      this.material.set(email, state);
    }
  }
}

const EMAIL = 'ana@example.com';
const UUID = '11111111-2222-3333-4444-555555555555';

function crear() {
  const gateway = new FakeGateway();
  const store = new FakeStore();
  const eventos: Array<{ evento: string; detalle: Record<string, unknown> }> = [];

  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_GATEWAY, useValue: gateway },
      { provide: REMOTE_STATE_STORE, useValue: store },
      { provide: AUTH_LOGGER, useValue: (evento: string, detalle: Record<string, unknown>) => eventos.push({ evento, detalle }) }
    ]
  });

  const service = TestBed.inject(AuthRemoteService);

  return { gateway, store, service, eventos };
}

describe('AuthRemoteService', () => {
  // ------------------------------------------------------------------
  // U1 — SIN_VINCULAR → PENDIENTE → VINCULADA (5.1)
  // ------------------------------------------------------------------
  it('U1: sin red queda PENDIENTE y el siguiente intento con red llega a VINCULADA', async () => {
    const { gateway, store, service } = crear();

    // Sin red: signIn y signUp fallan por red → PENDIENTE.
    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('PENDIENTE');
    expect(store.vinculacion.get(EMAIL)?.estado).toBe('PENDIENTE');

    // Con red (signIn OK): VINCULADA con el UUID remoto guardado (R2).
    gateway.signInResult = { ok: true, userId: UUID };
    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('VINCULADA');

    const record = store.vinculacion.get(EMAIL);
    expect(record?.estado).toBe('VINCULADA');
    expect(record?.remoteUserId).toBe(UUID);
  });

  // ------------------------------------------------------------------
  // U2 — signUp "ya existe" → RESTRINGIDO sin sobrescribir (5.1)
  // ------------------------------------------------------------------
  it('U2: «ya existe» deja RESTRINGIDO y nunca sobrescribe un vínculo previo', async () => {
    const { gateway, store, service } = crear();

    gateway.signUpResult = { ok: false, error: { code: 'user_already_exists' } };
    expect(await service.altaCuenta(EMAIL, 'Secreta-123')).toBe('RESTRINGIDO');
    expect(store.vinculacion.get(EMAIL)?.estado).toBe('RESTRINGIDO');

    // Con un vínculo previo: RESTRINGIDO NO lo pisa (U2).
    store.vinculacion.set(EMAIL, { estado: 'VINCULADA', remoteUserId: UUID, email: EMAIL });
    expect(await service.altaCuenta(EMAIL, 'Secreta-123')).toBe('RESTRINGIDO');
    expect(store.vinculacion.get(EMAIL)?.estado).toBe('VINCULADA');
  });

  // ------------------------------------------------------------------
  // U3 — signIn sin red → PENDIENTE (5.1)
  // ------------------------------------------------------------------
  it('U3: sin red en el login la vinculación queda PENDIENTE, sin errores', async () => {
    const { gateway, service } = crear();

    gateway.signInResult = { ok: false, error: new TypeError('Failed to fetch') };
    gateway.signUpResult = { ok: false, error: new TypeError('Failed to fetch') };

    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('PENDIENTE');
  });

  // ------------------------------------------------------------------
  // U4 — signIn falla → signUp OK → VINCULADA, sin inferir del error (5.1)
  // ------------------------------------------------------------------
  it('U4: si signIn falla se intenta signUp sin inferir del error', async () => {
    const { gateway, store, service } = crear();

    // signIn rechaza (p. ej. cuenta aún no creada); signUp la crea.
    gateway.signInResult = { ok: false, error: { code: 'invalid_credentials' } };
    gateway.signUpResult = { ok: true, userId: UUID };

    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('VINCULADA');
    expect(store.vinculacion.get(EMAIL)?.remoteUserId).toBe(UUID);
    expect(gateway.signInCalls).toBe(1);
  });

  // ------------------------------------------------------------------
  // U19/C1 — código desconocido → estado conservador (nunca VINCULADA)
  // ------------------------------------------------------------------
  it('U19: ante un código desconocido queda PENDIENTE (conservador) y registra el crudo', async () => {
    const { gateway, store, service, eventos } = crear();

    gateway.signUpResult = { ok: false, error: { code: 'mfa_challenge_required' } };

    expect(await service.altaCuenta(EMAIL, 'Secreta-123')).toBe('PENDIENTE');
    expect(store.vinculacion.get(EMAIL)?.estado).toBe('PENDIENTE');
    expect(eventos.at(-1)?.evento).toBe('vinculacion-desconocida');
    expect(eventos.at(-1)?.detalle['crudo']).toBe('mfa_challenge_required');
  });

  // ------------------------------------------------------------------
  // U5 — Tabla 5.5.3 completa (7 filas)
  // ------------------------------------------------------------------
  describe('U5 — tabla de decisión 5.5.3', () => {
    const filas: Array<{
      nombre: string;
      localConP: boolean;
      probe: 'ACEPTADA_VERIFICADA' | 'ACEPTADA_NO_ESPERADA' | 'RECHAZADA' | 'SIN_RESPUESTA';
      permiteConcluir: boolean;
      nuevoEstado: 'IDLE' | 'DESCONOCIDO' | 'REQUIERE_PROMPT';
      accion: string;
    }> = [
      {
        nombre: 'local ✓ + ACEPTADA_VERIFICADA → consistente → IDLE',
        localConP: true, probe: 'ACEPTADA_VERIFICADA',
        permiteConcluir: true, nuevoEstado: 'IDLE', accion: 'idle'
      },
      {
        nombre: 'local ✓ + RECHAZADA → divergencia → pedir la de la nube',
        localConP: true, probe: 'RECHAZADA',
        permiteConcluir: true, nuevoEstado: 'REQUIERE_PROMPT', accion: 'prompt-nube'
      },
      {
        nombre: 'local ✓ + SIN_RESPUESTA → nada concluido → DESCONOCIDO',
        localConP: true, probe: 'SIN_RESPUESTA',
        permiteConcluir: false, nuevoEstado: 'DESCONOCIDO', accion: 'sin-conclusion'
      },
      {
        nombre: 'local ✗ + ACEPTADA_VERIFICADA → el cambio SÍ se aplicó → prompt',
        localConP: false, probe: 'ACEPTADA_VERIFICADA',
        permiteConcluir: true, nuevoEstado: 'REQUIERE_PROMPT', accion: 'prompt-cambio-aplicado'
      },
      {
        nombre: 'local ✗ + RECHAZADA → ninguna acepta P → contraseña incorrecta',
        localConP: false, probe: 'RECHAZADA',
        permiteConcluir: true, nuevoEstado: 'DESCONOCIDO', accion: 'contrasena-incorrecta'
      },
      {
        nombre: 'local ✗ + SIN_RESPUESTA → nada concluido → DESCONOCIDO',
        localConP: false, probe: 'SIN_RESPUESTA',
        permiteConcluir: false, nuevoEstado: 'DESCONOCIDO', accion: 'sin-conclusion'
      },
      {
        nombre: 'cualquiera + ACEPTADA_NO_ESPERADA → otra cuenta → pedir cuenta correcta',
        localConP: true, probe: 'ACEPTADA_NO_ESPERADA',
        permiteConcluir: false, nuevoEstado: 'DESCONOCIDO', accion: 'pedir-cuenta-correcta'
      }
    ];

    for (const fila of filas) {
      it(fila.nombre, () => {
        const decision = evaluarProbe({ localConP: fila.localConP, probe: fila.probe });

        expect(decision.permiteConcluir).toBe(fila.permiteConcluir);
        expect(decision.nuevoEstado).toBe(fila.nuevoEstado);
        expect(decision.accion).toBe(fila.accion);
      });
    }
  });

  // ------------------------------------------------------------------
  // U6 / U7 — estados del material (5.5.2)
  // ------------------------------------------------------------------
  it('U6: reintento automático SOLO con material PERSISTIDO', () => {
    expect(AuthRemoteService.reintentoAutomaticoPermitido('PERSISTIDO')).toBe(true);
    expect(AuthRemoteService.reintentoAutomaticoPermitido('EN_MEMORIA')).toBe(false);
    expect(AuthRemoteService.reintentoAutomaticoPermitido('PERDIDO')).toBe(false);
    expect(AuthRemoteService.reintentoAutomaticoPermitido(null)).toBe(false);
  });

  it('U7: EN_MEMORIA no sobrevive al reinicio → PERDIDO; PERSISTIDO se conserva', () => {
    expect(AuthRemoteService.materialTrasReinicio('EN_MEMORIA')).toBe('PERDIDO');
    expect(AuthRemoteService.materialTrasReinicio('PERSISTIDO')).toBe('PERSISTIDO');
    expect(AuthRemoteService.materialTrasReinicio('PERDIDO')).toBe('PERDIDO');
    expect(AuthRemoteService.materialTrasReinicio(null)).toBe('PERDIDO');
  });

  it('U7: LOCAL_PENDIENTE con material persistido tras «reinicio» sigue reintegrable', async () => {
    const { store, service } = crear();

    await service.savePasswordState(EMAIL, 'LOCAL_PENDIENTE');
    await service.saveMaterialState(EMAIL, 'PERSISTIDO');

    // Simula reapertura: el estado y el material siguen en el almacén.
    expect(await service.loadPasswordState(EMAIL)).toBe('LOCAL_PENDIENTE');
    const material = await service.loadMaterialState(EMAIL);
    expect(material).toBe('PERSISTIDO');
    expect(AuthRemoteService.reintentoAutomaticoPermitido(material)).toBe(true);
    expect(store.vinculacion.size).toBe(0);
  });

  // ------------------------------------------------------------------
  // U8 — probe() con identidad (T17)
  // ------------------------------------------------------------------
  it('U8: probe() con cuenta no esperada → ACEPTADA_NO_ESPERADA y sin conclusión', async () => {
    const { gateway, service, eventos } = crear();

    // Supabase acepta la contraseña pero devuelve OTRO UUID.
    gateway.signInResult = { ok: true, userId: 'otro-uuid-ajeno' };

    const resultado = await service.probe(EMAIL, 'Secreta-123', UUID);

    expect(resultado).toBe('ACEPTADA_NO_ESPERADA');
    expect(evaluarProbe({ localConP: true, probe: resultado }).permiteConcluir).toBe(false);
    expect(eventos.at(-1)?.evento).toBe('probe-cuenta-no-esperada');
  });

  it('U8: probe() con UUID coincidente → ACEPTADA_VERIFICADA (conclusión válida)', async () => {
    const { gateway, service } = crear();

    gateway.signInResult = { ok: true, userId: UUID };

    expect(await service.probe(EMAIL, 'Secreta-123', UUID)).toBe('ACEPTADA_VERIFICADA');
  });

  it('U8: probe() sin red → SIN_RESPUESTA y jamás RECHAZADA', async () => {
    const { gateway, service } = crear();

    gateway.signInResult = { ok: false, error: new TypeError('Failed to fetch') };
    expect(await service.probe(EMAIL, 'Secreta-123', UUID)).toBe('SIN_RESPUESTA');

    // Rechazo explícito → RECHAZADA (sí concluido: P no es la suya).
    gateway.signInResult = { ok: false, error: { code: 'invalid_credentials' } };
    expect(await service.probe(EMAIL, 'Secreta-123', UUID)).toBe('RECHAZADA');
  });

  // ------------------------------------------------------------------
  // 5.5 — cambio de contraseña remoto-primero
  // ------------------------------------------------------------------
  it('5.5: updateUser OK → LOCAL_PENDIENTE (el llamador escribe el material)', async () => {
    const { gateway, service } = crear();

    gateway.updateResult = { ok: true };
    expect(await service.cambiarPasswordRemoto('Nueva-456')).toBe('LOCAL_PENDIENTE');
  });

  it('5.5: timeout/red → DESCONOCIDO (nunca se infiere desde la red)', async () => {
    const { gateway, service, eventos } = crear();

    gateway.updateResult = { ok: false, error: new TypeError('Failed to fetch') };
    expect(await service.cambiarPasswordRemoto('Nueva-456')).toBe('DESCONOCIDO');
    expect(eventos.at(-1)?.evento).toBe('password-desc-conocido');
  });

  it('5.5: error explícito del servidor → IDLE (nada cambia)', async () => {
    const { gateway, service } = crear();

    gateway.updateResult = { ok: false, error: { code: 'weak_password' } };
    expect(await service.cambiarPasswordRemoto('123')).toBe('IDLE');
  });

  // ------------------------------------------------------------------
  // 5.2 — signOut anterior antes del signIn nuevo (cambio de cuenta)
  // ------------------------------------------------------------------
  it('5.2: al cambiar de cuenta cierra la sesión ANTES del signIn nuevo', async () => {
    const { gateway, service } = crear();

    // Sesión activa que NO corresponde a la cuenta que se va a vincular.
    gateway.sessionUserId = 'otro-uuid-ajeno';
    gateway.signInResult = { ok: true, userId: UUID };

    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('VINCULADA');
    expect(gateway.signOutCalls).toBe(1);
    expect(gateway.signInCalls).toBe(1);
  });

  it('5.2: con la sesión de la MISMA cuenta no se cierra nada antes del signIn', async () => {
    const { gateway, store, service } = crear();

    store.vinculacion.set(EMAIL, { estado: 'VINCULADA', remoteUserId: UUID, email: EMAIL });
    gateway.sessionUserId = UUID;
    gateway.signInResult = { ok: true, userId: UUID };

    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('VINCULADA');
    expect(gateway.signOutCalls).toBe(0);
  });

  it('5.2: un fallo del signOut previo jamás bloquea el login (best-effort)', async () => {
    const { gateway, service, eventos } = crear();

    gateway.sessionUserId = 'otro-uuid-ajeno';
    gateway.signOutError = new Error('sin red para cerrar sesión');
    gateway.signInResult = { ok: true, userId: UUID };

    expect(await service.vincular(EMAIL, 'Secreta-123')).toBe('VINCULADA');
    expect(eventos.some(e => e.evento === 'signout-previo-omitido')).toBe(true);
  });

  // ------------------------------------------------------------------
  // A4 — Recuperación de contraseña (reset por email)
  // ------------------------------------------------------------------
  it('A4: solicita el correo de recuperación y devuelve true si Supabase lo acepta', async () => {
    const { gateway, service } = crear();
    gateway.resetResult = { ok: true };

    expect(await service.solicitarRecuperacionPassword(EMAIL)).toBe(true);
    expect(gateway.resetCalls).toBe(1);
  });

  it('A4: si falla la solicitud devuelve false y registra el error sin datos sensibles', async () => {
    const { gateway, service, eventos } = crear();
    gateway.resetResult = { ok: false, error: { code: 'over_email_send_rate_limit' } };

    expect(await service.solicitarRecuperacionPassword(EMAIL)).toBe(false);
    expect(eventos.some(e => e.evento === 'recuperacion-error')).toBe(true);
  });

  it('A4: expone la sesión remota (con email) y permite cerrarla', async () => {
    const { gateway, service } = crear();
    gateway.sessionUserId = UUID;
    gateway.sessionEmail = EMAIL;

    expect(await service.sesionRemota()).toEqual({
      userId: UUID,
      accessToken: 'jwt-falso',
      email: EMAIL
    });

    await service.cerrarSesionRemota();
    expect(gateway.signOutCalls).toBe(1);
  });

  it('A4: sin sesión remota devuelve null y no lanza', async () => {
    const { service } = crear();
    expect(await service.sesionRemota()).toBeNull();
  });
});
