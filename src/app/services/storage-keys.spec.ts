import { APP_ENV } from '../../environments/supabase-env';
import { DIAGNOSTIC_KEYS, ENVIRONMENT_KEY_PREFIX, storageKey } from './storage-keys';

describe('storage keys', () => {
  it('usa el prefijo del ambiente activo en todas las claves', () => {
    expect(ENVIRONMENT_KEY_PREFIX).toBe(APP_ENV.keyPrefix);
    expect(ENVIRONMENT_KEY_PREFIX).toMatch(/^ova-nequi:[a-z0-9-]+:$/);
    expect(storageKey('login')).toBe(`${APP_ENV.keyPrefix}login`);
    expect(storageKey('user:ana@example.com')).toBe(`${APP_ENV.keyPrefix}user:ana@example.com`);
  });

  it('nombra la base SQLite con el mismo namespace que las claves', () => {
    const namespace = ENVIRONMENT_KEY_PREFIX.split(':')[1];

    expect(APP_ENV.databaseName).toBe(`ova_nequi_db_${namespace}`);
  });

  it('prefija todas las claves del diagnóstico con el mismo prefijo y sin repetirse', () => {
    const keys = Object.values(DIAGNOSTIC_KEYS);

    for (const key of keys) {
      expect(key.startsWith(ENVIRONMENT_KEY_PREFIX)).toBe(true);
    }
    expect(new Set(keys).size).toBe(keys.length);
  });
});
