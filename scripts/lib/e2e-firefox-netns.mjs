import { execFileSync, spawn } from 'node:child_process';
import { createConnection, createServer } from 'node:net';

execFileSync('ip', ['link', 'set', 'lo', 'up']);

const bridges = [
  [Number(process.env.OVA_E2E_APP_PORT), process.env.OVA_E2E_APP_SOCKET],
  [Number(process.env.OVA_E2E_PROXY_PORT), process.env.OVA_E2E_PROXY_SOCKET]
].map(([port, path]) => {
  const server = createServer(client => {
    const upstream = createConnection(path);
    client.on('error', () => upstream.destroy());
    upstream.on('error', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
});

await Promise.all(bridges);
const child = spawn(process.env.OVA_E2E_FIREFOX, process.argv.slice(2), {
  stdio: ['inherit', 'inherit', 'inherit', 3, 4]
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.once('error', error => {
  console.error('No se pudo iniciar Firefox aislado:', error.message);
  process.exit(1);
});
child.once('exit', (code, signal) => {
  if (signal) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
