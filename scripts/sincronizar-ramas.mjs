#!/usr/bin/env node
// Sincroniza las ramas locales principales (Integration, Laboratory, main)
// con sus remotas en origin, sin perder nunca trabajo local.
//
// Uso:
//   node scripts/sincronizar-ramas.mjs            # sincroniza
//   node scripts/sincronizar-ramas.mjs --simular  # solo muestra qué haría
//
// Reglas por rama:
//   - ya idéntica al remoto            → no hace nada
//   - no existe localmente            → la crea desde origin/<rama>
//   - solo atrasada y no es la actual → mueve la referencia (update-ref)
//   - solo atrasada y es la actual    → git merge --ff-only (exige árbol limpio)
//   - tiene commits locales únicos    → avisa y NO la toca (nunca reset --hard)
//
// El hook .githooks/post-merge lo ejecuta tras cada merge (ver docs/20).

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const RAMAS = ['Integration', 'Laboratory', 'main'];
const GUARD_HOOK = 'OVA_SINCRONIZANDO';

// Función pura: decide la acción por rama.
// ramas: [{ nombre, local (sha|null), remota (sha|null), esActual,
//           esAncestro, arbolLimpio, enOtroWorktree }]
export function planificarSincronizacion({ ramas, automatico = false }) {
  return ramas.map((rama) => {
    const base = { nombre: rama.nombre, local: rama.local, remota: rama.remota };
    if (!rama.remota) {
      return { ...base, accion: 'advertir', motivo: 'la rama remota no existe en origin' };
    }
    if (!rama.local) {
      return { ...base, accion: 'crear', motivo: `no existe localmente; se crea desde origin/${rama.nombre}` };
    }
    if (rama.local === rama.remota) {
      return { ...base, accion: 'sin-cambios', motivo: 'ya es idéntica a la remota' };
    }
    if (!rama.esAncestro) {
      return { ...base, accion: 'advertir', motivo: 'tiene commits locales que el remoto no tiene; no se toca' };
    }
    if (rama.esActual) {
      if (automatico) {
        return { ...base, accion: 'advertir', motivo: 'es la rama actual; no se modifica en modo automático' };
      }
      return rama.arbolLimpio
        ? { ...base, accion: 'fast-forward', motivo: 'es la rama actual y está atrasada; merge --ff-only' }
        : { ...base, accion: 'advertir', motivo: 'es la rama actual con cambios sin commitear' };
    }
    if (rama.enOtroWorktree) {
      return { ...base, accion: 'advertir', motivo: 'está activa en otro worktree; no se toca' };
    }
    return { ...base, accion: 'actualizar-referencia', motivo: 'solo está atrasada; update-ref atómico' };
  });
}

// Actualización atómica: solo mueve la referencia si sigue apuntando al SHA
// local validado; si otra sesión añadió commits, git la rechaza y no se pierde nada.
export function argsUpdateRef(decision) {
  return ['update-ref', `refs/heads/${decision.nombre}`, decision.remota, decision.local];
}

function git(args, opciones = {}) {
  const env = { ...process.env };
  if (opciones.guardarHook) env[GUARD_HOOK] = '1';
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim();
}

function intentar(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

function recolectar() {
  const actual = intentar(() => git(['branch', '--show-current'])) || '';
  const arbolLimpio = git(['status', '--porcelain']) === '';
  // Ramas activas en cualquier worktree (incluida la actual).
  const enWorktrees = new Set(
    git(['worktree', 'list', '--porcelain'])
      .split('\n')
      .filter((linea) => linea.startsWith('branch '))
      .map((linea) => linea.replace('branch refs/heads/', '').trim())
  );
  return RAMAS.map((nombre) => {
    const local = intentar(() => git(['rev-parse', '--verify', `refs/heads/${nombre}`]));
    const remota = intentar(() => git(['rev-parse', '--verify', `refs/remotes/origin/${nombre}`]));
    const esAncestro = Boolean(local && remota) &&
      Boolean(intentar(() => { git(['merge-base', '--is-ancestor', local, remota]); return true; }));
    return {
      nombre, local, remota,
      esActual: actual === nombre,
      esAncestro,
      arbolLimpio,
      enOtroWorktree: enWorktrees.has(nombre)
    };
  });
}

function ejecutar(decisions) {
  for (const d of decisions) {
    switch (d.accion) {
      case 'crear':
        git(['branch', d.nombre, `origin/${d.nombre}`]);
        break;
      case 'actualizar-referencia':
        try {
          git(argsUpdateRef(d));
        } catch {
          console.log(`ADVERTIR               ${d.nombre}: la referencia cambió mientras corría; no se movió`);
          process.exitCode = 2;
        }
        break;
      case 'fast-forward':
        git(['merge', '--ff-only', `origin/${d.nombre}`], { guardarHook: true });
        break;
      default:
        break;
    }
  }
}

export function sincronizar({ automatico = false } = {}) {
  const simular = process.argv.includes('--simular');
  if (simular) {
    console.log('SIMULACIÓN: se usan las referencias remotas ya disponibles localmente (sin fetch).');
  } else {
    git(['fetch', 'origin', '--prune']);
  }
  const decisiones = planificarSincronizacion({ ramas: recolectar(), automatico });
  for (const d of decisiones) {
    console.log(`${d.accion.toUpperCase().padEnd(22)} ${d.nombre}: ${d.motivo}`);
  }
  if (!simular) ejecutar(decisiones);
  else console.log('\nSIMULACIÓN: no se cambió nada.');
  if (decisiones.some((d) => d.accion === 'advertir')) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) sincronizar();

export { GUARD_HOOK };
