// Resolución del navegador para los E2E web (variable E2E_BROWSER).
// chrome (por defecto) y edge usan el binario del sistema; firefox el de
// Playwright (npx playwright install firefox).
import { execFileSync } from 'node:child_process';
import { chromium, firefox } from 'playwright';

export const NAVEGADORES_E2E = ['chrome', 'edge', 'firefox'];

export function resolverNavegador(valor = process.env.E2E_BROWSER ?? 'chrome') {
  const nombre = String(valor).toLowerCase();
  if (nombre === 'chrome') return { nombre, motor: chromium, opciones: { channel: 'chrome' } };
  if (nombre === 'edge') return { nombre, motor: chromium, opciones: { channel: 'msedge' } };
  if (nombre === 'firefox') return { nombre, motor: firefox, opciones: {} };
  throw new Error(`E2E_BROWSER no soportado: ${nombre} (usa ${NAVEGADORES_E2E.join(', ')})`);
}

export async function lanzarNavegador({ headless, slowMo, opcionesAdicionales = {} }) {
  const { nombre, motor, opciones } = resolverNavegador();
  return { navegador: nombre, browser: await motor.launch({ ...opciones, ...opcionesAdicionales, headless, slowMo }) };
}

// En Linux trae la ventana del emulador al frente (si wmctrl/xdotool existen).
export function traerEmuladorAlFrente() {
  const intentos = [
    ['wmctrl', ['-a', 'Android Emulator']],
    ['xdotool', ['search', '--name', 'Android Emulator', 'windowactivate']]
  ];
  for (const [comando, args] of intentos) {
    try {
      execFileSync(comando, args, { stdio: 'ignore' });
      return true;
    } catch {
      // Herramienta ausente o ventana no encontrada: se prueba la siguiente.
    }
  }
  return false;
}
