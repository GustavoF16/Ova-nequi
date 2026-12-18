import { TestBed } from '@angular/core/testing';
import { NetworkService } from './network.service';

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
            expect.stringContaining('/rest/v1/'),
            expect.objectContaining({ method: 'HEAD', mode: 'no-cors' })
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
});
