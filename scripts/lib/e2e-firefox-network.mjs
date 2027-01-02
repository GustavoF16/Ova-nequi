import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { createConnection, createServer as createTcpServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firefox } from 'playwright';

const wrapper = fileURLToPath(new URL('./e2e-firefox-netns.sh', import.meta.url));

export async function crearRedFirefoxAislada(baseUrl, { lookup } = {}) {
  if (process.platform !== 'linux') {
    throw new Error('El aislamiento offline de Firefox requiere Linux, unshare e ip.');
  }
  const url = new URL(baseUrl);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname) && !url.hostname.endsWith('.localhost')) {
    throw new Error('El aislamiento de Firefox requiere una URL HTTP local (*.localhost o 127.0.0.1).');
  }
  const appPort = Number(url.port || 80);
  const proxyPort = appPort === 39999 ? 39998 : 39999;
  const dir = mkdtempSync(join(tmpdir(), 'ova-firefox-net-'));
  const appSocket = join(dir, 'app.sock');
  const proxySocket = join(dir, 'proxy.sock');
  let offline = false;
  const sockets = new Set();
  let blocked = 0;
  const track = socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    return socket;
  };
  const appBridge = createTcpServer(client => {
    const upstream = createConnection({ host: '127.0.0.1', port: appPort });
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  const proxy = createHttpServer((req, res) => {
    if (offline) {
      blocked++;
      req.socket.destroy();
      return;
    }
    let target;
    try {
      target = new URL(req.url);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (target.protocol !== 'http:') {
      res.writeHead(400).end();
      return;
    }
    const upstream = httpRequest(target, { method: req.method, headers: req.headers, lookup, agent: false }, response => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    });
    upstream.on('socket', track);
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  });
  proxy.on('connection', track);
  proxy.on('connect', (req, client, head) => {
    if (offline) {
      blocked++;
      client.destroy();
      return;
    }
    let target;
    try {
      target = new URL(`http://${req.url}`);
    } catch {
      client.destroy();
      return;
    }
    const upstream = track(createConnection({
      host: target.hostname,
      port: Number(target.port || 443),
      lookup
    }));
    upstream.once('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      client.pipe(upstream).pipe(client);
    });
  });
  const listen = (server, path) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, () => {
      server.off('error', reject);
      resolve();
    });
  });
  try {
    await listen(appBridge, appSocket);
    await listen(proxy, proxySocket);
  } catch (error) {
    appBridge.close();
    proxy.close();
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  appBridge.unref();
  proxy.unref();
  const limpiarDirectorio = () => rmSync(dir, { recursive: true, force: true });
  process.once('exit', limpiarDirectorio);
  return {
    opciones: {
      executablePath: wrapper,
      proxy: { server: `http://127.0.0.1:${proxyPort}`, bypass: url.hostname },
      firefoxUserPrefs: { 'network.proxy.failover_direct': false, 'network.trr.mode': 5 },
      env: {
        ...process.env,
        OVA_E2E_NODE: process.execPath,
        OVA_E2E_FIREFOX: firefox.executablePath(),
        OVA_E2E_APP_PORT: String(appPort),
        OVA_E2E_APP_SOCKET: appSocket,
        OVA_E2E_PROXY_PORT: String(proxyPort),
        OVA_E2E_PROXY_SOCKET: proxySocket
      }
    },
    setOffline(value) {
      offline = value;
      if (value) for (const socket of sockets) socket.destroy();
    },
    get blocked() { return blocked; },
    async close() {
      for (const socket of sockets) socket.destroy();
      await Promise.all([
        new Promise(resolve => appBridge.close(resolve)),
        new Promise(resolve => proxy.close(resolve))
      ]);
      process.off('exit', limpiarDirectorio);
      limpiarDirectorio();
    }
  };
}
