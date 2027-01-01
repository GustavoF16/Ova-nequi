import { describe, expect, it } from 'vitest';
import { argsUpdateRef, planificarSincronizacion, RAMAS } from './sincronizar-ramas.mjs';

const rama = (extra = {}) => ({
  nombre: 'Integration',
  local: 'aaa111',
  remota: 'aaa111',
  esActual: false,
  esAncestro: true,
  arbolLimpio: true,
  ...extra
});

const accion = (extra) => planificarSincronizacion({ ramas: [rama(extra)] })[0].accion;

describe('planificarSincronizacion', () => {
  it('cubre las tres ramas principales', () => {
    expect(RAMAS).toEqual(['Integration', 'Laboratory', 'main']);
  });

  it('no hace nada si la local ya es idéntica a la remota', () => {
    expect(accion()).toBe('sin-cambios');
  });

  it('crea la rama local si no existe', () => {
    expect(accion({ local: null })).toBe('crear');
  });

  it('avisa si la rama remota no existe', () => {
    expect(accion({ remota: null })).toBe('advertir');
  });

  it('mueve la referencia si solo está atrasada y no es la actual', () => {
    expect(accion({ local: 'aaa111', remota: 'bbb222' })).toBe('actualizar-referencia');
  });

  it('hace fast-forward si es la rama actual y está limpia', () => {
    expect(accion({ local: 'aaa111', remota: 'bbb222', esActual: true })).toBe('fast-forward');
  });

  it('no modifica la rama actual en modo automático aunque esté limpia', () => {
    const actual = rama({ local: 'aaa111', remota: 'bbb222', esActual: true });
    expect(planificarSincronizacion({ ramas: [actual], automatico: true })[0].accion).toBe('advertir');
  });

  it('no toca la rama actual si hay cambios sin commitear', () => {
    expect(accion({ local: 'aaa111', remota: 'bbb222', esActual: true, arbolLimpio: false })).toBe('advertir');
  });

  it('nunca toca una rama con commits locales únicos (divergida)', () => {
    expect(accion({ local: 'aaa111', remota: 'bbb222', esAncestro: false })).toBe('advertir');
    expect(accion({ local: 'aaa111', remota: 'bbb222', esAncestro: false, esActual: true })).toBe('advertir');
  });

  it('no toca una rama activa en otro worktree', () => {
    expect(accion({ local: 'aaa111', remota: 'bbb222', enOtroWorktree: true })).toBe('advertir');
  });

  it('mueve la referencia de forma atómica y condicionada al SHA local esperado', () => {
    expect(argsUpdateRef({ nombre: 'Integration', local: 'aaa111', remota: 'bbb222' }))
      .toEqual(['update-ref', 'refs/heads/Integration', 'bbb222', 'aaa111']);
  });
});
