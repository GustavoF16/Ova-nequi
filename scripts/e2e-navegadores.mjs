#!/usr/bin/env node
// E2E de compatibilidad: carga la app desplegada en Chrome, Edge y Firefox.
// No inicia sesión ni escribe datos: solo comprueba que la aplicación carga
// y muestra el formulario de login en cada navegador.
//
// Uso:
//   node scripts/e2e-navegadores.mjs
//   E2E_ENVIRONMENT=Integration node scripts/e2e-navegadores.mjs
//   E2E_HEADLESS=1 node scripts/e2e-navegadores.mjs   # sin ventana
//
// Guarda una captura por navegador y un resumen JSON en
// /tmp/ova-nequi-navegadores-<fecha>/. Firefox es el de Playwright
// (npx playwright install firefox); Chrome y Edge son los del sistema.

import { chromium, firefox } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const PUERTOS = { Integration: 8082, Laboratory: 8083, main: 8080 };
const ambiente = process.env.E2E_ENVIRONMENT;

// Igual que e2e-web-smoke: E2E_BASE_URL, E2E_ENVIRONMENT o detectar el único
// ambiente desplegado (8080/8082/8083). Nunca asume el servidor de desarrollo.
async function resolverBaseUrl() {
  if (process.env.E2E_BASE_URL) return process.env.E2E_BASE_URL;
  if (ambiente) return `http://${ambiente.toLowerCase()}.localhost:${PUERTOS[ambiente]}`;
  for (const [nombre, puerto] of Object.entries(PUERTOS)) {
    try {
      const respuesta = await fetch(`http://127.0.0.1:${puerto}/login`, { method: 'HEAD' });
      if (respuesta.status < 500) return `http://${nombre.toLowerCase()}.localhost:${puerto}`;
    } catch {
      // Puerto sin servicio: se prueba el siguiente.
    }
  }
  throw new Error('No hay ningún ambiente respondiendo en 8080/8082/8083. Enciende uno o define E2E_ENVIRONMENT/E2E_BASE_URL.');
}
const baseUrl = await resolverBaseUrl();
const headless = process.env.E2E_HEADLESS === '1';
const slowMo = Number(process.env.E2E_SLOWMO ?? (headless ? 0 : 400));

const NAVEGADORES = [
  { nombre: 'chrome', motor: chromium, opciones: { channel: 'chrome' } },
  { nombre: 'edge', motor: chromium, opciones: { channel: 'msedge' } },
  { nombre: 'firefox', motor: firefox, opciones: {} }
];

const carpeta = join(tmpdir(), `ova-nequi-navegadores-${new Date().toISOString().replace(/[:.]/g, '-')}`);
mkdirSync(carpeta, { recursive: true });

const resultados = [];
for (const nav of NAVEGADORES) {
  const inicio = Date.now();
  let ok = false;
  let detalle = '';
  let browser;
  try {
    browser = await nav.motor.launch({ ...nav.opciones, headless, slowMo });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const respuesta = await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle', timeout: 60000 });
    await page.locator('app-login #email').waitFor({ timeout: 30000 });
    const titulo = await page.title();
    ok = Boolean(respuesta?.ok());
    detalle = `HTTP ${respuesta?.status()} · título "${titulo}" · formulario de login visible`;
    await page.screenshot({ path: join(carpeta, `${nav.nombre}.png`), fullPage: true });
  } catch (error) {
    ok = false;
    detalle = String(error.message).split('\n')[0];
  } finally {
    await browser?.close();
  }
  resultados.push({ navegador: nav.nombre, ok, detalle, ms: Date.now() - inicio });
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${nav.nombre}: ${detalle} (${Date.now() - inicio} ms)`);
}

writeFileSync(join(carpeta, 'resumen.json'), JSON.stringify({ baseUrl, headless, resultados }, null, 2));
console.log(`\nCapturas y resumen en: ${carpeta}`);
const fallos = resultados.filter((r) => !r.ok).length;
console.log(fallos === 0 ? 'RESULTADO: OK' : `RESULTADO: FALLOS (${fallos})`);
process.exitCode = fallos === 0 ? 0 : 1;
