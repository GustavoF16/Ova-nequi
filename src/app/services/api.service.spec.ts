import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NEVER } from 'rxjs';
import { ApiService } from './api.service';

describe('ApiService', () => {
  let service: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withXhr()), provideHttpClientTesting()]
    });

    service = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envía la encuesta con el usuario y las claves de Supabase', () => {
    service.saveSurvey({ respuesta1: 'si', respuesta2: 'no' }, 'ana@example.com').subscribe();

    const request = http.expectOne(item => item.url.endsWith('/surveys'));

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      user_email: 'ana@example.com',
      respuesta1: 'si',
      respuesta2: 'no'
    });
    expect(request.request.headers.get('apikey')).toBeTruthy();
    expect(request.request.headers.get('Authorization')).toContain('Bearer');

    request.flush(null, { status: 201, statusText: 'Created' });
  });

  it('propaga el error del servidor al guardar la simulación', () => {
    let status: number | undefined;

    service.saveSimulation({ numero: '3001234567', monto: 100 }, 'ana@example.com').subscribe({
      error: (error: HttpErrorResponse) => status = error.status
    });

    const request = http.expectOne(item => item.url.endsWith('/simulations'));
    request.flush(null, { status: 504, statusText: 'Gateway Timeout' });

    expect(status).toBe(504);
  });

  it('corta a los 10 segundos si el backend no responde', () => {
    vi.useFakeTimers();
    const post = vi.spyOn(TestBed.inject(HttpClient), 'post').mockReturnValue(NEVER);

    try {
      let message: string | undefined;

      service.saveCertificate({ nombre: 'Ana', fecha: '17/12/2026' }, 'ana@example.com').subscribe({
        error: (error: Error) => message = error.message
      });

      vi.advanceTimersByTime(10_000);

      expect(message).toContain('10 s');
    } finally {
      post.mockRestore();
      vi.useRealTimers();
    }
  });
});
