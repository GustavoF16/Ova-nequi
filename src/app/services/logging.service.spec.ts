import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { LoggingService, GlobalErrorHandler } from './logging.service';
import { DIAGNOSTIC_KEYS } from './storage-keys';

const OriginalWorker = window.Worker;

describe('LoggingService', () => {
  let service: LoggingService;

  afterEach(() => {
    // hookWorker() reenvuelve window.Worker en cada instancia; sin restaurar,
    // las pruebas siguientes acumulan decenas de envoltorios.
    window.Worker = OriginalWorker;
  });

  beforeEach(() => {
    localStorage.clear();
    service = new LoggingService();
    service.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('stores diagnostic entries and redacts sensitive keys', () => {
    service.error('test', 'Request failed', {
      password: 'hidden',
      nested: { accessToken: 'also-hidden', status: 500 }
    });

    const entry = service.getEntries()[0];

    expect(entry.level).toBe('error');
    expect(entry.details).toEqual({
      password: '[REDACTED]',
      nested: {
        accessToken: '[REDACTED]',
        status: '500'
      }
    });
  });

  it('no reenvía los DEBUG a la consola por defecto', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    service.debug('test', 'traza silenciosa');

    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('reenvía los DEBUG a la consola cuando el eco está activo', () => {
    service.setDevEcho(true);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    service.debug('test', 'traza visible');

    expect(log).toHaveBeenCalledWith('[test] traza visible', undefined);
    service.setDevEcho(false);
    log.mockRestore();
  });

  it('el eco no se vuelve a capturar como entrada nueva', () => {
    service.setDevEcho(true);
    const antes = service.getEntries().length;

    service.debug('test', 'traza unica');

    expect(service.getEntries().length).toBe(antes + 1);
    service.setDevEcho(false);
  });

  it('guarda el eco activado para la próxima sesión', () => {
    service.setDevEcho(true);

    expect(localStorage.getItem(DIAGNOSTIC_KEYS.devEcho)).toBe('1');
    expect(new LoggingService().isDevEchoEnabled()).toBe(true);
    service.setDevEcho(false);
  });

  it('keeps only the most recent entries', () => {
    const cap = 20;
    (service as unknown as { maxEntries: number }).maxEntries = cap;
    const total = cap + 5;
    for (let index = 0; index < total; index += 1) {
      service.info('test', `Entry ${index}`);
    }

    const entries = service.getEntries();

    expect(entries.length).toBe(cap);
    expect(entries[0].message).toBe('Entry 5');
    expect(entries[cap - 1].message).toBe(`Entry ${total - 1}`);
  });

  it('conserva la mitad más reciente si localStorage está lleno', () => {
    for (let index = 0; index < 4; index += 1) {
      service.info('test', `Entry ${index}`);
    }

    const setItem = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (calls === 0) {
        calls += 1;
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    });

    service.info('test', 'Entry 4');
    vi.restoreAllMocks();

    const entries = service.getEntries();

    expect(entries[entries.length - 1].message).toBe('Entry 4');
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.length).toBeLessThan(5);
  });

  it('archiva en IndexedDB los registros que no caben y los incluye en la exportación', async () => {
    await (service as unknown as { clearArchive(): Promise<void> }).clearArchive();
    for (let index = 0; index < 4; index += 1) {
      service.info('test', `Entry ${index}`);
    }

    const setItem = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (calls === 0) {
        calls += 1;
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    });

    service.info('test', 'Entry 4');
    vi.restoreAllMocks();

    const exported = JSON.parse(await service.buildExportWithArchive('json')) as {
      entries: Array<{ message: string }>;
    };

    expect(exported.entries.map(item => item.message)).toContain('Entry 0');
    expect(exported.entries.length).toBeGreaterThanOrEqual(5);
  });

  it('clears stored entries', () => {
    service.info('test', 'Temporary entry');

    service.clear();

    expect(service.getEntries()).toEqual([]);
  });

  it('generates a unique non-empty diagnostic entry id', () => {
    service.info('test', 'First entry');
    service.info('test', 'Second entry');

    const [first, second] = service.getEntries();

    expect(first.id).toBeTruthy();
    expect(second.id).toBeTruthy();
    expect(first.id).not.toBe(second.id);
  });

  it('creates a stable session id backed by a secure source', () => {
    const stored = localStorage.getItem(DIAGNOSTIC_KEYS.session);

    expect(stored).toBeTruthy();
    expect(stored!.length).toBeGreaterThanOrEqual(16);
  });

  it('builds a detailed JSON export with environment metadata', () => {
    service.error('http', 'Solicitud HTTP fallida', { status: '504', url: 'https://example.test/x' });

    const parsed = JSON.parse(service.buildExport('json'));

    expect(parsed.metadata.application).toBe('OVA Nequi');
    expect(parsed.metadata.platform).toBe('web');
    expect(parsed.metadata.isNative).toBe(false);
    expect(parsed.metadata.exportedAt).toBeTruthy();
    expect(parsed.metadata.totalEntries).toBe(1);
    expect(parsed.metadata.counts.error).toBe(1);
    expect(parsed.entries[0].message).toBe('Solicitud HTTP fallida');
  });

  it('builds a readable TXT export with a header and entry details', () => {
    service.warn('sync', 'No se pudo sincronizar', { status: '504' });

    const text = service.buildExport('txt');

    expect(text).toContain('OVA Nequi - registros de diagnostico');
    expect(text).toContain('Plataforma: web');
    expect(text).toContain('WARN  sync | No se pudo sincronizar');
    expect(text).toContain('"status": "504"');
  });

  it('builds a CSV export with one escaped row per entry', () => {
    service.info('app', 'Mensaje con, coma y "comillas"');

    const lines = service.buildExport('csv').split('\r\n');

    expect(lines[0]).toBe('timestamp,level,source,route,message,details');
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain('"Mensaje con, coma y ""comillas"""');
  });

  it('captures console errors and warnings from any origin in the log', () => {
    console.error('Fallo de terceros', { status: 504 });
    console.warn('Aviso de terceros');

    const entries = service.getEntries();
    const errorEntry = entries.find(item => item.source === 'console' && item.level === 'error');
    const warnEntry = entries.find(item => item.source === 'console' && item.level === 'warn');

    expect(errorEntry).toBeTruthy();
    expect(errorEntry!.message).toBe('Fallo de terceros');
    expect(warnEntry).toBeTruthy();
    expect(warnEntry!.message).toBe('Aviso de terceros');
  });

  it('does not duplicate entries when the service logs its own errors', () => {
    service.error('test', 'Own failure');

    const entries = service.getEntries();

    expect(entries.length).toBe(1);
    expect(entries[0].source).toBe('test');
  });

  it('captures console logs and infos as well as errors and warnings', () => {
    console.log('Depuración de terceros', { paso: 1 });
    console.info('Información de terceros');

    const entries = service.getEntries();

    expect(entries.some(item => item.source === 'console' && item.level === 'debug' && item.message === 'Depuración de terceros')).toBe(true);
    expect(entries.some(item => item.source === 'console' && item.level === 'info' && item.message === 'Información de terceros')).toBe(true);
  });

  it('imports the errors captured before the application started', () => {
    const holder = window as unknown as { __ovaEarlyDiagnostics?: unknown[] };
    holder.__ovaEarlyDiagnostics = [
      { level: 'error', message: 'Fallo temprano', details: { source: 'main.js', line: 1 }, timestamp: '2026-12-15T10:00:00.000Z' }
    ];
    try {
      const lateService = new LoggingService();

      const entry = lateService.getEntries().find(item => item.source === 'early');

      expect(entry).toBeTruthy();
      expect(entry!.level).toBe('error');
      expect(entry!.message).toBe('Fallo temprano');
      expect(holder.__ovaEarlyDiagnostics!.length).toBe(0);
    } finally {
      delete holder.__ovaEarlyDiagnostics;
    }
  });

  it('stores trace entries at debug level', () => {
    service.trace('router', 'Navegación completada', { url: '/home' });

    const entry = service.getEntries()[0];

    expect(entry.level).toBe('debug');
    expect(entry.source).toBe('router');
    expect(entry.details).toEqual({ url: '/home' });
  });

  it('devuelve una lista vacía si el almacenamiento tiene datos corruptos', () => {
    localStorage.setItem(DIAGNOSTIC_KEYS.logs, 'no-es-json');

    expect(service.getEntries()).toEqual([]);
  });

  it('trunca los mensajes y valores muy largos', () => {
    service.info('test', 'x'.repeat(2000), { data: 'y'.repeat(2000) });

    const entry = service.getEntries()[0];

    expect(entry.message.length).toBe(1001);
    expect(entry.message.endsWith('…')).toBe(true);
    expect(String(entry.details?.['data']).endsWith('…')).toBe(true);
  });

  it('guarda los valores primitivos como detalle', () => {
    service.info('test', 'mensaje', 42);

    expect(service.getEntries()[0].details).toEqual({ value: '42' });
  });

  it('exporta como descarga en el navegador', async () => {
    service.info('test', 'Hola');
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:log');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const result = await service.export('txt');

    expect(result.destination).toBe('descarga del navegador');
    expect(result.fileName.endsWith('.txt')).toBe(true);
    expect(click).toHaveBeenCalled();

    createObjectURL.mockRestore();
    revokeObjectURL.mockRestore();
    click.mockRestore();
  });

  it('sanea errores y valores nulos como detalles', () => {
    service.error('test', 'fallo', new Error('detalle'));
    service.info('test', 'nulo', null);

    const entries = service.getEntries();

    expect(entries[0].details).toEqual(expect.objectContaining({ name: 'Error', message: 'detalle' }));
    expect(entries[1].details).toEqual({ value: 'null' });
  });

  it('reutiliza el id de sesión entre instancias', () => {
    const stored = localStorage.getItem(DIAGNOSTIC_KEYS.session);

    const second = new LoggingService();

    expect(second).toBeTruthy();
    expect(localStorage.getItem(DIAGNOSTIC_KEYS.session)).toBe(stored);
  });

  it('captura un Error pasado directamente a console', () => {
    console.error(new Error('error de terceros'));

    const entry = service.getEntries().find(item => item.source === 'console');

    expect(entry?.message).toBe('error de terceros');
  });

  it('usa un mensaje genérico para valores que no son texto ni Error', () => {
    console.log(42);

    const entry = service.getEntries().find(item => item.source === 'console');

    expect(entry?.message).toBe('Mensaje de consola');
    expect(entry?.details).toEqual({ args: { '0': '42' } });
  });

  it('registra el nivel debug y captura console.debug', () => {
    service.debug('test', 'detalle de depuración');
    console.debug('Depuración de consola');

    const entries = service.getEntries();

    expect(entries[0].level).toBe('debug');
    expect(entries.some(item => item.message === 'Depuración de consola')).toBe(true);
  });

  it('no vuelve a enganchar la consola con otra instancia', () => {
    const second = new LoggingService();

    second.info('test', 'desde la segunda instancia');

    expect(service.getEntries().filter(item => item.message === 'desde la segunda instancia').length).toBe(1);
  });

  it('captura errores globales y promesas rechazadas', () => {
    const handlers: Record<string, (event: unknown) => void> = {};
    const add = vi.spyOn(window, 'addEventListener').mockImplementation(((
      type: string,
      handler: (event: unknown) => void
    ) => {
      handlers[type] = handler;
    }) as typeof window.addEventListener);

    const isolated = new LoggingService();
    add.mockRestore();

    handlers['error']({ message: 'Fallo global', error: new Error('boom') });
    handlers['unhandledrejection']({ reason: 'motivo' });

    const entries = isolated.getEntries();

    expect(entries.some(item => item.message === 'Fallo global')).toBe(true);
    expect(entries.some(item => item.message === 'Promesa rechazada sin manejar')).toBe(true);
  });

  it('registra la creación de un Worker', () => {
    const url = URL.createObjectURL(new Blob(['self.onmessage = () => {};'], { type: 'text/javascript' }));

    try {
      const worker = new Worker(url);
      worker.terminate();

      expect(service.getEntries().some(item => item.message === 'Web Worker creado')).toBe(true);
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  it('delega los errores no controlados de Angular al log', () => {
    const logger = TestBed.inject(LoggingService);
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);

    TestBed.runInInjectionContext(() => new GlobalErrorHandler().handleError(new Error('angular')));

    expect(error).toHaveBeenCalledWith('angular', 'Error no controlado de Angular', expect.any(Error));
  });

  it('recorta el archivo de IndexedDB al límite de entradas', async () => {
    await (service as unknown as { clearArchive(): Promise<void> }).clearArchive();
    (service as unknown as { maxEntries: number }).maxEntries = 2;

    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === 'ova-nequi-diagnostic-logs') {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    });

    for (let index = 0; index < 6; index += 1) {
      service.info('test', `Entry ${index}`);
    }
    vi.restoreAllMocks();

    const archived = await (service as unknown as { loadArchivedEntries(): Promise<Array<{ message: string }>> })
      .loadArchivedEntries();

    expect(archived.length).toBeLessThanOrEqual(2);
  });

  it('degrada correctamente sin IndexedDB', async () => {
    vi.stubGlobal('indexedDB', undefined);

    try {
      service.clear();
      service.info('test', 'sin indexeddb');
      const exported = await service.buildExportWithArchive('json');

      expect(JSON.parse(exported).metadata.application).toBe('OVA Nequi');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('exporta en nativo usando el sistema de archivos', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);

    const result = await service.export('txt');

    expect(result.fileName.endsWith('.txt')).toBe(true);
    expect(result.destination).toBeTruthy();
    expect(result.destination).not.toBe('descarga del navegador');
  });

  it('usa un contador de respaldo cuando no hay Web Crypto', () => {
    localStorage.clear();
    vi.stubGlobal('crypto', undefined);

    try {
      new LoggingService();

      expect(localStorage.getItem(DIAGNOSTIC_KEYS.session)).toMatch(/^\d+-\d+$/);
    } finally {
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });

  it('genera el id con getRandomValues si randomUUID no existe', () => {
    localStorage.clear();
    const original = crypto.getRandomValues.bind(crypto);
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array<ArrayBuffer>) => original(bytes) });

    try {
      new LoggingService();

      expect(localStorage.getItem(DIAGNOSTIC_KEYS.session)).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      vi.unstubAllGlobals();
      localStorage.clear();
    }
  });

  it('devuelve false si localStorage no deja leer el eco de depuración', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denegado');
    });

    const enabled = (service as unknown as { loadDevEcho(): boolean }).loadDevEcho();

    getItem.mockRestore();
    expect(enabled).toBe(false);
  });

  it('no archiva una lista vacía y tolera fallos del archivo', async () => {
    const priv = service as unknown as {
      archiveEntries(entries: unknown[]): void;
      archiveQueue: Promise<void>;
      appendToArchive(entries: unknown[]): Promise<void>;
    };

    priv.archiveEntries([]);
    priv.appendToArchive = vi.fn().mockRejectedValue(new Error('fallo'));
    priv.archiveEntries([{ id: '1' }]);
    await priv.archiveQueue;

    expect(priv.appendToArchive).toHaveBeenCalled();
  });

  it('omite el archivo si IndexedDB no está disponible', async () => {
    vi.stubGlobal('indexedDB', undefined);

    try {
      await (service as unknown as { appendToArchive(entries: unknown[]): Promise<void> })
        .appendToArchive([{ id: 'x' }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('poda el archivo de IndexedDB cuando supera el máximo', async () => {
    const priv = service as unknown as {
      maxEntries: number;
      clearArchive(): Promise<void>;
      appendToArchive(entries: unknown[]): Promise<void>;
      loadArchivedEntries(): Promise<unknown[]>;
    };
    await priv.clearArchive();
    priv.maxEntries = 1;

    await priv.appendToArchive([{ message: 'a' }, { message: 'b' }, { message: 'c' }]);

    expect((await priv.loadArchivedEntries()).length).toBeLessThanOrEqual(1);
  });

  it('devuelve lista vacía si falla la lectura del archivo', async () => {
    const priv = service as unknown as {
      openArchive(): Promise<unknown>;
      loadArchivedEntries(): Promise<unknown[]>;
    };
    priv.openArchive = vi.fn().mockResolvedValue({
      transaction: () => {
        throw new Error('roto');
      },
      close: vi.fn()
    });

    expect(await priv.loadArchivedEntries()).toEqual([]);
  });

  it('resuelve null si indexedDB.open lanza una excepción', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('roto');
      }
    });

    try {
      expect(await (service as unknown as { openArchive(): Promise<unknown> }).openArchive()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('no reengancha los listeners globales dos veces', () => {
    (service as unknown as { registerGlobalListeners(): void }).registerGlobalListeners();

    expect((service as unknown as { listenersRegistered: boolean }).listenersRegistered).toBe(true);
  });

  it('registra errores y mensajes inválidos de un Web Worker', () => {
    const url = URL.createObjectURL(new Blob(['self.onmessage = () => {};'], { type: 'text/javascript' }));

    try {
      const worker = new Worker(url);
      worker.dispatchEvent(new ErrorEvent('error', { message: 'boom', filename: 'w.js', lineno: 2 }));
      worker.dispatchEvent(new Event('messageerror'));
      worker.terminate();

      const entries = service.getEntries().map(item => item.message);
      expect(entries).toContain('Error en un Web Worker');
      expect(entries).toContain('Mensaje inválido de un Web Worker');
    } finally {
      URL.revokeObjectURL(url);
    }
  });
});
