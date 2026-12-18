import type { Mock } from "vitest";
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { loggingInterceptor } from './logging.interceptor';
import { LoggingService } from '../services/logging.service';

describe('loggingInterceptor', () => {
  let client: HttpClient;
  let http: HttpTestingController;
  let logger: { trace: Mock; error: Mock };

  beforeEach(() => {
    logger = { trace: vi.fn(), error: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([loggingInterceptor])),
        provideHttpClientTesting(),
        { provide: LoggingService, useValue: logger }
      ]
    });

    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('registra una solicitud HTTP completada', () => {
    client.get('https://example.test/ok').subscribe();

    const request = http.expectOne('https://example.test/ok');
    request.flush({});

    expect(logger.trace).toHaveBeenCalledWith(
      'http',
      'Solicitud HTTP completada',
      expect.objectContaining({
        method: 'GET',
        url: 'https://example.test/ok',
        status: 200
      })
    );
  });

  it('registra una solicitud fallida y propaga el error', () => {
    let received: unknown;

    client.get('https://example.test/fail').subscribe({
      error: error => received = error
    });

    const request = http.expectOne('https://example.test/fail');
    request.flush('boom', { status: 504, statusText: 'Gateway Timeout' });

    expect(logger.error).toHaveBeenCalledWith(
      'http',
      'Solicitud HTTP fallida',
      expect.objectContaining({
        method: 'GET',
        status: 504,
        statusText: 'Gateway Timeout'
      })
    );
    expect(received).toBeTruthy();
  });
});
