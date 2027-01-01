#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const nombre = 'ova-nequi-sincronizar-ramas';

function valorSystemd(valor, expansionVariables = false) {
  if (/[\n\r\0]/.test(valor)) throw new Error('Las rutas y PATH no pueden contener saltos de línea ni caracteres nulos');
  const escapado = valor.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '%%');
  return `"${expansionVariables ? escapado.replaceAll('$', () => '$$') : escapado}"`;
}

export function generarUnidades({ repositorio, node, path }) {
  if (/[\n\r\0]/.test(repositorio)) throw new Error('La ruta del repositorio no puede contener saltos de línea ni caracteres nulos');
  const script = join(repositorio, 'scripts', 'sincronizar-ramas-automatico.mjs');
  return {
    servicio: `[Unit]
Description=Sincronizar ramas locales de OVA Nequi

[Service]
Type=oneshot
WorkingDirectory=${repositorio.replaceAll('%', '%%')}
Environment=${valorSystemd(`PATH=${path}`)}
ExecStart=${valorSystemd(node, true)} ${valorSystemd(script, true)}
TimeoutStartSec=150
`,
    temporizador: `[Unit]
Description=Consultar ramas remotas de OVA Nequi cada minuto

[Timer]
OnActiveSec=1min
OnUnitInactiveSec=1min
AccuracySec=1s

[Install]
WantedBy=timers.target
`
  };
}

function instalar() {
  if (process.platform !== 'linux') throw new Error('La instalación requiere Linux con systemd de usuario');
  if (!process.env.PATH) throw new Error('PATH no está definido');
  const repositorio = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const directorio = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd', 'user');
  const servicio = join(directorio, `${nombre}.service`);
  const temporizador = join(directorio, `${nombre}.timer`);
  if (existsSync(servicio) || existsSync(temporizador)) {
    throw new Error(`Ya existen unidades ${nombre}; revísalas antes de instalar para no sobrescribirlas`);
  }
  const unidades = generarUnidades({ repositorio, node: process.execPath, path: process.env.PATH });
  mkdirSync(directorio, { recursive: true });
  writeFileSync(servicio, unidades.servicio, { flag: 'wx' });
  writeFileSync(temporizador, unidades.temporizador, { flag: 'wx' });
  console.log(`Unidades creadas: ${servicio} y ${temporizador}`);
  execFileSync('systemctl', ['--user', 'daemon-reload'], { stdio: 'inherit' });
  execFileSync('systemctl', ['--user', 'enable', '--now', `${nombre}.timer`], { stdio: 'inherit' });
  console.log(`Temporizador habilitado. Estado: systemctl --user status ${nombre}.timer`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) instalar();
