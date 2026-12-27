import type { Mock } from "vitest";
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NEVER } from 'rxjs';
import { ApiService } from './api.service';
import { AUTH_GATEWAY } from './auth-remote.service';

/** UUID remoto ficticio de la cuenta de prueba. */
const UUID_ANA = 'uuid-ana-0001';

describe('ApiService', () => {
  let service: ApiService;
  let http: HttpTestingController;
  let gateway: { getSession: Mock };

  /** Deja que `defer` resuelva la sesión y se cree la petición HTTP. */
  async function esperarPeticion(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  /** Abre (o cierra) la sesión remota usada para firmar. */
  function abrirSesion(userId: string | null = UUID_ANA, accessToken = 'jwt-de-ana'): void {
    gateway.getSession.mockResolvedValue(
      userId ? { userId, accessToken } : null
    );
  }

  beforeEach(() => {
    gateway = {
      getSession: vi.fn().mockName("AuthGateway.getSession")
    };
    abrirSesion();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withXhr()),
        provideHttpClientTesting(),
        { provide: AUTH_GATEWAY, useValue: gateway }
      ]
    });

    service = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('U13: envía el JWT de la sesión, la apikey y user_id en el payload', async () => {
    service.saveSurvey({ respuesta1: 'si', respuesta2: 'no' }, 'ana@example.com').subscribe();
    await esperarPeticion();

    const request = http.expectOne(item => item.url.endsWith('/surveys'));

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      user_email: 'ana@example.com',
      respuesta1: 'si',
      respuesta2: 'no',
      user_id: UUID_ANA
    });
    expect(request.request.headers.get('apikey')).toBeTruthy();
    // El Bearer deja de ser la clave anon: es el JWT de la sesión vigente.
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-de-ana');

    request.flush(null, { status: 201, statusText: 'Created' });
  });

  it('U13: user_id y JWT salen de la misma sesión consultada en cada envío', async () => {
    service.saveSimulation({ numero: '3001234567', monto: 100 }, 'ana@example.com').subscribe();
    await esperarPeticion();
    http.expectOne(item => item.url.endsWith('/simulations')).flush(null, { status: 201, statusText: 'Created' });

    // Cambio de cuenta entre envíos: la firma usa SIEMPRE la sesión vigente.
    abrirSesion('uuid-carlos-0002', 'jwt-de-carlos');

    service.saveCertificate({ nombre: 'Ana', fecha: '17/12/2026' }, 'ana@example.com').subscribe();
    await esperarPeticion();

    const request = http.expectOne(item => item.url.endsWith('/certificates'));
    expect(request.request.body).toEqual(expect.objectContaining({ user_id: 'uuid-carlos-0002' }));
    expect(request.request.headers.get('Authorization')).toBe('Bearer jwt-de-carlos');

    request.flush(null, { status: 201, statusText: 'Created' });
    expect(gateway.getSession).toHaveBeenCalledTimes(2);
  });

  it('U14: sin sesión remota no se intenta el POST (error controlado → cola)', async () => {
    abrirSesion(null);

    let message: string | undefined;
    service.saveSurvey({ respuesta1: 'si', respuesta2: 'no' }, 'ana@example.com').subscribe({
      error: (error: Error) => message = error.message
    });
    await esperarPeticion();

    expect(message).toContain('Sin sesión remota');
    expect(http.match(() => true)).toEqual([]);
  });

  it('U14: si la sesión no se puede consultar tampoco se intenta el POST', async () => {
    gateway.getSession.mockRejectedValue(new Error('sin red para consultar la sesión'));

    let message: string | undefined;
    service.saveSurvey({ respuesta1: 'si', respuesta2: 'no' }, 'ana@example.com').subscribe({
      error: (error: Error) => message = error.message
    });
    await esperarPeticion();

    expect(message).toContain('Sin sesión remota');
    expect(http.match(() => true)).toEqual([]);
  });

  it('U14: un 401 se propaga sin descartar nada (la cola reintenta después)', async () => {
    let status: number | undefined;

    service.saveSurvey({ respuesta1: 'si', respuesta2: 'no' }, 'ana@example.com').subscribe({
      error: (error: HttpErrorResponse) => status = error.status
    });
    await esperarPeticion();

    const request = http.expectOne(item => item.url.endsWith('/surveys'));
    request.flush(null, { status: 401, statusText: 'Unauthorized' });

    // El error llega entero: el llamador (cola) conserva el ítem y reintenta
    // con el token que supabase-js refresca solo (R5).
    expect(status).toBe(401);
  });

  it('propaga el error del servidor al guardar la simulación', async () => {
    let status: number | undefined;

    service.saveSimulation({ numero: '3001234567', monto: 100 }, 'ana@example.com').subscribe({
      error: (error: HttpErrorResponse) => status = error.status
    });
    await esperarPeticion();

    const request = http.expectOne(item => item.url.endsWith('/simulations'));
    request.flush(null, { status: 504, statusText: 'Gateway Timeout' });

    expect(status).toBe(504);
  });

  it('corta a los 10 segundos si el backend no responde', async () => {
    vi.useFakeTimers();
    const post = vi.spyOn(TestBed.inject(HttpClient), 'post').mockReturnValue(NEVER);

    try {
      let message: string | undefined;

      service.saveCertificate({ nombre: 'Ana', fecha: '17/12/2026' }, 'ana@example.com').subscribe({
        error: (error: Error) => message = error.message
      });

      // `defer` resuelve la sesión en microtareas antes de crear el temporizador.
      await esperarPeticion();
      vi.advanceTimersByTime(10_000);

      expect(message).toContain('10 s');
    } finally {
      post.mockRestore();
      vi.useRealTimers();
    }
  });
});
