import { TestBed } from '@angular/core/testing';
import {
  SQLiteConnection,
  SQLiteDBConnection
} from '@capacitor-community/sqlite';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  let service: DatabaseService;
  let sqlite: jasmine.SpyObj<SQLiteConnection>;
  let db: jasmine.SpyObj<SQLiteDBConnection>;

  beforeEach(async () => {
    db = jasmine.createSpyObj<SQLiteDBConnection>(
      'SQLiteDBConnection',
      ['open', 'execute', 'run', 'query']
    );
    db.open.and.resolveTo();
    db.execute.and.resolveTo({});
    db.run.and.resolveTo({ changes: {} });
    db.query.and.resolveTo({ values: [] });

    sqlite = jasmine.createSpyObj<SQLiteConnection>(
      'SQLiteConnection',
      ['createConnection']
    );
    sqlite.createConnection.and.resolveTo(db);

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
    expect(sqlite.createConnection).toHaveBeenCalledWith(
      'ova_nequi_db',
      false,
      'no-encryption',
      1,
      false
    );
    expect(db.open).toHaveBeenCalled();
    expect(db.execute).toHaveBeenCalledTimes(2);
    expect(db.execute).toHaveBeenCalledWith(
      jasmine.stringMatching(/CREATE TABLE IF NOT EXISTS storage/)
    );
    expect(db.execute).toHaveBeenCalledWith(
      jasmine.stringMatching(/CREATE TABLE IF NOT EXISTS progreso/)
    );
  });

  it('stores and reads key-value data using parameterized SQL', async () => {
    db.query.and.resolveTo({ values: [{ value: 'dark' }] });

    await service.setItem('theme', 'dark');

    expect(db.run).toHaveBeenCalledWith(
      jasmine.stringMatching(/INSERT OR REPLACE INTO storage/),
      ['theme', 'dark']
    );
    expect(await service.getItem('theme')).toBe('dark');
    expect(db.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/SELECT value\s+FROM storage/),
      ['theme']
    );
  });

  it('returns zero when no progress row exists', async () => {
    expect(await service.obtenerProgreso()).toBe(0);
  });
});
