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

  private readonly probeOrigin = this.buildProbeOrigin();
  private probeInFlight: Promise<boolean> | null = null;
  private probeSequence = 0;
  /**
   * Se incrementa con cada señal de desconexión (evento `offline` o plugin nativo).
   * Un sondeo que empezó antes de esa señal ya no puede volver a marcar "en línea".
   */
  private offlineGeneration = 0;
  private lastProbeError: string | undefined;
  private lastProbeResponse: { type: string; status: number } | undefined;

  constructor() {
    if (typeof window !== 'undefined' && window.addEventListener) {
      // El evento "online" solo avisa de que hay una interfaz de red: se
      // confirma con una petición real antes de dar la conexión por buena.
      const onOnline = () => void this.probeNow('evento online');
      const onOffline = () => this.markOffline('evento offline');
      const onFocus = () => void this.probeNow('ventana enfocada');
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          void this.probeNow('ventana visible');
        }
      };
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVisibilityChange);

      const probeTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          return;
        }
        void this.probeNow('comprobación periódica');
      }, PROBE_INTERVAL_MS);
      // Se dan de baja todos los escuchas al destruir el injector: si no,
      // cada instancia creada en una prueba sigue reaccionando a los eventos.
      this.destroyRef.onDestroy(() => {
        clearInterval(probeTimer);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVisibilityChange);
      });
    }
  }

  /**
   * Arranca el sondeo y el estado nativo de red. Se llama desde la inicialización
   * de la app para no ejecutar operaciones asíncronas dentro del constructor.
   */
  public init(): void {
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
    const generation = this.offlineGeneration;
    const chain = this.probeConnectivity()
      .then(reachable => {
        // Si llegó una señal de offline mientras el sondeo estaba en vuelo, su
        // resultado ya no es válido: no se debe volver a marcar "en línea".
        const stale = generation !== this.offlineGeneration;
        const effective = !stale && reachable && this.checkConnection();
        const details: Record<string, unknown> = {
          motivo: reason,
          alcanzable: reachable,
          ms: Date.now() - startedAt,
          navegadorEnLinea: this.checkConnection()
        };
        if (stale) {
          details['resultadoDescartado'] = true;
        }
        if (this.lastProbeResponse) {
          details['respuestaTipo'] = this.lastProbeResponse.type;
          details['respuestaEstado'] = this.lastProbeResponse.status;
        }
        if (!reachable && this.lastProbeError) {
          details['error'] = this.lastProbeError;
        }
        this.loggingService.trace('network', 'Prueba de conectividad', details);
        if (!stale) {
          this.updateConnection(effective, reason);
        }
        return effective;
      })
      .finally(() => {
        this.probeInFlight = null;
      });

    this.probeInFlight = chain;
    return chain;
  }

  private checkConnection(): boolean {
    if (typeof window === 'undefined' || !('navigator' in window)) {
      return true;
    }

    return navigator.onLine;
  }

  private buildProbeOrigin(): string {
    try {
      return new URL(environment.apiUrl).origin;
    } catch {
      return '';
    }
  }

  /**
   * URL única en cada intento: así ninguna caché (navegador o Service Worker)
   * puede responder por la red y hacer creer que hay conexión.
   *
   * Se usa el endpoint de versión del servicio Storage de Supabase, que
   * responde 200 sin API key y con CORS abierto (`Access-Control-Allow-Origin: *`):
   * antes se sondeaba `/rest/v1/`, que devuelve 401 y dejaba un error de consola
   * en cada sondeo (cada 20 s) en la WebView. Con `mode: 'cors'` la respuesta no
   * es opaca y se puede leer su estado (200 en línea, 5xx servicio caído).
   */
  private buildProbeUrl(): string {
    if (!this.probeOrigin) {
      return '/';
    }

    const nonce = `${Date.now()}-${this.probeSequence += 1}`;
    return `${this.probeOrigin}/storage/v1/version?probe=${nonce}`;
  }

  /**
   * Petición mínima al servicio que usa la app. Cualquier respuesta (< 500)
   * demuestra que hay salida a internet; solo un error de red o el timeout
   * significan que no la hay.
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
      const response = await fetch(this.buildProbeUrl(), {
        method: 'HEAD',
        mode: 'cors',
        cache: 'no-store',
        signal: controller.signal
      });
      this.lastProbeResponse = { type: response.type, status: response.status };
      // Un 5xx (por ejemplo el 504 de un proxy o del gateway de Supabase)
      // significa que el servicio no está utilizable aunque algo responda.
      this.lastProbeError = response.status >= 500
        ? `respuesta ${response.status} del servidor`
        : undefined;
      return response.status < 500;
    } catch (error) {
      this.lastProbeResponse = undefined;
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

  private markOffline(reason: string) {
    this.offlineGeneration += 1;
    this.updateConnection(false, reason);
  }

  /** Punto de extensión: en pruebas se sustituye por un plugin falso. */
  private networkPlugin = Network;

  private async initializeNativeNetwork(): Promise<void> {
    try {
      const status = await this.networkPlugin.getStatus();
      if (!status.connected) {
        this.markOffline('estado nativo');
      } else {
        void this.probeNow('estado nativo');
      }

      await this.networkPlugin.addListener('networkStatusChange', networkStatus => {
        if (networkStatus.connected) {
          void this.probeNow('cambio nativo');
        } else {
          this.markOffline('cambio nativo');
        }
      });
    } catch (error) {
      console.warn('No se pudo inicializar el estado nativo de red.', error);
    }
  }
}
