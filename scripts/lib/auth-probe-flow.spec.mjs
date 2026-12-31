import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CUENTAS_E2E } from './auth-probe-guards.mjs';
import { TIPO_SECRETO, verificarEvidencias } from './auth-sanitize.mjs';
import {
  CASOS_C1,
  CONTRASENAS_SINTETICAS,
  crearGuardadorRegistroLimpieza,
  ejecutarCapturaC1,
  ErrorP8
} from './auth-probe-flow.mjs';
import { FakeSupabaseAuth, crearEstadoSimulado } from './auth-probe-fakes.mjs';

const EMAIL = CUENTAS_E2E.Integration;
const ANON = 'sb_publishable_SIMULADA_aaaaaaaaaaaaaaaaaaaaaaaa';
const SECRETOS = [
  { valor: CONTRASENAS_SINTETICAS.actual, tipo: TIPO_SECRETO.PASSWORD },
  { valor: CONTRASENAS_SINTETICAS.incorrecta, tipo: TIPO_SECRETO.PASSWORD },
  { valor: CONTRASENAS_SINTETICAS.nueva, tipo: TIPO_SECRETO.PASSWORD },
  { valor: ANON, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];
const ORDEN = CASOS_C1.map((c) => c.id);

const dirs = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function nuevoDir() {
  const dir = mkdtempSync(join(tmpdir(), 'ova-nequi-c1-spec-'));
  dirs.push(dir);
  return dir;
}

function caso(payload, id) {
  return payload.casos.find((c) => c.caso === id);
}

async function ejecutarEtapa(etapa, tipo) {
  const dir = nuevoDir();
  const estado = crearEstadoSimulado({ email: EMAIL, tipo });
  const llamadas = [];
  const auth = new FakeSupabaseAuth(estado, llamadas);
  const rutaLimpieza = join(dir, 'e2e-auth-users-pending-cleanup.json');

  let limpiezaLlamadas = 0;
  const guardador = crearGuardadorRegistroLimpieza({ ruta: rutaLimpieza, secretos: SECRETOS });
  const guardarRegistroLimpieza = etapa === 'A'
    ? (email, resultado) => {
        limpiezaLlamadas += 1;
        return guardador(email, resultado);
      }
    : () => {
        limpiezaLlamadas += 1;
        throw new Error('La Etapa B no debe escribir el registro de limpieza');
      };

  const resultado = await ejecutarCapturaC1({
    etapa,
    auth,
    crearClienteAuth: () => new FakeSupabaseAuth(estado, llamadas),
    proyecto: 'Integration',
    email: EMAIL,
    contrasenas: CONTRASENAS_SINTETICAS,
    secretos: SECRETOS,
    guardarRegistroLimpieza,
    ahora: () => 1735300000000
  });

  let limpieza = null;
  try {
    limpieza = JSON.parse(readFileSync(rutaLimpieza, 'utf8'));
  } catch {
    limpieza = null;
  }

  return { ...resultado, llamadas, estado, limpieza, limpiezaLlamadas, rutaLimpieza };
}

describe('Flujo C1 en dos etapas con Supabase Auth sintético (sin red)', () => {
  it('conserva el catálogo original de los 10 escenarios del diseño v10', () => {
    expect(ORDEN).toEqual([
      'signup-nuevo', 'signup-existente', 'signin-correcto', 'signin-incorrecto',
      'signin-inexistente', 'updateUser-con-sesion', 'updateUser-sin-sesion',
      'idempotencia-signup', 'rate-limit-1', 'rate-limit-2'
    ]);
    expect(CASOS_C1.filter((c) => c.etapa === 'A').map((c) => c.id))
      .toEqual(['signup-nuevo', 'signup-existente', 'idempotencia-signup']);
    expect(CASOS_C1.filter((c) => c.etapa === 'B').map((c) => c.id))
      .toEqual(['signin-correcto', 'signin-incorrecto', 'signin-inexistente', 'updateUser-con-sesion', 'updateUser-sin-sesion', 'rate-limit-1', 'rate-limit-2']);
  });

  it('Etapa A con Confirm email ON: solo ejecuta signUp, registra limpieza y omite el resto', async () => {
    const r = await ejecutarEtapa('A', 'nueva-pendiente');

    expect(r.payload.etapa).toBe('A');
    expect(r.registroInicial).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
    expect(caso(r.payload, 'signup-nuevo').observado).toEqual({
      status: 200, error_code: null, message: null, category: 'ok'
    });

    for (const id of ORDEN.slice(1)) {
      expect(caso(r.payload, id).observado.error_code).toBe('omitido');
      expect(caso(r.payload, id).observado.category).toBe('precondicion');
    }

    expect(r.llamadas.filter((l) => l.metodo === 'signUp')).toHaveLength(1);
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(0);
    expect(r.llamadas.filter((l) => l.metodo === 'updateUser')).toHaveLength(0);
    expect(r.limpiezaLlamadas).toBe(2); // alta previa + resultado
    expect(r.limpieza.cuentas[0].estado).toBe('pendiente-limpieza');
    expect(r.md).toContain('Etapa: A');
    expect(verificarEvidencias({ json: r.serializado, md: r.md }, SECRETOS))
      .toEqual({ ok: true, hallazgos: [] });
  });

  it('Etapa A con Confirm email OFF: ejecuta signUp nuevo y los signUp repetidos condicionados', async () => {
    const r = await ejecutarEtapa('A', 'nueva-con-sesion');

    expect(r.registroInicial).toEqual({
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: true, utilizable: true
    });
    expect(caso(r.payload, 'signup-existente').observado.error_code).toBe('user_already_exists');
    expect(caso(r.payload, 'idempotencia-signup').observado.error_code).toBe('user_already_exists');
    expect(caso(r.payload, 'signin-correcto').observado.error_code).toBe('omitido');
    expect(r.llamadas.filter((l) => l.metodo === 'signUp')).toHaveLength(3);
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(0);
  });

  it('Etapa A con cuenta existente: user_already_exists, sin signUp repetidos y registro revisar-manualmente', async () => {
    const r = await ejecutarEtapa('A', 'existente-password-cambiada');

    expect(r.registroInicial).toEqual({
      aceptada: false, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    });
    expect(caso(r.payload, 'signup-nuevo').observado).toEqual(expect.objectContaining({
      status: 422, error_code: 'user_already_exists', category: 'error'
    }));
    expect(caso(r.payload, 'signup-existente').observado.error_code).toBe('omitido');
    expect(caso(r.payload, 'idempotencia-signup').observado.error_code).toBe('omitido');
    expect(r.llamadas.filter((l) => l.metodo === 'signUp')).toHaveLength(1);
    expect(r.limpieza.cuentas[0].estado).toBe('revisar-manualmente');
  });

  it('Etapa B con cuenta confirmada: ejecuta los escenarios Auth sin ningún signUp', async () => {
    const r = await ejecutarEtapa('B', 'existente-confirmada');

    expect(r.payload.etapa).toBe('B');
    expect(r.payload.registroInicial).toBeUndefined();
    expect(r.md).toContain('Etapa: B');

    expect(caso(r.payload, 'signup-nuevo').observado.error_code).toBe('omitido');
    expect(caso(r.payload, 'signup-existente').observado.error_code).toBe('omitido');
    expect(caso(r.payload, 'idempotencia-signup').observado.error_code).toBe('omitido');

    expect(caso(r.payload, 'signin-correcto').observado).toEqual({
      status: 200, error_code: null, message: null, category: 'ok'
    });
    expect(caso(r.payload, 'updateUser-con-sesion').observado).toEqual({
      status: 200, error_code: null, message: null, category: 'ok'
    });
    expect(caso(r.payload, 'updateUser-sin-sesion').observado).toEqual(expect.objectContaining({
      status: 400, error_code: null, message: 'Auth session missing!', category: 'error'
    }));
    expect(caso(r.payload, 'rate-limit-2').observado.error_code).toBe('invalid_credentials');

    expect(r.llamadas.filter((l) => l.metodo === 'signUp')).toHaveLength(0);
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(5);
    expect(r.llamadas.filter((l) => l.metodo === 'setSession')).toHaveLength(1);
    // 3 = cambio en updateUser-con-sesion + restauración inmediata + sin-sesión
    expect(r.llamadas.filter((l) => l.metodo === 'updateUser')).toHaveLength(3);
    // La cuenta TERMINA en la contraseña vigente (nunca en la temporal)
    expect(r.estado.cuentas.get(EMAIL).password).toBe(CONTRASENAS_SINTETICAS.actual);
    expect(r.limpiezaLlamadas).toBe(0);
    expect(r.llamadas.some((l) => l.metodo === 'signUp')).toBe(false);
    expect(verificarEvidencias({ json: r.serializado, md: r.md }, SECRETOS))
      .toEqual({ ok: true, hallazgos: [] });
  });

  it('Etapa B con cuenta aún pendiente de confirmar: email_not_confirmed y se detiene sin más peticiones', async () => {
    const r = await ejecutarEtapa('B', 'existente-pendiente');

    expect(caso(r.payload, 'signin-correcto').observado).toEqual(expect.objectContaining({
      status: 400, error_code: 'email_not_confirmed', category: 'error'
    }));
    for (const id of ['signin-incorrecto', 'signin-inexistente', 'updateUser-con-sesion', 'updateUser-sin-sesion', 'rate-limit-1', 'rate-limit-2']) {
      expect(caso(r.payload, id).observado.error_code).toBe('omitido');
    }
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(1);
    expect(r.llamadas.filter((l) => l.metodo === 'updateUser')).toHaveLength(0);
    expect(r.llamadas.filter((l) => l.metodo === 'signUp')).toHaveLength(0);
  });

  it('Etapa B con contraseña desviada por una corrida anterior: la auto-recupera y ejecuta todo', async () => {
    // El estado inicial tiene la cuenta en la TEMPORAL (como dejaba una
    // corrida vieja que no restauraba): el flujo debe restaurarla y seguir.
    const r = await ejecutarEtapa('B', 'existente-password-cambiada');

    expect(caso(r.payload, 'signin-correcto').observado).toEqual({
      status: 200, error_code: null, message: null, category: 'ok'
    });
    expect(caso(r.payload, 'updateUser-con-sesion').observado).toEqual({
      status: 200, error_code: null, message: null, category: 'ok'
    });
    expect(caso(r.payload, 'updateUser-sin-sesion').observado).toEqual(expect.objectContaining({
      status: 400, message: 'Auth session missing!', category: 'error'
    }));
    expect(caso(r.payload, 'rate-limit-2').observado.error_code).toBe('invalid_credentials');

    // 3 signins de signin-correcto (falla + temporal + final) + incorrecto +
    // inexistente + 2 rate-limit
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(7);
    expect(r.llamadas.filter((l) => l.metodo === 'setSession')).toHaveLength(1);
    // restauración previa + cambio + restauración inmediata + sin-sesión
    expect(r.llamadas.filter((l) => l.metodo === 'updateUser')).toHaveLength(4);
    // Y la cuenta TERMINA en la contraseña vigente (dos veces restaurada)
    expect(r.estado.cuentas.get(EMAIL).password).toBe(CONTRASENAS_SINTETICAS.actual);
    expect(verificarEvidencias({ json: r.serializado, md: r.md }, SECRETOS))
      .toEqual({ ok: true, hallazgos: [] });
  });

  it('Etapa B con HTTP 429 en rate-limit-1: conserva status 429 y omite rate-limit-2', async () => {
    const r = await ejecutarEtapa('B', 'existente-confirmada-429');

    expect(caso(r.payload, 'rate-limit-1').observado).toEqual(expect.objectContaining({
      status: 429, error_code: 'over_request_rate_limit', category: 'error'
    }));
    expect(caso(r.payload, 'rate-limit-2').observado.error_code).toBe('omitido');
    expect(r.llamadas.filter((l) => l.metodo === 'signInWithPassword')).toHaveLength(4);
  });

  it('rechaza una etapa no válida', async () => {
    await expect(ejecutarCapturaC1({
      etapa: 'C',
      auth: {},
      proyecto: 'Integration',
      email: EMAIL,
      contrasenas: CONTRASENAS_SINTETICAS,
      secretos: SECRETOS,
      guardarRegistroLimpieza: () => ''
    })).rejects.toThrow(/Etapa no válida/);
  });

  it('exige contrasenas resueltas por el caller (nunca constantes del repo)', async () => {
    await expect(ejecutarCapturaC1({
      etapa: 'B',
      auth: {},
      proyecto: 'Integration',
      email: EMAIL,
      secretos: SECRETOS
    })).rejects.toThrow(/Falta `contrasenas`/);

    // `nueva`/`incorrecta` iguales a `actual` serían inservibles (same_password
    // / signin-incorrecto que entra): se rechazan antes de tocar la red.
    await expect(ejecutarCapturaC1({
      etapa: 'B',
      auth: {},
      proyecto: 'Integration',
      email: EMAIL,
      contrasenas: { actual: 'igual', incorrecta: 'igual', nueva: 'igual' },
      secretos: SECRETOS
    })).rejects.toThrow(/distintas de `actual`/);
  });

  it('P8: lanza ErrorP8 si un mensaje contiene access_token (no escribiría evidencia)', async () => {
    const dir = nuevoDir();
    const authFalso = {
      async signUp() { return { data: null, error: { code: 'x', status: 400, message: 'fallo con access_token' } }; },
      async signInWithPassword() { return { data: null, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } }; },
      async setSession() { return { data: null, error: null }; },
      async updateUser() { return { data: null, error: { code: null, status: 400, message: 'Auth session missing!' } }; }
    };
    const guardarRegistroLimpieza = crearGuardadorRegistroLimpieza({
      ruta: join(dir, 'limpieza.json'),
      secretos: SECRETOS
    });

    await expect(ejecutarCapturaC1({
      etapa: 'A',
      auth: authFalso,
      proyecto: 'Integration',
      email: EMAIL,
      contrasenas: CONTRASENAS_SINTETICAS,
      secretos: SECRETOS,
      guardarRegistroLimpieza
    })).rejects.toBeInstanceOf(ErrorP8);
  });
});
