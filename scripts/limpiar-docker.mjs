#!/usr/bin/env node
// Limpieza segura de imágenes Docker de OVA Nequi (regla: nunca borrar
// imágenes en uso, volúmenes, ni nada fuera de ova-nequi:<rama>-<sha>).
//
// Política de retención: de las imágenes de despliegue
// ova-nequi:<rama>-<sha> se conserva lo más nuevo de cada rama:
//   - la imagen de cualquier contenedor existente (en marcha o detenido),
//     porque el despliegue la puede necesitar para rollback;
//   - las últimas N por rama (por defecto 3: la desplegada + 2 anteriores);
//   - todo lo más reciente que `--dias` (por defecto 10).
// El resto se elimina. Las imágenes base (node, postgres, sonarqube,
// sonar-scanner, nginx, portainer) y los volúmenes NUNCA se tocan.
//
// Uso:
//   node scripts/limpiar-docker.mjs                  # simulación (no borra)
//   node scripts/limpiar-docker.mjs --aplicar        # borra lo decidido
//   node scripts/limpiar-docker.mjs --dias 5 --conservar 2
//
// Con --aplicar también poda la caché de build de más de 7 días
// (docker builder prune --filter until=168h), que es segura.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const RAMAS = ['main', 'integration', 'laboratory'];
const MS_POR_DIA = 24 * 60 * 60 * 1000;

// ova-nequi:<rama>-<sha> → { rama, sha }. Cualquier otro tag (p. ej.
// compose-integration del uso manual con Compose) devuelve null y no se toca.
export function clasificarTag(tag) {
  const m = /^(main|integration|laboratory)-([0-9a-f]{7,40})$/.exec(tag);
  return m ? { rama: m[1], sha: m[2] } : null;
}

// Función pura: decide conservar/eliminar cada imagen.
// imagenes: [{ id, tag, rama, creadaEn (ms), tamano }]
// idsEnUso: Set de ids de imagen usados por algún contenedor existente.
export function planificarLimpieza({ imagenes, idsEnUso, ahora, diasRetencion, conservarPorRama }) {
  const porRama = new Map();
  for (const img of imagenes) {
    porRama.set(img.rama, [...(porRama.get(img.rama) ?? []), img]);
  }
  for (const lista of porRama.values()) lista.sort((a, b) => b.creadaEn - a.creadaEn);

  return imagenes.map((img) => {
    let motivo = null;
    if (idsEnUso.has(img.id)) {
      motivo = 'en uso por un contenedor';
    } else if (ahora - img.creadaEn < diasRetencion * MS_POR_DIA) {
      motivo = `más reciente que ${diasRetencion} días`;
    } else if (porRama.get(img.rama).indexOf(img) < conservarPorRama) {
      motivo = `entre las ${conservarPorRama} últimas de la rama ${img.rama}`;
    }
    return {
      ...img,
      accion: motivo ? 'conservar' : 'eliminar',
      motivo: motivo ?? `fuera de retención (${diasRetencion} días / ${conservarPorRama} por rama)`
    };
  });
}

function docker(args, opciones = {}) {
  return execFileSync('docker', args, { encoding: 'utf8', ...opciones }).trim();
}

function leerImagenes() {
  const filas = docker(['image', 'ls', '--format', '{{.Repository}}\t{{.Tag}}\t{{.ID}}'])
    .split('\n')
    .filter(Boolean)
    .map((linea) => linea.split('\t'));
  const imagenes = [];
  const vistas = new Set();
  for (const [repo, tag, idCorto] of filas) {
    if (repo !== 'ova-nequi') continue;
    const clasificada = clasificarTag(tag);
    if (!clasificada || vistas.has(`${idCorto}:${tag}`)) continue;
    vistas.add(`${idCorto}:${tag}`);
    const [id, creada] = docker(['image', 'inspect', '--format', '{{.Id}} {{.Created}}', `${repo}:${tag}`]).split(' ');
    const tamano = docker(['image', 'inspect', '--format', '{{.Size}}', `${repo}:${tag}`]);
    imagenes.push({
      id,
      tag: `${repo}:${tag}`,
      rama: clasificada.rama,
      creadaEn: Date.parse(creada),
      tamano: Number(tamano)
    });
  }
  return imagenes;
}

function idsEnUso() {
  const contenedores = docker(['ps', '-a', '--format', '{{.ID}}']).split('\n').filter(Boolean);
  const ids = new Set();
  for (const id of contenedores) {
    ids.add(docker(['inspect', '--format', '{{.Image}}', id]));
  }
  return ids;
}

function etiquetasDe(id) {
  return Number(docker(['image', 'inspect', '--format', '{{len .RepoTags}}', id]));
}

function main() {
  const argv = process.argv.slice(2);
  const opcion = (nombre, defecto) => {
    const i = argv.indexOf(`--${nombre}`);
    return i === -1 ? defecto : argv[i + 1];
  };
  const aplicar = argv.includes('--aplicar');
  const diasRetencion = Number(opcion('dias', 10));
  const conservarPorRama = Number(opcion('conservar', 3));

  const imagenes = leerImagenes();
  if (imagenes.length === 0) {
    console.log('No hay imágenes ova-nequi:<rama>-<sha> para revisar.');
    return;
  }
  const decisiones = planificarLimpieza({
    imagenes,
    idsEnUso: idsEnUso(),
    ahora: Date.now(),
    diasRetencion,
    conservarPorRama
  });

  console.log(`Política: conservar ${conservarPorRama} por rama y lo de los últimos ${diasRetencion} días; nunca lo que use un contenedor.\n`);
  for (const d of decisiones) {
    const gb = (d.tamano / 1024 ** 3).toFixed(2);
    console.log(`${d.accion.toUpperCase().padEnd(9)} ${d.tag}  (${gb} GB)  → ${d.motivo}`);
  }

  const aEliminar = decisiones.filter((d) => d.accion === 'eliminar');
  if (!aplicar) {
    console.log(`\nSIMULACIÓN: se eliminarían ${aEliminar.length} imagen(es). Ejecuta con --aplicar para borrar.`);
    return;
  }
  for (const d of aEliminar) {
    if (etiquetasDe(d.id) > 1) {
      console.log(`OMITIDA   ${d.tag}: la imagen tiene varias etiquetas; revísala a mano.`);
      continue;
    }
    docker(['image', 'rm', d.id]);
    console.log(`ELIMINADA ${d.tag}`);
  }
  console.log('\nPodando caché de build de más de 7 días (seguro)...');
  try {
    console.log(docker(['builder', 'prune', '--filter', 'until=168h', '-f']));
  } catch (error) {
    console.log(`No se pudo podar la caché: ${error.message}`);
  }
  console.log('Limpieza terminada. Volúmenes e imágenes base intactos.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
