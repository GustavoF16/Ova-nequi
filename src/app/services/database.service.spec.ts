import { TestBed } from '@angular/core/testing';
import { CapacitorSQLite } from '@capacitor-community/sqlite';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  let service: DatabaseService;
  let query: jasmine.Spy;

  beforeEach(async () => {
    spyOn(CapacitorSQLite, 'createConnection').and.resolveTo();
    spyOn(CapacitorSQLite, 'open').and.resolveTo();
    spyOn(CapacitorSQLite, 'execute').and.resolveTo({});
    spyOn(CapacitorSQLite, 'run').and.resolveTo({ changes: {} });
    query = spyOn(CapacitorSQLite, 'query').and.resolveTo({ values: [] });
    spyOn(console, 'log');

    TestBed.configureTestingModule({
      providers: [DatabaseService]
    });

    service = TestBed.inject(DatabaseService);
    await service.initDB();
  });

  it('opens the app database and creates the required tables', () => {
    expect(CapacitorSQLite.createConnection).toHaveBeenCalledWith({
      database: 'ova_nequi_db',
      encrypted: false,
      mode: 'no-encryption',
      version: 1,
      readonly: false
    });
    expect(CapacitorSQLite.open).toHaveBeenCalledWith({
      database: 'ova_nequi_db',
      readonly: false
    });
    expect(CapacitorSQLite.execute).toHaveBeenCalledTimes(2);
    expect(CapacitorSQLite.execute).toHaveBeenCalledWith(
      jasmine.objectContaining({
        statements: jasmine.stringMatching(/CREATE TABLE IF NOT EXISTS storage/)
      })
    );
    expect(CapacitorSQLite.execute).toHaveBeenCalledWith(
      jasmine.objectContaining({
        statements: jasmine.stringMatching(/CREATE TABLE IF NOT EXISTS progreso/)
      })
    );
  });

  it('stores and reads key-value data using parameterized SQL', async () => {
    query.and.resolveTo({ values: [{ value: 'dark' }] });

    await service.setItem('theme', 'dark');

    expect(CapacitorSQLite.run).toHaveBeenCalledWith(
      jasmine.objectContaining({
        statement: jasmine.stringMatching(/INSERT OR REPLACE INTO storage/),
        values: ['theme', 'dark']
      })
    );
    expect(await service.getItem('theme')).toBe('dark');
    expect(query).toHaveBeenCalledWith(
      jasmine.objectContaining({
        statement: jasmine.stringMatching(/SELECT value\s+FROM storage/),
        values: ['theme']
      })
    );
  });

  it('returns zero when no progress row exists', async () => {
    expect(await service.obtenerProgreso()).toBe(0);
  });
});
