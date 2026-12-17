import { DestroyRef, Injectable, inject } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Network } from '@capacitor/network';
import { environment } from '../../environments/environment';
import { LoggingService } from './logging.service';

/** Cada cuánto se comprueba la conectividad real (no solo la interfaz de red). */
const PROBE_INTERVAL_MS = 20_000;
/** Tiempo máximo que puede tardar la prueba antes de considerarse sin conexión. */
const PROBE_TIMEOUT_MS = 5_000;

@Injectable({
  providedIn: 'root'
})
export class NetworkService {
  private readonly loggingService = inject(LoggingService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly onlineSubject = new BehaviorSubject<boolean>(this.checkConnection());
  public readonly online$ = this.onlineSubject.asObservable();

  private readonly probeUrl = this.buildProbeUrl();
  private probeInFlight: Promise<boolean> | null = null;
  private lastProbeError: string | undefined;

  constructor() {
    if (typeof window !== 'undefined' && window.addEventListener) {
      // El evento "online" solo avisa de que hay una interfaz de red: se
      // confirma con una petición real antes de dar la conexión por buena.
      window.addEventListener('online', () => void this.probeNow('evento online'));
      window.addEventListener('offline', () => this.updateConnection(false, 'evento offline'));
      window.addEventListener('focus', () => void this.probeNow('ventana enfocada'));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void this.probeNow('ventana visible');
        }
      });

      const probeTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          return;
        }
        void this.probeNow('comprobación periódica');
      }, PROBE_INTERVAL_MS);
      this.destroyRef.onDestroy(() => clearInterval(probeTimer));
    }

    void this.initializeNativeNetwork();
    void this.probeNow('inicio');
  }

  public get isOnline(): boolean {
    return this.onlineSubject.value;
  }

  /**
   * Comprueba la conectividad real ahora mismo. Las llamadas simultáneas
   * comparten la misma prueba en curso.
   */
  public probeNow(reason = 'manual'): Promise<boolean> {
    if (this.probeInFlight) {
      return this.probeInFlight;
    }

    const startedAt = Date.now();
    this.probeInFlight = this.probeConnectivity();

    return this.probeInFlight
      .then(reachable => {
        const details: Record<string, unknown> = {
          motivo: reason,
          alcanzable: reachable,
          ms: Date.now() - startedAt,
          navegadorEnLinea: this.checkConnection()
        };
        if (!reachable && this.lastProbeError) {
          details['error'] = this.lastProbeError;
        }
        this.loggingService.trace('network', 'Prueba de conectividad', details);
        this.updateConnection(reachable, reason);
        return reachable;
      })
      .finally(() => {
        this.probeInFlight = null;
      });
  }

  private checkConnection(): boolean {
    if (typeof window === 'undefined' || !('navigator' in window)) {
      return true;
    }

    return navigator.onLine;
  }

  private buildProbeUrl(): string {
    try {
      const origin = new URL(environment.apiUrl).origin;
      return `${origin}/rest/v1/?probe=${Date.now()}`;
    } catch {
      return '/';
    }
  }

  /**
   * Petición mínima al servicio que usa la app. Cualquier respuesta (aunque
   * sea 401) demuestra que hay salida a internet; solo un error de red o el
   * timeout significan que no la hay.
   */
  private async probeConnectivity(): Promise<boolean> {
    if (!this.checkConnection()) {
      this.lastProbeError = 'navigator.onLine = false';
      return false;
    }

    if (typeof fetch !== 'function') {
      return this.checkConnection();
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

    try {
      await fetch(this.probeUrl, {
        method: 'HEAD',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal
      });
      this.lastProbeError = undefined;
      return true;
    } catch (error) {
      this.lastProbeError = error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error);
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private updateConnection(status: boolean, reason: string) {
    if (this.onlineSubject.value === status) {
      return;
    }

    this.loggingService.trace('network', 'Cambio de estado de conexión', {
      enLinea: status,
      motivo: reason
    });
    this.onlineSubject.next(status);
  }

  private async initializeNativeNetwork(): Promise<void> {
    try {
      const status = await Network.getStatus();
      if (!status.connected) {
        this.updateConnection(false, 'estado nativo');
      } else {
        void this.probeNow('estado nativo');
      }

      await Network.addListener('networkStatusChange', networkStatus => {
        if (networkStatus.connected) {
          void this.probeNow('cambio nativo');
        } else {
          this.updateConnection(false, 'cambio nativo');
        }
      });
    } catch (error) {
      console.warn('No se pudo inicializar el estado nativo de red.', error);
    }
  }
}
