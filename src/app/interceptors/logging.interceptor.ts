import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, tap, throwError } from 'rxjs';
import { LoggingService } from '../services/logging.service';

export const loggingInterceptor: HttpInterceptorFn = (request, next) => {
  const logger = inject(LoggingService);
  const startedAt = performance.now();

  return next(request).pipe(
    // Every call is traced; only its metadata is stored, never headers or bodies.
    tap(event => {
      if (event instanceof HttpResponse) {
        logger.trace('http', 'Solicitud HTTP completada', {
          method: request.method,
          url: request.url,
          status: event.status,
          durationMs: Math.round(performance.now() - startedAt)
        });
      }
    }),
    catchError((error: HttpErrorResponse) => {
      logger.error('http', 'Solicitud HTTP fallida', {
        method: request.method,
        url: request.url,
        status: error.status,
        statusText: error.statusText,
        durationMs: Math.round(performance.now() - startedAt)
      });
      return throwError(() => error);
    })
  );
};
