export async function esperarCacheServiceWorker(page, timeout = 90000) {
  const esperadas = await page.evaluate(async () => {
    const response = await fetch('/ngsw.json', { cache: 'no-store' });
    if (!response.ok) return [];
    const ngsw = await response.json();
    return ngsw?.assetGroups?.find(g => g.name === 'app')?.urls ?? [];
  });
  if (!Array.isArray(esperadas) || esperadas.length === 0) {
    throw new Error('ngsw.json no publica el grupo de assets app; no se puede validar el precacheado');
  }

  await page.waitForFunction(
    () => Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
    null,
    { timeout }
  );
  const deadline = Date.now() + timeout;
  let total = 0;
  while (Date.now() < deadline) {
    total = await page.evaluate(async urls => {
      const cached = new Set();
      for (const key of await caches.keys()) {
        if (!key.includes(':assets:app:cache')) continue;
        const cache = await caches.open(key);
        for (const request of await cache.keys()) cached.add(request.url);
      }
      return urls.filter(url => cached.has(new URL(url, location.href).href)).length;
    }, esperadas);
    if (total === esperadas.length) return { total, esperadas: esperadas.length };
    await page.waitForTimeout(500);
  }
  throw new Error(`Timeout esperando el precacheado del Service Worker: ${total}/${esperadas.length}`);
}

export async function precachearRecursoOffline(page, path) {
  const cached = await page.evaluate(async resource => {
    const response = await fetch(resource);
    if (!response.ok) throw new Error(`No se pudo cargar ${resource}: HTTP ${response.status}`);
    return Boolean(await caches.match(resource));
  }, path);
  if (!cached) throw new Error(`El Service Worker no guardó ${path} para uso offline`);
}
