import { afterEach, describe, expect, it, vi } from 'vitest';
import { esperarCacheServiceWorker, precachearRecursoOffline } from './e2e-service-worker.mjs';

afterEach(() => vi.unstubAllGlobals());

describe('precache del Service Worker', () => {
  const preparar = cached => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({
      assetGroups: [{ name: 'app', urls: ['/index.html', '/chunk.js'] }]
    }) }));
    vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
    vi.stubGlobal('location', { href: 'http://localhost/' });
    vi.stubGlobal('caches', {
      keys: async () => ['ngsw:assets:app:cache'],
      open: async () => ({ keys: async () => cached.map(url => ({ url: `http://localhost${url}` })) })
    });
    return {
      evaluate: (fn, arg) => fn(arg),
      waitForFunction: async fn => expect(fn()).toBe(true),
      waitForTimeout: async () => new Promise(resolve => setTimeout(resolve, 5))
    };
  };

  it('exige los recursos concretos de la versión esperada, no solo el número de entradas', async () => {
    const page = preparar(['/index.html', '/otro.js']);
    await expect(esperarCacheServiceWorker(page, 10)).rejects.toThrow('1/2');
  });

  it('acepta el grupo solo cuando todos sus recursos están precacheados', async () => {
    const page = preparar(['/index.html', '/chunk.js', '/otro.js']);
    await expect(esperarCacheServiceWorker(page)).resolves.toEqual({ total: 2, esperadas: 2 });
  });

  it('exige que un recurso lazy quede disponible en caché, no solo que cargue en línea', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true }));
    vi.stubGlobal('caches', { match: async () => undefined });
    const page = { evaluate: (fn, arg) => fn(arg) };
    await expect(precachearRecursoOffline(page, '/icon.png')).rejects.toThrow('no guardó /icon.png');
    vi.stubGlobal('caches', { match: async () => ({}) });
    await expect(precachearRecursoOffline(page, '/icon.png')).resolves.toBeUndefined();
  });
});
