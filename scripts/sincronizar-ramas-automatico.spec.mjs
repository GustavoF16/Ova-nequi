import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = resolve('scripts/sincronizar-ramas-automatico.mjs');
let directorio;
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function prepararRepositorios() {
  directorio = mkdtempSync(join(tmpdir(), 'ova-sync-test-'));
  const remoto = join(directorio, 'origin.git');
  const fuente = join(directorio, 'fuente');
  const local = join(directorio, 'local');
  git(directorio, 'init', '--bare', '--initial-branch=main', remoto);
  git(directorio, 'clone', remoto, fuente);
  git(fuente, 'config', 'user.name', 'Prueba');
  git(fuente, 'config', 'user.email', 'prueba@example.invalid');
  writeFileSync(join(fuente, 'archivo'), 'inicial\n');
  git(fuente, 'add', 'archivo');
  git(fuente, 'commit', '-m', 'inicial');
  git(fuente, 'branch', 'Integration');
  git(fuente, 'branch', 'Laboratory');
  git(fuente, 'push', 'origin', 'main', 'Integration', 'Laboratory');
  git(directorio, 'clone', remoto, local);
  git(local, 'branch', '--track', 'Integration', 'origin/Integration');
  git(local, 'branch', '--track', 'Laboratory', 'origin/Laboratory');
  return { fuente, local };
}

function avanzarRemoto(fuente, rama) {
  git(fuente, 'switch', rama);
  writeFileSync(join(fuente, 'archivo'), `${rama}\n`);
  git(fuente, 'commit', '-am', `actualizar ${rama}`);
  git(fuente, 'push', 'origin', rama);
  return git(fuente, 'rev-parse', 'HEAD');
}

function ejecutar(local) {
  return spawnSync(process.execPath, [script], { cwd: local, env, encoding: 'utf8', timeout: 15000 });
}

afterEach(() => {
  if (directorio) rmSync(directorio, { recursive: true, force: true });
  directorio = undefined;
});

describe('sincronización automática con repositorios Git reales', () => {
  it('consulta origin y actualiza las ramas atrasadas que no están activas', () => {
    const { fuente, local } = prepararRepositorios();
    const integration = avanzarRemoto(fuente, 'Integration');
    const laboratory = avanzarRemoto(fuente, 'Laboratory');

    const resultado = ejecutar(local);
    expect(resultado.status, resultado.stderr).toBe(0);
    expect(git(local, 'rev-parse', 'Integration')).toBe(integration);
    expect(git(local, 'rev-parse', 'Laboratory')).toBe(laboratory);
    expect(git(local, 'branch', '--show-current')).toBe('main');
  });

  it('avisa sin modificar ramas activas en este u otro worktree', () => {
    const { fuente, local } = prepararRepositorios();
    git(local, 'switch', 'Integration');
    git(local, 'worktree', 'add', join(directorio, 'otro'), 'Laboratory');
    const integrationAnterior = git(local, 'rev-parse', 'Integration');
    const laboratoryAnterior = git(local, 'rev-parse', 'Laboratory');
    avanzarRemoto(fuente, 'Integration');
    avanzarRemoto(fuente, 'Laboratory');

    const resultado = ejecutar(local);
    expect(resultado.status, resultado.stderr).toBe(2);
    expect(resultado.stdout).toContain('es la rama actual');
    expect(resultado.stdout).toContain('activa en otro worktree');
    expect(git(local, 'rev-parse', 'Integration')).toBe(integrationAnterior);
    expect(git(local, 'rev-parse', 'Laboratory')).toBe(laboratoryAnterior);
    expect(git(local, 'rev-parse', 'origin/Integration')).not.toBe(integrationAnterior);
    expect(git(local, 'rev-parse', 'origin/Laboratory')).not.toBe(laboratoryAnterior);
  });

  it('informa los errores de fetch sin mover ramas locales', () => {
    const { local } = prepararRepositorios();
    const anterior = git(local, 'rev-parse', 'Integration');
    git(local, 'remote', 'set-url', 'origin', join(directorio, 'inexistente'));
    const resultado = ejecutar(local);
    expect(resultado.status).not.toBe(0);
    expect(resultado.stderr).toContain('fetch');
    expect(git(local, 'rev-parse', 'Integration')).toBe(anterior);
  });

  it('conserva los commits locales de una rama divergente', () => {
    const { fuente, local } = prepararRepositorios();
    git(local, 'config', 'user.name', 'Prueba');
    git(local, 'config', 'user.email', 'prueba@example.invalid');
    git(local, 'switch', 'Integration');
    writeFileSync(join(local, 'archivo'), 'cambio local\n');
    git(local, 'commit', '-am', 'cambio local');
    const anterior = git(local, 'rev-parse', 'Integration');
    git(local, 'switch', 'main');
    avanzarRemoto(fuente, 'Integration');

    const resultado = ejecutar(local);
    expect(resultado.status, resultado.stderr).toBe(2);
    expect(resultado.stdout).toContain('tiene commits locales');
    expect(git(local, 'rev-parse', 'Integration')).toBe(anterior);
  });

  it.skipIf(process.env.OVA_TEST_SYSTEMD !== '1')('sincroniza cambios posteriores mediante un temporizador systemd real', async () => {
    const { fuente, local } = prepararRepositorios();
    const unidad = `ova-nequi-sync-test-${process.pid}-${Date.now()}`;
    const primera = avanzarRemoto(fuente, 'Integration');
    git(local, 'remote', 'set-url', 'origin', join(directorio, 'inexistente'));
    const esperarReferencia = async (sha) => {
      const limite = Date.now() + 15000;
      while (Date.now() < limite) {
        if (git(local, 'rev-parse', 'Integration') === sha) return;
        await new Promise((resolver) => setTimeout(resolver, 250));
      }
      throw new Error(`El temporizador ${unidad} no actualizó Integration`);
    };

    try {
      execFileSync('systemd-run', [
        '--user', `--unit=${unidad}`, '--on-active=3s',
        '--timer-property=OnUnitInactiveSec=4s', '--timer-property=AccuracySec=1s',
        `--working-directory=${local}`, process.execPath, script
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const limite = Date.now() + 15000;
      let falloRegistrado = false;
      while (Date.now() < limite && !falloRegistrado) {
        const estado = spawnSync('systemctl', ['--user', 'show', `${unidad}.service`, '-p', 'Result', '--value'], { encoding: 'utf8' });
        falloRegistrado = estado.stdout.trim() === 'exit-code';
        if (!falloRegistrado) await new Promise((resolver) => setTimeout(resolver, 250));
      }
      expect(falloRegistrado).toBe(true);
      git(local, 'remote', 'set-url', 'origin', join(directorio, 'origin.git'));
      await esperarReferencia(primera);
      writeFileSync(join(fuente, 'archivo'), 'segunda actualización\n');
      git(fuente, 'commit', '-am', 'segunda actualización');
      git(fuente, 'push', 'origin', 'Integration');
      await esperarReferencia(git(fuente, 'rev-parse', 'HEAD'));
    } finally {
      spawnSync('systemctl', ['--user', 'stop', `${unidad}.timer`, `${unidad}.service`], { encoding: 'utf8' });
    }
  }, 40000);
});
