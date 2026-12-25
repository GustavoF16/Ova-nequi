import type { MockedObject } from "vitest";
import { TestBed } from '@angular/core/testing';
import { SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { APP_ENV } from '../../environments/supabase-env';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
    let service: DatabaseService;
    let sqlite: {
        createConnection: ReturnType<typeof vi.fn>;
        isConnection: ReturnType<typeof vi.fn>;
        retrieveConnection: ReturnType<typeof vi.fn>;
        closeConnection: ReturnType<typeof vi.fn>;
        checkConnectionsConsistency: ReturnType<typeof vi.fn>;
    };
    let db: MockedObject<Pick<SQLiteDBConnection, 'open' | 'execute' | 'run' | 'query' | 'isDBOpen'>>;

    beforeEach(async () => {
        db = {
            open: vi.fn().mockName("SQLiteDBConnection.open"),
            execute: vi.fn().mockName("SQLiteDBConnection.execute"),
            run: vi.fn().mockName("SQLiteDBConnection.run"),
            query: vi.fn().mockName("SQLiteDBConnection.query"),
            isDBOpen: vi.fn().mockName("SQLiteDBConnection.isDBOpen")
        };
        db.open.mockResolvedValue();
        db.execute.mockResolvedValue({});
        db.run.mockResolvedValue({ changes: {} });
        db.query.mockResolvedValue({ values: [] });
        db.isDBOpen.mockResolvedValue({ result: false });

        sqlite = {
            createConnection: vi.fn().mockName("SQLiteConnection.createConnection"),
            isConnection: vi.fn().mockName("SQLiteConnection.isConnection"),
            retrieveConnection: vi.fn().mockName("SQLiteConnection.retrieveConnection"),
            closeConnection: vi.fn().mockName("SQLiteConnection.closeConnection"),
            checkConnectionsConsistency: vi.fn().mockName("SQLiteConnection.checkConnectionsConsistency")
        };
        sqlite.createConnection.mockResolvedValue(db);
        sqlite.isConnection.mockResolvedValue({ result: false });
        sqlite.retrieveConnection.mockResolvedValue(db);
        sqlite.closeConnection.mockResolvedValue(undefined);
        sqlite.checkConnectionsConsistency.mockResolvedValue({ result: false });

        TestBed.configureTestingModule({
            providers: [
                DatabaseService,
                { provide: SQLiteConnection, useValue: sqlite }
            ]
        });

        service = TestBed.inject(DatabaseService);
        await service.initDB();
    });

    it('opens the app database and creates the required tables', () => {
        expect(sqlite.createConnection).toHaveBeenCalledWith(APP_ENV.databaseName, false, 'no-encryption', 1, false);
        expect(db.open).toHaveBeenCalled();
        expect(db.execute).toHaveBeenCalledTimes(2);
        expect(db.execute).toHaveBeenCalledWith(expect.stringMatching(/CREATE TABLE IF NOT EXISTS storage/));
        expect(db.execute).toHaveBeenCalledWith(expect.stringMatching(/CREATE TABLE IF NOT EXISTS progreso/));
    });

    it('reuses an existing connection instead of creating a second one', async () => {
        // Simula una recarga de la WebView: el servicio pierde la referencia
        // pero la conexión nativa sigue registrada en el plugin.
        (service as unknown as { db?: unknown }).db = undefined;
        sqlite.isConnection.mockResolvedValue({ result: true });
        db.isDBOpen.mockResolvedValue({ result: true });

        await service.initDB();

        expect(sqlite.retrieveConnection).toHaveBeenCalledWith(APP_ENV.databaseName, false);
        expect(sqlite.createConnection).toHaveBeenCalledTimes(1);
        expect(db.open).toHaveBeenCalledTimes(1);
    });

    it('cierra las conexiones nativas huérfanas antes de crear la nueva', async () => {
        // Simula la recarga tras actualizar la APK: el diccionario JS está
        // vacío pero la conexión nativa anterior sigue abierta. La
        // consistencia se revisa (y se cierra la huérfana) antes de crear.
        (service as unknown as { db?: unknown }).db = undefined;
        db.isDBOpen.mockResolvedValue({ result: true });

        await service.initDB();

        expect(sqlite.checkConnectionsConsistency).toHaveBeenCalled();
        const consistencia = sqlite.checkConnectionsConsistency.mock.invocationCallOrder[1];
        const creacion = sqlite.createConnection.mock.invocationCallOrder[1];
        expect(consistencia).toBeLessThan(creacion);
        expect(sqlite.createConnection).toHaveBeenCalledTimes(2);
        expect(db.open).toHaveBeenCalledTimes(1);
    });

    it('does not repeat the initialization when called twice', async () => {
        db.isDBOpen.mockResolvedValue({ result: true });

        await service.initDB();

        expect(sqlite.createConnection).toHaveBeenCalledTimes(1);
        expect(db.open).toHaveBeenCalledTimes(1);
    });

    it('recovers the existing connection when createConnection reports it already exists', async () => {
        (service as unknown as { db?: unknown }).db = undefined;
        sqlite.createConnection.mockRejectedValueOnce(new Error('CreateConnection: Connection ova_nequi_db_main already exists'));
        db.isDBOpen.mockResolvedValue({ result: true });

        await service.initDB();

        // La conexión nativa se cierra (los datos del archivo se conservan) y se recrea.
        expect(sqlite.closeConnection).toHaveBeenCalledWith(APP_ENV.databaseName, false);
        expect(sqlite.createConnection).toHaveBeenCalledTimes(3);
    });

    it('keeps the original error when the connection cannot be recovered', async () => {
        (service as unknown as { db?: unknown }).db = undefined;
        sqlite.createConnection.mockRejectedValueOnce(new Error('CreateConnection: fallo original'));
        sqlite.closeConnection.mockRejectedValueOnce(new Error('close fallo'));

        await expect(service.initDB()).rejects.toThrow('fallo original');
    });

    it('stores and reads key-value data using parameterized SQL', async () => {
        db.query.mockResolvedValue({ values: [{ value: 'dark' }] });

        await service.setItem('theme', 'dark');

        expect(db.run).toHaveBeenCalledWith(expect.stringMatching(/INSERT OR REPLACE INTO storage/), ['theme', 'dark']);
        expect(await service.getItem('theme')).toBe('dark');
        expect(db.query).toHaveBeenCalledWith(expect.stringMatching(/SELECT value\s+FROM storage/), ['theme']);
    });

    it('returns zero when no progress row exists', async () => {
        expect(await service.obtenerProgreso()).toBe(0);
    });

    it('stores progress with parameterized SQL', async () => {
        await service.guardarProgreso(75);

        expect(db.run).toHaveBeenCalledWith(expect.stringMatching(/INSERT OR REPLACE INTO progreso/), [75]);
    });

    it('reads the stored progress value', async () => {
        db.query.mockResolvedValue({ values: [{ porcentaje: 42 }] });

        expect(await service.obtenerProgreso()).toBe(42);
    });

    it('returns null when the key does not exist', async () => {
        expect(await service.getItem('missing')).toBeNull();
    });

    it('removes a key with parameterized SQL', async () => {
        await service.removeItem('theme');

        expect(db.run).toHaveBeenCalledWith(expect.stringMatching(/DELETE FROM storage/), ['theme']);
    });
});
