import { describe, expect, it } from 'vitest';
import { clasificarTag, planificarLimpieza } from './limpiar-docker.mjs';

const DIA = 24 * 60 * 60 * 1000;
const AHORA = Date.parse('2026-12-31T12:00:00Z');
const img = (n, rama, dias, id = n) => ({
  id: `sha256:${id}`,
  tag: `ova-nequi:${rama}-${n}`,
  rama,
  creadaEn: AHORA - dias * DIA,
  tamano: 100 * 1024 * 1024
});

describe('clasificarTag', () => {
  it('reconoce las imágenes de despliegue de las tres ramas', () => {
    expect(clasificarTag('integration-59dd3cd')).toMatchObject({ rama: 'integration', sha: '59dd3cd' });
    expect(clasificarTag('main-abc1234')).toMatchObject({ rama: 'main' });
    expect(clasificarTag('laboratory-deadbee')).toMatchObject({ rama: 'laboratory' });
  });

  it('ignora tags que no son de despliegue (p. ej. compose)', () => {
    expect(clasificarTag('compose-integration')).toBeNull();
    expect(clasificarTag('latest')).toBeNull();
    expect(clasificarTag('integration')).toBeNull();
  });
});

describe('planificarLimpieza', () => {
  const plan = (imagenes, idsEnUso = new Set()) =>
    planificarLimpieza({ imagenes, idsEnUso, ahora: AHORA, diasRetencion: 10, conservarPorRama: 3 });

  it('nunca elimina una imagen en uso por un contenedor, aunque sea vieja', () => {
    const vieja = img('v1', 'integration', 40);
    const [d] = plan([vieja], new Set([vieja.id]));
    expect(d.accion).toBe('conservar');
    expect(d.motivo).toContain('en uso');
  });

  it('conserva todo lo de los últimos 10 días', () => {
    const reciente = img('r1', 'main', 2);
    expect(plan([reciente])[0].accion).toBe('conservar');
  });

  it('conserva las 3 últimas de cada rama aunque superen los 10 días', () => {
    const imagenes = [img('a', 'integration', 11), img('b', 'integration', 12), img('c', 'integration', 13), img('d', 'integration', 14)];
    const decisiones = plan(imagenes);
    const porTag = Object.fromEntries(decisiones.map((d) => [d.tag, d.accion]));
    expect(porTag['ova-nequi:integration-a']).toBe('conservar');
    expect(porTag['ova-nequi:integration-b']).toBe('conservar');
    expect(porTag['ova-nequi:integration-c']).toBe('conservar');
    expect(porTag['ova-nequi:integration-d']).toBe('eliminar');
  });

  it('aplica la retención por rama de forma independiente', () => {
    const imagenes = [img('m1', 'main', 30), img('i1', 'integration', 30), img('l1', 'laboratory', 30)];
    expect(plan(imagenes).every((d) => d.accion === 'conservar')).toBe(true);
  });

  it('elimina solo lo viejo que excede la retención y no está en uso', () => {
    const imagenes = [1, 2, 3, 4, 5].map((n) => img(`x${n}`, 'main', n * 10));
    const eliminar = plan(imagenes).filter((d) => d.accion === 'eliminar').map((d) => d.tag);
    expect(eliminar.sort()).toEqual(['ova-nequi:main-x4', 'ova-nequi:main-x5']);
  });
});
