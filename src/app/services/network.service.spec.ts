import { TestBed } from '@angular/core/testing';
import { NetworkService } from './network.service';
import { environment } from '../../environments/environment';

describe('NetworkService', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
        TestBed.resetTestingModule();
    });

    function createService(): NetworkService {
        TestBed.configureTestingModule({ providers: [NetworkService] });
        return TestBed.inject(NetworkService);
    }

    it('confirma la conexión con una petición real al servicio de la app', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

        const service = createService();
        await service.probeNow();

        expect(service.isOnline).toBe(true);
        expect(fetchMock).toHaveBeenCalledWith(
            expect.stringContaining('/storage/v1/version?probe='),
            expect.objectContaining({ method: 'HEAD', mode: 'cors' })
        );
    });

    it('usa una URL distinta en cada prueba para no aceptar respuestas en caché', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        const service = createService();
        await service.probeNow();
        await service.probeNow();

        const urls = fetchMock.mock.calls.map(call => String(call[0]));
        expect(urls.length).toBeGreaterThanOrEqual(2);
        expect(new Set(urls).size).toBe(urls.length);
    });

    it('marca sin conexión cuando el servidor responde 504 aunque algo conteste', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 504 }));

        const service = createService();
        await service.probeNow();

        expect(service.isOnline).toBe(false);
    });

    it('marca sin conexión cuando la petición falla aunque el navegador diga que hay red', async () => {
        fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

        const service = createService();
        await service.probeNow();

        expect(navigator.onLine).toBe(true);
        expect(service.isOnline).toBe(false);
    });

    it('pasa a sin conexión de inmediato con el evento offline', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        const service = createService();
        await service.probeNow();
        expect(service.isOnline).toBe(true);

        window.dispatchEvent(new Event('offline'));

        expect(service.isOnline).toBe(false);
    });

    it('descarta la respuesta de un sondeo iniciado antes del evento offline', async () => {
        let resolveFetch!: (response: Response) => void;
        fetchMock.mockImplementation(() => new Promise<Response>(resolve => {
            resolveFetch = resolve;
        }));
        const service = createService();

        const probe = service.probeNow();
        window.dispatchEvent(new Event('offline'));
        expect(service.isOnline).toBe(false);

        resolveFetch(new Response(null, { status: 200 }));

        expect(await probe).toBe(false);
        expect(service.isOnline).toBe(false);
    });

    it('descarta el sondeo en vuelo si el plugin nativo avisa que se perdió la red', async () => {
        let resolveFetch!: (response: Response) => void;
        fetchMock.mockImplementation(() => new Promise<Response>(resolve => {
            resolveFetch = resolve;
        }));
        let listener: ((status: { connected: boolean }) => void) | undefined;
        const plugin = {
            getStatus: vi.fn().mockResolvedValue({ connected: true, connectionType: 'wifi' }),
            addListener: vi.fn().mockImplementation(async (_eventName: string, listenerFunc: unknown) => {
                listener = listenerFunc as (status: { connected: boolean }) => void;
                return { remove: vi.fn() };
            })
        };
        const service = createService();
        (service as unknown as { networkPlugin: typeof plugin }).networkPlugin = plugin;
        service.init();

        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        listener?.({ connected: false });
        expect(service.isOnline).toBe(false);

        resolveFetch(new Response(null, { status: 200 }));

        expect(await service.probeNow()).toBe(false);
        expect(service.isOnline).toBe(false);
    });

    it('vuelve a comprobar al recibir el evento online en vez de confiar en él', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
        const service = createService();
        await service.probeNow();
        window.dispatchEvent(new Event('offline'));
        expect(service.isOnline).toBe(false);

        fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
        const callsBefore = fetchMock.mock.calls.length;
        window.dispatchEvent(new Event('online'));

        await vi.waitFor(() => expect(service.isOnline).toBe(false));
        expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    it('corta la prueba a los 5 segundos y queda sin conexión', async () => {
        vi.useFakeTimers();
        fetchMock.mockImplementation((_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
                init.signal?.addEventListener('abort', () =>
                    reject(new DOMException('Aborted', 'AbortError'))
                );
            })
        );

        const service = createService();
        const probe = service.probeNow();
        await vi.advanceTimersByTimeAsync(5_000);

        expect(await probe).toBe(false);
        expect(service.isOnline).toBe(false);
    });

    it('arranca el sondeo y el estado nativo con init()', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
        const service = createService();

        service.init();
        await service.probeNow();

        expect(fetchMock).toHaveBeenCalled();
    });

    it('vuelve a comprobar al enfocar la ventana y al hacerse visible', async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
        const service = createService();
        await service.probeNow();
        const calls = fetchMock.mock.calls.length;

        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));

        await vi.waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(calls));
    });

    it('repite la comprobación periódica cada 20 segundos', async () => {
        vi.useFakeTimers();
        try {
            fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
            createService();

            await vi.advanceTimersByTimeAsync(20_000);

            expect(fetchMock).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('no lanza la comprobación periódica con la ventana oculta', async () => {
        vi.useFakeTimers();
        try {
            fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            const service = createService();
            const probeNow = vi.spyOn(service, 'probeNow');

            await vi.advanceTimersByTimeAsync(20_000);

            expect(probeNow).not.toHaveBeenCalledWith('comprobación periódica');
        } finally {
            delete (document as { hidden?: unknown }).hidden;
            vi.useRealTimers();
        }
    });

    it('usa una ruta de sondeo relativa cuando la URL de la API no es válida', () => {
        const originalApiUrl = environment.apiUrl;
        try {
            (environment as { apiUrl: string }).apiUrl = 'no-es-una-url';
            const service = createService();
            const buildProbeUrl = (service as unknown as { buildProbeUrl: () => string }).buildProbeUrl;

            expect(buildProbeUrl.call(service)).toBe('/');
        } finally {
            environment.apiUrl = originalApiUrl;
        }
    });

    it('marca sin conexión sin salir a la red cuando navigator.onLine es false', async () => {
        Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });

        try {
            const service = createService();

            expect(await service.probeNow()).toBe(false);
            expect(fetchMock).not.toHaveBeenCalled();
            expect(service.isOnline).toBe(false);
        } finally {
            delete (window.navigator as { onLine?: unknown }).onLine;
        }
    });

    it('se fía del estado de la interfaz cuando el navegador no expone fetch', async () => {
        vi.stubGlobal('fetch', undefined);
        const service = createService();

        expect(await service.probeNow()).toBe(true);
        expect(service.isOnline).toBe(true);
    });

    it('arranca con el estado nativo de red y reacciona a sus cambios', async () => {
        let listener: ((status: { connected: boolean }) => void) | undefined;
        const plugin = {
            getStatus: vi.fn().mockResolvedValue({ connected: false, connectionType: 'none' }),
            addListener: vi.fn().mockImplementation(async (_eventName: string, listenerFunc: unknown) => {
                listener = listenerFunc as (status: { connected: boolean }) => void;
                return { remove: vi.fn() };
            })
        };
        // Sondeo pendiente a propósito: esta prueba valida el estado nativo,
        // no la transición por respuesta de red (cubierta en otras pruebas).
        fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));

        const service = createService();
        (service as unknown as { networkPlugin: typeof plugin }).networkPlugin = plugin;
        const probeNow = vi.spyOn(service, 'probeNow');
        service.init();

        // El estado nativo dice que no hay red: queda sin conexión de inmediato.
        await vi.waitFor(() => expect(service.isOnline).toBe(false));
        expect(plugin.getStatus).toHaveBeenCalled();

        // Un cambio nativo a "conectado" lanza una comprobación real.
        listener?.({ connected: true });
        expect(probeNow).toHaveBeenCalledWith('cambio nativo');

        listener?.({ connected: false });
        expect(service.isOnline).toBe(false);
    });

    it('confirma la conexión real cuando el estado nativo dice conectado', async () => {
        const plugin = {
            getStatus: vi.fn().mockResolvedValue({ connected: true, connectionType: 'wifi' }),
            addListener: vi.fn().mockResolvedValue({ remove: vi.fn() })
        };
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        const service = createService();
        (service as unknown as { networkPlugin: typeof plugin }).networkPlugin = plugin;
        service.init();

        await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(service.isOnline).toBe(true);
    });

    it('sigue funcionando si el plugin nativo de red no está disponible', async () => {
        const plugin = {
            getStatus: vi.fn().mockRejectedValue(new Error('plugin no disponible')),
            addListener: vi.fn()
        };
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

        try {
            const service = createService();
            (service as unknown as { networkPlugin: typeof plugin }).networkPlugin = plugin;
            service.init();

            await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(
                'No se pudo inicializar el estado nativo de red.',
                expect.any(Error)
            ));
            expect(service).toBeTruthy();
        } finally {
            warn.mockRestore();
        }
    });
});
