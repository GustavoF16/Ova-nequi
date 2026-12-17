import type { MockedObject } from "vitest";
import { TestBed } from '@angular/core/testing';
import { SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
    let service: DatabaseService;
    let sqlite: { createConnection: ReturnType<typeof vi.fn> };
    let db: MockedObject<Pick<SQLiteDBConnection, 'open' | 'execute' | 'run' | 'query'>>;

    beforeEach(async () => {
        db = {
            open: vi.fn().mockName("SQLiteDBConnection.open"),
            execute: vi.fn().mockName("SQLiteDBConnection.execute"),
            run: vi.fn().mockName("SQLiteDBConnection.run"),
            query: vi.fn().mockName("SQLiteDBConnection.query")
        };
        db.open.mockResolvedValue();
        db.execute.mockResolvedValue({});
        db.run.mockResolvedValue({ changes: {} });
        db.query.mockResolvedValue({ values: [] });

        sqlite = {
            createConnection: vi.fn().mockName("SQLiteConnection.createConnection")
        };
        sqlite.createConnection.mockResolvedValue(db);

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
        expect(sqlite.createConnection).toHaveBeenCalledWith('ova_nequi_db', false, 'no-encryption', 1, false);
        expect(db.open).toHaveBeenCalled();
        expect(db.execute).toHaveBeenCalledTimes(2);
        expect(db.execute).toHaveBeenCalledWith(expect.stringMatching(/CREATE TABLE IF NOT EXISTS storage/));
        expect(db.execute).toHaveBeenCalledWith(expect.stringMatching(/CREATE TABLE IF NOT EXISTS progreso/));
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
