import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withPreloading, PreloadAllModules, Router } from '@angular/router';
import { provideHttpClient, withInterceptors, withXhr } from '@angular/common/http';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';

import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { ErrorHandler, isDevMode, provideZonelessChangeDetection } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { GlobalErrorHandler, LoggingService } from './app/services/logging.service';
import { loggingInterceptor } from './app/interceptors/logging.interceptor';
import { provideSupabaseAuthGateway } from './app/services/supabase-auth.gateway';
import { StorageService } from './app/services/storage.service';
import { AUTH_LOGGER, REMOTE_STATE_STORE } from './app/services/auth-remote.service';
import { registrarRecuperacionDeepLink } from './app/utils/recuperacion-deep-link';

bootstrapApplication(AppComponent, {
  providers: [
    provideZonelessChangeDetection(),
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    provideHttpClient(withXhr(), withInterceptors([loggingInterceptor])),
    provideSupabaseAuthGateway(),
    { provide: REMOTE_STATE_STORE, useExisting: StorageService },
    {
      provide: AUTH_LOGGER,
      useFactory: (logging: LoggingService) =>
        (evento: string, detalle: Record<string, unknown>) => logging.trace('auth', evento, detalle),
      deps: [LoggingService]
    },
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideRouter(routes, withPreloading(PreloadAllModules)), provideServiceWorker('ngsw-worker.js', {
            enabled: !isDevMode(),
            registrationStrategy: 'registerWhenStable:30000'
          }),
  ],
}).then(app => {
  const router = app.injector.get(Router);
  registrarRecuperacionDeepLink(router);
}).catch(error => console.error('No se pudo iniciar la aplicación', error));
