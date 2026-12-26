import type { Mock, MockedObject } from "vitest";
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { StorageService, SurveyAnswers } from './storage.service';
import { ApiService } from './api.service';
import { DatabaseService } from './database.service';
import { NetworkService } from './network.service';
import { storageKey } from './storage-keys';

class FakeNetworkService {
    private readonly onlineSubject = new BehaviorSubject<boolean>(true);
    readonly online$ = this.onlineSubject.asObservable();

    get isOnline(): boolean {
        return this.onlineSubject.value;
    }

    setOnline(online: boolean): void {
        this.onlineSubject.next(online);
    }
}

describe('StorageService', () => {
    let service: StorageService;
    let network: FakeNetworkService;
    let api: MockedObject<Pick<ApiService, 'saveSurvey' | 'saveSimulation' | 'saveCertificate'>>;

    const survey: SurveyAnswers = {
        respuesta1: 'si',
        respuesta2: 'si'
    };

    beforeEach(() => {
        localStorage.clear();
        network = new FakeNetworkService();
        api = {
            saveSurvey: vi.fn().mockName("ApiService.saveSurvey"),
            saveSimulation: vi.fn().mockName("ApiService.saveSimulation"),
            saveCertificate: vi.fn().mockName("ApiService.saveCertificate")
        };
        api.saveSurvey.mockReturnValue(of(void 0));
        api.saveSimulation.mockReturnValue(of(void 0));
        api.saveCertificate.mockReturnValue(of(void 0));

        TestBed.configureTestingModule({
            providers: [
                StorageService,
                { provide: ApiService, useValue: api },
                { provide: DatabaseService, useValue: {} },
                { provide: NetworkService, useValue: network }
            ]
        });

        service = TestBed.inject(StorageService);
    });

    afterEach(() => {
        localStorage.clear();
        vi.restoreAllMocks();
    });

    it('separa la encuesta entre usuarios', async () => {
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);

        await service.logout();
        await service.saveLogin({ email: 'carlos@example.com' });

        expect(await service.loadSurvey()).toBeNull();
    });

    it('encola datos sin conexión y los sincroniza al recuperar la red', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveSurvey(survey);

        const pending = await service.loadPendingSyncQueue();
        expect(pending.length).toBe(1);
        expect(pending[0].userEmail).toBe('ana@example.com');
        expect(api.saveSurvey).not.toHaveBeenCalled();

        network.setOnline(true);
        expect(await service.flushPendingSyncQueue()).toBe(1);
        expect(api.saveSurvey).toHaveBeenCalledWith(survey, 'ana@example.com');
        expect(await service.loadPendingSyncQueue()).toEqual([]);
    });

    it('envía la cola automáticamente al recuperar la red, sin guardar otro dato', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);
        expect((await service.loadPendingSyncQueue()).length).toBe(1);

        network.setOnline(true);

        await vi.waitFor(async () => {
            expect(await service.loadPendingSyncQueue()).toEqual([]);
        });
        expect(api.saveSurvey).toHaveBeenCalledWith(survey, 'ana@example.com');
    });

    it('conserva los pendientes cuando la API falla', async () => {
        api.saveSurvey.mockReturnValue(throwError(() => new Error('API no disponible')));
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveSurvey(survey);

        expect((await service.loadPendingSyncQueue()).length).toBe(1);
        expect(await service.flushPendingSyncQueue()).toBe(0);
        expect((await service.loadPendingSyncQueue()).length).toBe(1);
    });

    it('procesa únicamente la cola del usuario activo', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);

        await service.logout();
        await service.saveLogin({ email: 'carlos@example.com' });
        const carlosSurvey: SurveyAnswers = {
            respuesta1: 'no',
            respuesta2: 'si'
        };
        await service.saveSurvey(carlosSurvey);

        network.setOnline(true);
        api.saveSurvey.mockClear();
        expect(await service.flushPendingSyncQueue()).toBe(1);
        expect(api.saveSurvey).toHaveBeenCalledWith(carlosSurvey, 'carlos@example.com');

        const pending = await service.loadPendingSyncQueue();
        expect(pending.length).toBe(1);
        expect(pending[0].userEmail).toBe('ana@example.com');
    });

    it('genera una sesión con token criptográficamente aleatorio y expiración', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        const stored = JSON.parse(localStorage.getItem(storageKey('login')) ?? '{}') as {
            token?: string;
            expires?: number;
        };

        expect(stored.token?.length).toBeGreaterThan(30);
        expect(stored.expires).toBeGreaterThan(Date.now());
    });

    it('rechaza una sesión expirada', async () => {
        const expired = vi.fn();
        service.sessionExpired$.subscribe(expired);
        localStorage.setItem(storageKey('login'), JSON.stringify({
            email: 'ana@example.com',
            token: 'expired',
            expires: Date.now() - 1
        }));

        expect(await service.loadLogin()).toBeNull();
        expect(localStorage.getItem(storageKey('login'))).toBe('');
        expect(expired).toHaveBeenCalledTimes(1);
    });

    it('guarda y lee los ajustes por usuario', async () => {
        const settings = { modoOscuro: true, tamanoTexto: 'grande' as const };

        await service.saveSettingsForUser('ana@example.com', settings);

        expect(await service.loadSettingsForUser('ana@example.com')).toEqual(settings);
        expect(await service.loadSettingsForUser('otro@example.com')).toBeNull();
    });

    it('conserva los ajustes globales cuando no hay usuario', async () => {
        const settings = { modoOscuro: false, tamanoTexto: 'pequeno' as const };

        await service.saveSettings(settings);

        expect(await service.loadSettings()).toEqual(settings);
        expect(await service.loadSettingsForUser('')).toEqual(settings);
    });

    it('calcula el progreso general a partir de los módulos', async () => {
        await service.saveModuleProgress('ana@example.com', 'sendMoney', 1);
        await service.saveModuleProgress('ana@example.com', 'receivePayments', 0.5);

        expect(await service.loadModuleProgress('ana@example.com', 'sendMoney')).toBe(1);
        const all = await service.loadAllModuleProgressForUser('ana@example.com');
        expect(all['sendMoney']).toBe(1);
        expect(all['receivePayments']).toBe(0.5);
        expect(all['survey']).toBe(0);
        expect(await service.loadOverallProgressForUser('ana@example.com')).toBeCloseTo(0.25, 5);
    });

    it('guarda el progreso general de la sesión activa', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveProgress(0.4);

        expect(await service.loadProgress()).toBeCloseTo(0.4, 5);
        expect(await service.loadOverallProgressForCurrentUser()).toBeCloseTo(0.4, 5);
    });

    it('guarda y recupera el perfil del usuario', async () => {
        await service.saveUserProfile({
            email: 'ana@example.com',
            nombre: 'Ana',
            cedula: '1234567890'
        });

        const profile = await service.loadUserProfile('ana@example.com');

        expect(profile?.nombre).toBe('Ana');
        expect(profile?.cedula).toBe('1234567890');
        expect(await service.loadUserProfile('otro@example.com')).toBeNull();
    });

    it('guarda y recupera la lección de enviar dinero', async () => {
        const record = {
            pregunta1: 'a',
            pregunta2: 'b',
            pregunta3: 'c',
            score: 100,
            completed: true,
            savedAt: '2026-12-17T10:00:00.000Z'
        };

        await service.saveSendMoneyLesson(record);

        expect(await service.loadSendMoneyLesson()).toEqual(record);
    });

    it('guarda y recupera los historiales de recibir pagos y pagar servicios', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveReceivePaymentsAttempt({ selectedOption: 'verify-sender', isCorrect: true, savedAt: 'a' });
        await service.savePayServicesAttempt({
            crosswordAnswers: { factura: 'FACTURA' },
            foundWords: ['SERVICIO'],
            score: 100,
            completed: true,
            savedAt: 'b'
        });

        expect((await service.loadReceivePaymentsHistory())[0].selectedOption).toBe('verify-sender');
        expect((await service.loadPayServicesHistory())[0].score).toBe(100);
    });

    it('guarda y recupera la simulación y el certificado', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveSimulation({ numero: '3001234567', monto: 10 });
        await service.saveCertificate({ nombre: 'Ana', fecha: '17/12/2026' });

        expect(await service.loadSimulation()).toEqual({ numero: '3001234567', monto: 10 });
        expect(await service.loadCertificate()).toEqual({ nombre: 'Ana', fecha: '17/12/2026' });
    });

    it('deriva y verifica la contraseña con PBKDF2', async () => {
        const { salt, hash } = await service.hashPassword('Password1');

        expect(await service.verifyPassword('Password1', salt, hash)).toBe(true);
        expect(await service.verifyPassword('otra', salt, hash)).toBe(false);
        expect(await service.verifyPassword('Password1', undefined, hash)).toBe(false);
    });

    it('cambia la contraseña del usuario verificando la actual', async () => {
        const { salt, hash } = await service.hashPassword('Password1');
        await service.saveUserProfile({
            nombre: 'Ana',
            apellido: 'Pérez',
            cedula: '123456',
            email: 'ana@example.com',
            salt,
            passwordHash: hash
        });

        expect(await service.changePassword('ana@example.com', 'Password1', 'NuevaClave2')).toBe('ok');

        const updated = await service.loadUserProfile('ana@example.com');
        expect(updated?.nombre).toBe('Ana');
        expect(updated?.passwordHash).not.toBe(hash);
        expect(await service.verifyPassword('NuevaClave2', updated?.salt, updated?.passwordHash)).toBe(true);
        expect(await service.verifyPassword('Password1', updated?.salt, updated?.passwordHash)).toBe(false);
    });

    it('rechaza el cambio de contraseña si la actual no es correcta o la nueva es débil', async () => {
        const { salt, hash } = await service.hashPassword('Password1');
        await service.saveUserProfile({ email: 'ana@example.com', salt, passwordHash: hash });

        expect(await service.changePassword('ana@example.com', 'incorrecta', 'NuevaClave2')).toBe('contrasena-actual-incorrecta');
        expect(await service.changePassword('ana@example.com', 'Password1', 'debil')).toBe('contrasena-debil');

        const unchanged = await service.loadUserProfile('ana@example.com');
        expect(unchanged?.passwordHash).toBe(hash);
        expect(unchanged?.salt).toBe(salt);
    });

    it('informa si el usuario no existe al cambiar la contraseña', async () => {
        expect(await service.changePassword('nadie@example.com', 'Password1', 'NuevaClave2')).toBe('usuario-no-encontrado');
    });

    it('migra una contraseña legada en claro al cambiarla', async () => {
        await service.saveUserProfile({ email: 'legado@example.com', password: 'vieja' });

        expect(await service.changePassword('legado@example.com', 'vieja', 'NuevaClave2')).toBe('ok');

        const updated = await service.loadUserProfile('legado@example.com');
        expect(updated?.password).toBeUndefined();
        expect(updated?.passwordHash).toBeTruthy();
        expect(await service.verifyPassword('NuevaClave2', updated?.salt, updated?.passwordHash)).toBe(true);
    });

    it('ignora una cola pendiente corrupta', async () => {
        localStorage.setItem(storageKey('pendingSyncQueue'), 'no-es-json');

        expect(await service.loadPendingSyncQueue()).toEqual([]);
    });

    it('guarda el progreso global cuando no hay sesión', async () => {
        await service.saveProgress(0.3);

        expect(await service.loadProgress()).toBeCloseTo(0.3, 5);
        expect(await service.loadOverallProgressForCurrentUser()).toBeCloseTo(0.3, 5);
        expect(localStorage.getItem(storageKey('progress'))).toBe('0.3');
    });

    it('lee y guarda el progreso del usuario de la sesión', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveModuleProgressForCurrentUser('sendMoney', 1);

        expect(await service.loadModuleProgressForCurrentUser('sendMoney')).toBe(1);
        const all = await service.loadAllModuleProgressForCurrentUser();
        expect(all['sendMoney']).toBe(1);
    });

    it('envía todos los tipos pendientes al recuperar la red', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);
        await service.saveSimulation({ numero: '3001234567', monto: 10 });
        await service.saveCertificate({ nombre: 'Ana', fecha: '17/12/2026' });
        expect((await service.loadPendingSyncQueue()).length).toBe(3);

        network.setOnline(true);

        await vi.waitFor(async () => {
            expect(await service.loadPendingSyncQueue()).toEqual([]);
        });
        expect(api.saveSurvey).toHaveBeenCalled();
        expect(api.saveSimulation).toHaveBeenCalled();
        expect(api.saveCertificate).toHaveBeenCalled();
    });

    it('no envía la cola sin sesión activa', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);
        await service.logout();
        network.setOnline(true);

        expect(await service.flushPendingSyncQueue()).toBe(0);
    });

    it('cierra la sesión activa', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        await service.logout();

        expect(await service.loadLogin()).toBeNull();
    });

    it('tolera localStorage no disponible', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('bloqueado');
        });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('bloqueado');
        });

        expect(await service.loadSurvey()).toBeNull();
        await service.saveSettings({ modoOscuro: false, tamanoTexto: 'medio' });
    });

    it('usa la base de datos nativa en la APK', async () => {
        vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const database = TestBed.inject(DatabaseService) as unknown as {
            initDB: Mock; getItem: Mock; setItem: Mock; removeItem: Mock;
        };
        const settings = { modoOscuro: true, tamanoTexto: 'medio' as const };
        database.initDB = vi.fn().mockResolvedValue(undefined);
        database.getItem = vi.fn().mockResolvedValue(JSON.stringify(settings));
        database.setItem = vi.fn().mockResolvedValue(undefined);
        database.removeItem = vi.fn().mockResolvedValue(undefined);

        await service.saveSettings(settings);

        expect(await service.loadSettings()).toEqual(settings);
        expect(database.initDB).toHaveBeenCalled();
        expect(database.setItem).toHaveBeenCalled();
        expect(database.getItem).toHaveBeenCalled();
    });

    it('espera la inicialización nativa en curso antes de consultar SQLite', async () => {
        vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const database = TestBed.inject(DatabaseService) as unknown as {
            initDB: Mock; getItem: Mock; setItem: Mock; removeItem: Mock;
        };
        let resolveInit!: () => void;
        database.initDB = vi.fn().mockImplementation(() => new Promise<void>(resolve => {
            resolveInit = resolve;
        }));
        database.getItem = vi.fn().mockResolvedValue(null);
        database.setItem = vi.fn().mockResolvedValue(undefined);
        database.removeItem = vi.fn().mockResolvedValue(undefined);

        const first = service.loadSettings();
        const second = service.loadSettings();
        await Promise.resolve();

        expect(database.getItem).not.toHaveBeenCalled();

        resolveInit();
        expect(await first).toBeNull();
        expect(await second).toBeNull();
        expect(database.initDB).toHaveBeenCalledTimes(1);
        expect(database.getItem).toHaveBeenCalledWith(storageKey('settings'));
    });

    it('reintenta la inicialización nativa si la primera vez falló', async () => {
        vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const database = TestBed.inject(DatabaseService) as unknown as {
            initDB: Mock; getItem: Mock; setItem: Mock;
        };
        database.initDB = vi.fn()
            .mockRejectedValueOnce(new Error('CreateConnection: Connection ova_nequi_db already exists'))
            .mockResolvedValue(undefined);
        database.getItem = vi.fn().mockResolvedValue(null);
        database.setItem = vi.fn().mockResolvedValue(undefined);

        await expect(service.loadSettings()).rejects.toThrow('already exists');

        expect(await service.loadSettings()).toBeNull();
        expect(database.initDB).toHaveBeenCalledTimes(2);
    });

    it('guarda y migra la sesión al almacenamiento seguro en la APK', async () => {
        vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const database = TestBed.inject(DatabaseService) as unknown as {
            initDB: Mock; getItem: Mock; setItem: Mock; removeItem: Mock;
        };
        database.initDB = vi.fn().mockResolvedValue(undefined);
        database.getItem = vi.fn().mockResolvedValue(null);
        database.setItem = vi.fn().mockResolvedValue(undefined);
        database.removeItem = vi.fn().mockResolvedValue(undefined);

        await service.saveLogin({ email: 'ana@example.com' });
        expect((await service.loadLogin())?.email).toBe('ana@example.com');

        const legacyProfile = JSON.stringify({ email: 'legado@example.com', nombre: 'Legado' });
        database.getItem.mockResolvedValueOnce(legacyProfile);

        expect(await service.loadUserProfile('legado@example.com')).toEqual(JSON.parse(legacyProfile));
        expect(database.removeItem).toHaveBeenCalledWith(storageKey('user:legado@example.com'));

        await service.logout();

        expect(await service.loadLogin()).toBeNull();
    });

    it('usa los ajustes generales cuando no hay email', async () => {
        const settings = { modoOscuro: true, tamanoTexto: 'grande' as const };

        await service.saveSettingsForUser('', settings);

        expect(await service.loadSettings()).toEqual(settings);
    });

    it('descarta historiales y sesiones con JSON corrupto', async () => {
        localStorage.setItem(storageKey('receive-payments-history'), 'no-es-json');
        localStorage.setItem(storageKey('pay-services-history'), 'no-es-json');
        localStorage.setItem(storageKey('login'), 'no-es-json');

        expect(await service.loadReceivePaymentsHistory()).toEqual([]);
        expect(await service.loadPayServicesHistory()).toEqual([]);
        expect(await service.loadLogin()).toBeNull();
    });

    it('ignora guardados concurrentes del mismo recurso', async () => {
        await service.saveLogin({ email: 'ana@example.com' });

        // El primer guardado marca el flag de forma síncrona antes de ceder el
        // control; los llamados concurrentes deben retornar sin tocar la API.
        const saves = [
            service.saveSurvey(survey),
            service.saveSimulation({ numero: '1', monto: 10 }),
            service.saveCertificate({ nombre: 'Ana', fecha: '2026-01-01' })
        ];
        const concurrent = [
            service.saveSurvey(survey),
            service.saveSimulation({ numero: '1', monto: 10 }),
            service.saveCertificate({ nombre: 'Ana', fecha: '2026-01-01' })
        ];

        await Promise.all([...saves, ...concurrent]);

        expect(api.saveSurvey).toHaveBeenCalledTimes(1);
        expect(api.saveSimulation).toHaveBeenCalledTimes(1);
        expect(api.saveCertificate).toHaveBeenCalledTimes(1);
    });

    it('encola simulaciones y certificados cuando la API falla', async () => {
        api.saveSimulation.mockReturnValue(throwError(() => new Error('sin API')));
        api.saveCertificate.mockReturnValue(throwError(() => new Error('sin API')));
        await service.saveLogin({ email: 'ana@example.com' });

        await service.saveSimulation({ numero: '1', monto: 10 });
        await service.saveCertificate({ nombre: 'Ana', fecha: '2026-01-01' });

        expect((await service.loadPendingSyncQueue()).length).toBe(2);
    });

    it('no intenta sincronizar sin conexión', async () => {
        network.setOnline(false);

        expect(await service.flushPendingSyncQueue()).toBe(0);
    });

    it('falla al sincronizar sin una sesión activa', async () => {
        await expect(service.saveSurvey(survey)).rejects.toThrow('No hay una sesión activa');
    });

    it('describe los errores de sincronización para el log', async () => {
        network.setOnline(false);
        await service.saveLogin({ email: 'ana@example.com' });
        await service.saveSurvey(survey);
        network.setOnline(true);

        api.saveSurvey.mockReturnValue(throwError(() => ({ message: 'fallo detallado' })));
        await service.flushPendingSyncQueue();

        api.saveSurvey.mockReturnValue(throwError(() => ({ status: 504, statusText: 'Gateway Timeout' })));
        await service.flushPendingSyncQueue();

        api.saveSurvey.mockReturnValue(throwError(() => 'error plano'));
        await service.flushPendingSyncQueue();

        // Tras los tres fallos simulados, la encuesta sigue en la cola pendiente.
        expect(await service.loadPendingSyncQueue()).toHaveLength(1);
    });

    it('registra cuando la cola sigue sin sincronizarse en el reintento', async () => {
        await service.saveLogin({ email: 'ana@example.com' });
        network.setOnline(false);
        await service.saveSurvey(survey);
        api.saveSurvey.mockReturnValue(throwError(() => new Error('sin API')));
        network.setOnline(true);

        await (service as unknown as { retryPendingSync(reason: string): Promise<void> })
            .retryPendingSync('prueba manual');

        expect(api.saveSurvey).toHaveBeenCalled();
    });

    describe('idempotencia de sincronización', () => {
        it('omite el reenvío de un elemento confirmado que reaparece en la cola', async () => {
            await service.saveLogin({ email: 'ana@example.com' });
            network.setOnline(false);
            await service.saveSurvey(survey);
            const [item] = await service.loadPendingSyncQueue();

            network.setOnline(true);
            expect(await service.flushPendingSyncQueue()).toBe(1);
            expect(api.saveSurvey).toHaveBeenCalledTimes(1);

            // Simula un corte entre el 201 y limpiar la cola: el mismo ítem
            // (mismo ID) vuelve a estar pendiente.
            localStorage.setItem(storageKey('pendingSyncQueue'), JSON.stringify([item]));
            api.saveSurvey.mockClear();

            expect(await service.flushPendingSyncQueue()).toBe(1);
            expect(api.saveSurvey).not.toHaveBeenCalled();
            expect(await service.loadPendingSyncQueue()).toEqual([]);
        });

        it('no vuelve a enviar una encuesta idéntica ya confirmada', async () => {
            await service.saveLogin({ email: 'ana@example.com' });
            await service.saveSurvey(survey);
            expect(api.saveSurvey).toHaveBeenCalledTimes(1);

            // Mismo contenido y usuario con un ID nuevo: no debe insertar otra fila.
            await service.saveSurvey(survey);

            expect(api.saveSurvey).toHaveBeenCalledTimes(1);
            expect(await service.loadPendingSyncQueue()).toEqual([]);
        });

        it('sí envía la encuesta cuando el contenido cambia', async () => {
            await service.saveLogin({ email: 'ana@example.com' });
            await service.saveSurvey(survey);
            await service.saveSurvey({ respuesta1: 'no', respuesta2: 'si' });

            expect(api.saveSurvey).toHaveBeenCalledTimes(2);
        });

        it('conserva cada simulación idéntica como historial', async () => {
            await service.saveLogin({ email: 'ana@example.com' });
            const simulation = { numero: '3001234567', monto: 50000 };

            await service.saveSimulation(simulation);
            await service.saveSimulation(simulation);

            expect(api.saveSimulation).toHaveBeenCalledTimes(2);
        });

        it('el registro sobrevive a una recarga y la cola de una instancia nueva lo respeta', async () => {
            await service.saveLogin({ email: 'ana@example.com' });
            await service.saveSurvey(survey);
            expect(api.saveSurvey).toHaveBeenCalledTimes(1);
            expect(localStorage.getItem(storageKey('syncedOps'))).toContain('fp:survey:');

            // Cola pendiente con el mismo contenido pero ID distinto, como si la
            // app se hubiera cerrado antes de vaciarla.
            localStorage.setItem(storageKey('pendingSyncQueue'), JSON.stringify([{
                id: 'tras-recarga',
                userEmail: 'ana@example.com',
                type: 'survey',
                data: survey,
                timestamp: Date.now()
            }]));

            // "Recarga": instancia nueva con el mismo almacenamiento.
            TestBed.resetTestingModule();
            TestBed.configureTestingModule({
                providers: [
                    StorageService,
                    { provide: ApiService, useValue: api },
                    { provide: DatabaseService, useValue: {} },
                    { provide: NetworkService, useValue: network }
                ]
            });
            const reloaded = TestBed.inject(StorageService);

            expect(await reloaded.flushPendingSyncQueue()).toBe(1);
            expect(api.saveSurvey).toHaveBeenCalledTimes(1);
            expect(await reloaded.loadPendingSyncQueue()).toEqual([]);
        });
    });
});
