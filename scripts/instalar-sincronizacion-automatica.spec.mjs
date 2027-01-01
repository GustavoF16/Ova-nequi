import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generarUnidades } from './instalar-sincronizacion-automatica.mjs';

let directorio;
afterEach(() => {
  if (directorio) rmSync(directorio, { recursive: true, force: true });
  directorio = undefined;
});

describe('generarUnidades', () => {
  it('escapa rutas con espacios y caracteres especiales para systemd', () => {
    const unidades = generarUnidades({
      repositorio: '/tmp/proyecto $uno%dos',
      node: '/tmp/node "actual"',
      path: '/usr/bin:/tmp/con espacios'
    });
    expect(unidades.servicio).toContain('WorkingDirectory=/tmp/proyecto $uno%%dos');
    expect(unidades.servicio).toContain('ExecStart="/tmp/node \\"actual\\"" "/tmp/proyecto $$uno%%dos/scripts/sincronizar-ramas-automatico.mjs"');
    expect(unidades.servicio).toContain('Environment="PATH=/usr/bin:/tmp/con espacios"');
  });

  it('rechaza saltos de línea que podrían alterar las unidades', () => {
    expect(() => generarUnidades({ repositorio: '/tmp/proyecto\n[Service]', node: '/usr/bin/node', path: '/usr/bin' })).toThrow();
  });
});

it('instala las unidades, habilita el temporizador y no sobrescribe una instalación existente', () => {
  directorio = mkdtempSync(join(tmpdir(), 'ova-systemd-test-'));
  const bin = join(directorio, 'bin');
  const log = join(directorio, 'systemctl.log');
  mkdirSync(bin);
  const systemctl = join(bin, 'systemctl');
  writeFileSync(systemctl, '#!/bin/sh\nprintf "%s\\n" "$*" >> "$SYSTEMCTL_TEST_LOG"\n');
  chmodSync(systemctl, 0o755);
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    XDG_CONFIG_HOME: join(directorio, 'config'),
    SYSTEMCTL_TEST_LOG: log
  };
  const instalar = () => spawnSync(process.execPath, [resolve('scripts/instalar-sincronizacion-automatica.mjs')], { env, encoding: 'utf8' });
  const primera = instalar();
  expect(primera.status, primera.stderr).toBe(0);
  expect(readFileSync(log, 'utf8')).toBe('--user daemon-reload\n--user enable --now ova-nequi-sincronizar-ramas.timer\n');
  const servicio = join(env.XDG_CONFIG_HOME, 'systemd/user/ova-nequi-sincronizar-ramas.service');
  const contenido = readFileSync(servicio, 'utf8');
  const segunda = instalar();
  expect(segunda.status).not.toBe(0);
  expect(segunda.stderr).toContain('Ya existen unidades');
  expect(readFileSync(servicio, 'utf8')).toBe(contenido);
});

it.skipIf(process.env.OVA_TEST_SYSTEMD !== '1')('genera unidades que el systemd del usuario acepta', () => {
  directorio = mkdtempSync(join(tmpdir(), 'ova-unit-test-'));
  const unidades = generarUnidades({ repositorio: process.cwd(), node: process.execPath, path: process.env.PATH });
  const servicio = join(directorio, 'ova-nequi-prueba.service');
  const temporizador = join(directorio, 'ova-nequi-prueba.timer');
  writeFileSync(servicio, unidades.servicio);
  writeFileSync(temporizador, unidades.temporizador);
  const resultado = spawnSync('systemd-analyze', ['--user', 'verify', servicio, temporizador], { encoding: 'utf8' });
  expect(resultado.status, resultado.stderr).toBe(0);
});

it.skipIf(process.env.OVA_TEST_SYSTEMD !== '1')('ejecuta la unidad generada con una ruta y PATH con caracteres especiales', () => {
  directorio = mkdtempSync(join(tmpdir(), 'ova-unit-run-'));
  const repositorio = join(directorio, 'repositorio $nombre % con espacios');
  const scripts = join(repositorio, 'scripts');
  mkdirSync(scripts, { recursive: true });
  writeFileSync(join(scripts, 'sincronizar-ramas-automatico.mjs'),
    "import { writeFileSync } from 'node:fs'; writeFileSync('marker.json', JSON.stringify({ cwd: process.cwd(), path: process.env.PATH }));\n");
  const path = '/usr/bin:/tmp/ejemplo $nombre%valor';
  const unidades = generarUnidades({ repositorio, node: process.execPath, path });
  const unidad = `ova-nequi-prueba-${process.pid}-${Date.now()}`;
  const unidadDir = join(process.env.XDG_RUNTIME_DIR, 'systemd/user');
  mkdirSync(unidadDir, { recursive: true });
  const archivo = join(unidadDir, `${unidad}.service`);
  let creado = false;
  try {
    writeFileSync(archivo, unidades.servicio, { flag: 'wx' });
    creado = true;
    execFileSync('systemctl', ['--user', 'daemon-reload']);
    execFileSync('systemctl', ['--user', 'start', `${unidad}.service`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    expect(JSON.parse(readFileSync(join(repositorio, 'marker.json'), 'utf8'))).toEqual({ cwd: repositorio, path });
  } finally {
    if (creado) {
      unlinkSync(archivo);
      execFileSync('systemctl', ['--user', 'daemon-reload']);
    }
  }
});
