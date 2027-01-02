import { createServer } from 'node:http';
import { firefox } from 'playwright';
import { describe, expect, it } from 'vitest';
import { crearRedFirefoxAislada } from './e2e-firefox-network.mjs';

const escuchar = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const cerrar = server => new Promise(resolve => server.close(resolve));

describe.skipIf(process.env.E2E_FIREFOX_ISOLATION_TEST !== '1')('red aislada de Firefox', () => {
  it('corta el tráfico del Service Worker y lo restablece sin afectar al servidor local', async () => {
    let recibidos = 0;
    let inicioPendiente;
    let cierrePendiente;
    const pendienteIniciada = new Promise(resolve => { inicioPendiente = resolve; });
    const pendienteCerrada = new Promise(resolve => { cierrePendiente = resolve; });
    const witness = createServer((req, res) => {
      recibidos++;
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
      if (req.url === '/held') {
        res.write('inicio');
        res.once('close', cierrePendiente);
        inicioPendiente();
      } else {
        res.end('ok');
      }
    });
    const app = createServer((req, res) => {
      if (req.url === '/sw.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end("self.addEventListener('install', e => e.waitUntil(self.skipWaiting())); self.addEventListener('activate', e => e.waitUntil(self.clients.claim())); self.addEventListener('fetch', () => {});");
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>test</title>');
      }
    });
    await escuchar(witness);
    await escuchar(app);
    const red = await crearRedFirefoxAislada(`http://localhost:${app.address().port}`, {
      lookup: (_host, options, callback) => options.all
        ? callback(null, [{ address: '127.0.0.1', family: 4 }])
        : callback(null, '127.0.0.1', 4)
    });
    let browser;
    try {
      browser = await firefox.launch({ ...red.opciones, headless: true });
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`http://localhost:${app.address().port}`);
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
      });
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      const url = `http://witness.invalid:${witness.address().port}/test`;
      const enviar = () => page.evaluate(destino =>
        fetch(destino, { method: 'POST', cache: 'no-store' }).then(r => r.text()).catch(() => 'fallo'), url);
      expect(await enviar()).toBe('ok');
      expect(recibidos).toBe(1);
      const pendiente = page.evaluate(destino =>
        fetch(destino).then(r => r.text()).catch(() => 'fallo'),
      `http://witness.invalid:${witness.address().port}/held`);
      await pendienteIniciada;
      red.setOffline(true);
      expect(await pendiente).toBe('fallo');
      await pendienteCerrada;
      expect(await enviar()).toBe('fallo');
      expect(recibidos).toBe(2);
      expect(red.blocked).toBeGreaterThan(0);
      await context.setOffline(true);
      expect(await page.evaluate(() => navigator.onLine)).toBe(false);
      expect(await enviar()).toBe('fallo');
      expect(recibidos).toBe(2);
      red.setOffline(false);
      await context.setOffline(false);
      expect(await enviar()).toBe('ok');
      expect(recibidos).toBe(3);
      await context.close();
    } finally {
      if (browser) await browser.close();
      await red.close();
      await cerrar(app);
      await cerrar(witness);
    }
  }, 30000);
});
