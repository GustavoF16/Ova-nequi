// Simulación local integral de la captura C1 en DOS ETAPAS (Supabase Auth sintético).
//
// Uso: node scripts/simulate-auth-probe.mjs
//
// - NO usa red: se sustituye globalThis.fetch por una función que falla y se
//   cuenta su uso (debe ser 0).
// - NO usa credenciales reales ni crea usuarios en Supabase.
// - Escribe las evidencias SIMULADAS en un directorio temporal (fuera de
//   evidencias/), por lo que no sobrescribe ni elimina las evidencias reales.
// - Ejecuta el MISMO flujo que auth-probe-capture.mjs (scripts/lib/auth-probe-flow.mjs)
//   en sus dos etapas:
//     ETAPA A (registro): solo signUp (y signUp repetidos solo si queda utilizable)
//     ETAPA B (autenticación): sin signUp; signin-correcto verifica la sesión
//   y comprueba P1–P8, estructura JSON, Markdown, registro de limpieza, casos
//   omitidos, HTTP 400/422/429 y ausencia de escrituras remotas.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUENTAS_E2E } from './lib/auth-probe-guards.mjs';
import { TIPO_SECRETO, verificarEvidencias, sanitizarObjeto } from './lib/auth-sanitize.mjs';
import {
  CONTRASENAS_SINTETICAS,
  crearGuardadorRegistroLimpieza,
  ejecutarCapturaC1
} from './lib/auth-probe-flow.mjs';
import { FakeSupabaseAuth, crearEstadoSimulado } from './lib/auth-probe-fakes.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const evidenciasReales = join(repoRoot, 'evidencias');
const EMAIL = CUENTAS_E2E.Integration;
const ANON_KEY_SINTETICA = 'sb_publishable_SIMULADA_aaaaaaaaaaaaaaaaaaaaaaaa';

const SECRETOS = [
  { valor: CONTRASENAS_SINTETICAS.actual, tipo: TIPO_SECRETO.PASSWORD },
  { valor: CONTRASENAS_SINTETICAS.incorrecta, tipo: TIPO_SECRETO.PASSWORD },
  { valor: CONTRASENAS_SINTETICAS.nueva, tipo: TIPO_SECRETO.PASSWORD },
  { valor: ANON_KEY_SINTETICA, tipo: TIPO_SECRETO.CLAVE_SUPABASE }
];

const ORDEN_CASOS = [
  'signup-nuevo',
  'signup-existente',
  'signin-correcto',
  'signin-incorrecto',
  'signin-inexistente',
  'updateUser-con-sesion',
  'updateUser-sin-sesion',
  'idempotencia-signup',
  'rate-limit-1',
  'rate-limit-2'
];

const ok = (status, code) => ({ status, error_code: code, category: status === 200 ? 'ok' : 'error' });
const omitido = { status: null, error_code: 'omitido', category: 'precondicion' };
const precondicion = { status: 400, error_code: 'no-session', category: 'precondicion' };

/** Escenarios sintéticos de las dos etapas (10 casos del catálogo por escenario). */
const ESCENARIOS = [
  {
    id: 'EA1-etapa-A-nueva-confirm-email-ON',
    etapa: 'A',
    titulo: 'Etapa A — cuenta nueva con Confirm email ON (config real): solo signUp, resto omitido',
    tipo: 'nueva-pendiente',
    registroInicial: {
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    },
    casos: {
      'signup-nuevo': ok(200, null),
      'signup-existente': omitido,
      'signin-correcto': omitido,
      'signin-incorrecto': omitido,
      'signin-inexistente': omitido,
      'updateUser-con-sesion': omitido,
      'updateUser-sin-sesion': omitido,
      'idempotencia-signup': omitido,
      'rate-limit-1': omitido,
      'rate-limit-2': omitido
    },
    llamadas: { signUp: 1, signInWithPassword: 0, setSession: 0, updateUser: 0 },
    limpiezaEstado: 'pendiente-limpieza'
  },
  {
    id: 'EA2-etapa-A-nueva-confirm-email-OFF',
    etapa: 'A',
    titulo: 'Etapa A — cuenta nueva con Confirm email OFF: signUp nuevo + signUp existente/idempotencia',
    tipo: 'nueva-con-sesion',
    registroInicial: {
      aceptada: true, cuentaExistente: false, usuarioCreado: true,
      correoConfirmado: true, sesionDisponible: true, utilizable: true
    },
    casos: {
      'signup-nuevo': ok(200, null),
      'signup-existente': ok(422, 'user_already_exists'),
      'signin-correcto': omitido,
      'signin-incorrecto': omitido,
      'signin-inexistente': omitido,
      'updateUser-con-sesion': omitido,
      'updateUser-sin-sesion': omitido,
      'idempotencia-signup': ok(422, 'user_already_exists'),
      'rate-limit-1': omitido,
      'rate-limit-2': omitido
    },
    llamadas: { signUp: 3, signInWithPassword: 0, setSession: 0, updateUser: 0 },
    limpiezaEstado: 'pendiente-limpieza'
  },
  {
    id: 'EA3-etapa-A-existente',
    etapa: 'A',
    titulo: 'Etapa A — cuenta existente (confirmación OFF): user_already_exists y sin signUp repetidos',
    tipo: 'existente-password-cambiada',
    registroInicial: {
      aceptada: false, cuentaExistente: true, usuarioCreado: false,
      correoConfirmado: false, sesionDisponible: false, utilizable: false
    },
    casos: {
      'signup-nuevo': ok(422, 'user_already_exists'),
      'signup-existente': omitido,
      'signin-correcto': omitido,
      'signin-incorrecto': omitido,
      'signin-inexistente': omitido,
      'updateUser-con-sesion': omitido,
      'updateUser-sin-sesion': omitido,
      'idempotencia-signup': omitido,
      'rate-limit-1': omitido,
      'rate-limit-2': omitido
    },
    llamadas: { signUp: 1, signInWithPassword: 0, setSession: 0, updateUser: 0 },
    limpiezaEstado: 'revisar-manualmente'
  },
  {
    id: 'EB1-etapa-B-cuenta-confirmada',
    etapa: 'B',
    titulo: 'Etapa B — cuenta confirmada: los 6 escenarios de autenticación, sin signUp',
    tipo: 'existente-confirmada',
    registroInicial: null,
    casos: {
      'signup-nuevo': omitido,
      'signup-existente': omitido,
      'signin-correcto': ok(200, null),
      'signin-incorrecto': ok(400, 'invalid_credentials'),
      'signin-inexistente': ok(400, 'invalid_credentials'),
      'updateUser-con-sesion': ok(200, null),
      'updateUser-sin-sesion': ok(400, null),
      'idempotencia-signup': omitido,
      'rate-limit-1': ok(400, 'invalid_credentials'),
      'rate-limit-2': ok(400, 'invalid_credentials')
    },
    llamadas: { signUp: 0, signInWithPassword: 5, setSession: 1, updateUser: 3 },
    limpiezaEstado: null
  },
  {
    id: 'EB2-etapa-B-pendiente-de-confirmar',
    etapa: 'B',
    titulo: 'Etapa B — cuenta aún pendiente de confirmar: signin-correcto email_not_confirmed y se detiene',
    tipo: 'existente-pendiente',
    registroInicial: null,
    casos: {
      'signup-nuevo': omitido,
      'signup-existente': omitido,
      'signin-correcto': ok(400, 'email_not_confirmed'),
      'signin-incorrecto': omitido,
      'signin-inexistente': omitido,
      'updateUser-con-sesion': omitido,
      'updateUser-sin-sesion': omitido,
      'idempotencia-signup': omitido,
      'rate-limit-1': omitido,
      'rate-limit-2': omitido
    },
    llamadas: { signUp: 0, signInWithPassword: 1, setSession: 0, updateUser: 0 },
    limpiezaEstado: null
  },
  {
    id: 'EB3-etapa-B-contrasena-desviada',
    etapa: 'B',
    titulo: 'Etapa B — cuenta con contraseña desviada por una corrida anterior: auto-recuperación y corrida completa',
    tipo: 'existente-password-cambiada',
    registroInicial: null,
    casos: {
      'signup-nuevo': omitido,
      'signup-existente': omitido,
      'signin-correcto': ok(200, null),
      'signin-incorrecto': ok(400, 'invalid_credentials'),
      'signin-inexistente': ok(400, 'invalid_credentials'),
      'updateUser-con-sesion': ok(200, null),
      'updateUser-sin-sesion': ok(400, null),
      'idempotencia-signup': omitido,
      'rate-limit-1': ok(400, 'invalid_credentials'),
      'rate-limit-2': ok(400, 'invalid_credentials')
    },
    // 3 signins de signin-correcto (falla + temporal + final) + 4 restantes;
    // updateUser: restauración previa + cambio + restauración inmediata + sin-sesión
    llamadas: { signUp: 0, signInWithPassword: 7, setSession: 1, updateUser: 4 },
    limpiezaEstado: null
  },
  {
    id: 'EB4-etapa-B-http-429',
    etapa: 'B',
    titulo: 'Etapa B — cuenta confirmada con HTTP 429 en rate-limit-1: se omite rate-limit-2',
    tipo: 'existente-confirmada-429',
    registroInicial: null,
    casos: {
      'signup-nuevo': omitido,
      'signup-existente': omitido,
      'signin-correcto': ok(200, null),
      'signin-incorrecto': ok(400, 'invalid_credentials'),
      'signin-inexistente': ok(400, 'invalid_credentials'),
      'updateUser-con-sesion': ok(200, null),
      'updateUser-sin-sesion': ok(400, null),
      'idempotencia-signup': omitido,
      'rate-limit-1': ok(429, 'over_request_rate_limit'),
      'rate-limit-2': omitido
    },
    llamadas: { signUp: 0, signInWithPassword: 4, setSession: 1, updateUser: 3 },
    limpiezaEstado: null
  }
];

function huellaDirectorio(dir) {
  const salida = {};
  const recorrer = (actual) => {
    for (const nombre of readdirSync(actual)) {
      const ruta = join(actual, nombre);
      const st = statSync(ruta);
      if (st.isDirectory()) {
        recorrer(ruta);
      } else {
        const hash = createHash('sha256').update(readFileSync(ruta)).digest('hex');
        salida[ruta.slice(dir.length + 1).replace(/\\/g, '/')] = `${st.size}:${hash}`;
      }
    }
  };
  if (existsSync(dir)) {
    recorrer(dir);
  }
  return salida;
}

const problemas = [];
const errores = (escenario, mensaje) => {
  problemas.push(`[${escenario}] ${mensaje}`);
};

function verificarEscenario(escenario, resultado) {
  const { payload, serializado, md, limpieza, limpiezaLlamadas } = resultado;
  const etiqueta = escenario.id;

  // 0. Etapa
  if (payload.etapa !== escenario.etapa) {
    errores(etiqueta, `etapa ${payload.etapa} ≠ esperada ${escenario.etapa}`);
  }

  // 1. Catálogo completo de 10 casos en orden
  const nombres = payload.casos.map((c) => c.caso);
  if (JSON.stringify(nombres) !== JSON.stringify(ORDEN_CASOS)) {
    errores(etiqueta, `orden/lista de casos inesperado: ${nombres.join(', ')}`);
  }

  // 2. Cada caso: observado PLANO y solo campos P2 + valores esperados
  for (const caso of payload.casos) {
    const claves = Object.keys(caso.observado ?? {}).sort();
    if (JSON.stringify(claves) !== JSON.stringify(['category', 'error_code', 'message', 'status'])) {
      errores(etiqueta, `${caso.caso}: claves de observado inesperadas: ${claves.join(',')}`);
    }
    if (caso.observado && Object.prototype.hasOwnProperty.call(caso.observado, 'observado')) {
      errores(etiqueta, `${caso.caso}: anidamiento observado.observado detectado`);
    }
    if (Object.prototype.hasOwnProperty.call(caso, 'campos')) {
      errores(etiqueta, `${caso.caso}: objeto 'campos' duplicado presente`);
    }

    const esperado = escenario.casos[caso.caso];
    const observado = caso.observado ?? {};
    if (observado.status !== esperado.status) {
      errores(etiqueta, `${caso.caso}: status ${observado.status} ≠ esperado ${esperado.status}`);
    }
    if (observado.error_code !== esperado.error_code) {
      errores(etiqueta, `${caso.caso}: error_code ${observado.error_code} ≠ esperado ${esperado.error_code}`);
    }
    if (observado.category !== esperado.category) {
      errores(etiqueta, `${caso.caso}: category ${observado.category} ≠ esperada ${esperado.category}`);
    }
  }

  // 3. Clasificación del registro inicial (solo Etapa A)
  if (escenario.etapa === 'A') {
    if (JSON.stringify(payload.registroInicial) !== JSON.stringify(escenario.registroInicial)) {
      errores(etiqueta, `registroInicial ${JSON.stringify(payload.registroInicial)} ≠ esperado ${JSON.stringify(escenario.registroInicial)}`);
    }
    const entrada = limpieza?.cuentas?.find((c) => c.email === EMAIL);
    if (!entrada) {
      errores(etiqueta, 'registro de limpieza sin la cuenta E2E');
    } else if (entrada.estado !== escenario.limpiezaEstado) {
      errores(etiqueta, `registro de limpieza estado ${entrada.estado} ≠ esperado ${escenario.limpiezaEstado}`);
    }
    if (limpiezaLlamadas !== 2) {
      errores(etiqueta, `llamadas al registro de limpieza ${limpiezaLlamadas} ≠ 2 (alta previa + resultado)`);
    }
  } else {
    if (payload.registroInicial !== undefined) {
      errores(etiqueta, 'Etapa B no debe tener registroInicial');
    }
    if (limpiezaLlamadas !== 0) {
      errores(etiqueta, `Etapa B no debe escribir el registro de limpieza (llamadas: ${limpiezaLlamadas})`);
    }
    if (md.includes('Registro inicial:')) {
      errores(etiqueta, 'Etapa B no debe mostrar línea de Registro inicial');
    }
  }

  // 4. Markdown: etiqueta de etapa + una fila por caso con los valores reales
  if (!md.includes(`Etapa: ${escenario.etapa}`)) {
    errores(etiqueta, 'Markdown sin línea de etapa');
  }
  if (!md.includes('| Caso | Status | error_code | Categoría |')) {
    errores(etiqueta, 'Markdown sin cabecera de tabla');
  }
  for (const caso of payload.casos) {
    const o = caso.observado;
    const fila = `| ${caso.caso} | ${o.status ?? ''} | ${o.error_code ?? ''} | ${o.category ?? ''} |`;
    if (!md.includes(fila)) {
      errores(etiqueta, `Markdown: falta la fila «${fila}»`);
    }
  }
  if (payload.registroInicial) {
    const registro = payload.registroInicial;
    const lineaRegistro = `Registro inicial: aceptada=${registro.aceptada} cuentaExistente=${registro.cuentaExistente} ` +
      `usuarioCreado=${registro.usuarioCreado} correoConfirmado=${registro.correoConfirmado} ` +
      `sesionDisponible=${registro.sesionDisponible} utilizable=${registro.utilizable}`;
    if (!md.includes(lineaRegistro)) {
      errores(etiqueta, 'Markdown: falta la línea de registro inicial');
    }
  }

  // 5. P8 sobre JSON, Markdown y registro de limpieza
  const evidenciasP8 = { json: serializado, md };
  if (limpieza) {
    evidenciasP8.limpieza = JSON.stringify(limpieza);
  }
  const verificacion = verificarEvidencias(evidenciasP8, SECRETOS);
  if (!verificacion.ok) {
    errores(etiqueta, `P8 detectó secretos: ${verificacion.hallazgos.join('; ')}`);
  }
  for (const secreto of SECRETOS) {
    if (serializado.includes(secreto.valor)) errores(etiqueta, 'JSON contiene un secreto en claro');
    if (md.includes(secreto.valor)) errores(etiqueta, 'Markdown contiene un secreto en claro');
  }
  if (/eyJ/.test(serializado) || /eyJ/.test(md)) {
    errores(etiqueta, 'se detectó patrón eyJ en evidencia');
  }
  if (/refresh_token|access_token/i.test(serializado) || /refresh_token|access_token/i.test(md)) {
    errores(etiqueta, 'se detectó refresh_token/access_token en evidencia');
  }

  // 6. Llamadas sintéticas (sin red)
  for (const [metodo, esperado] of Object.entries(escenario.llamadas)) {
    const real = resultado.llamadas.filter((l) => l.metodo === metodo).length;
    if (real !== esperado) {
      errores(etiqueta, `llamadas ${metodo}: ${real} ≠ esperado ${esperado}`);
    }
  }
  const metodosPermitidos = ['signUp', 'signInWithPassword', 'setSession', 'updateUser'];
  for (const llamada of resultado.llamadas) {
    if (!metodosPermitidos.includes(llamada.metodo)) {
      errores(etiqueta, `llamada inesperada: ${llamada.metodo}`);
    }
  }
}

async function ejecutarEscenario(escenario, dirBase) {
  const dir = join(dirBase, escenario.id);
  mkdirSync(dir, { recursive: true });

  const estado = crearEstadoSimulado({ email: EMAIL, tipo: escenario.tipo });
  const llamadas = [];
  const auth = new FakeSupabaseAuth(estado, llamadas);

  const rutaLimpieza = join(dir, 'e2e-auth-users-pending-cleanup.json');
  const guardadorReal = crearGuardadorRegistroLimpieza({ ruta: rutaLimpieza, secretos: SECRETOS });
  let limpiezaLlamadas = 0;

  const guardarRegistroLimpieza = escenario.etapa === 'A'
    ? (email, resultado) => {
        limpiezaLlamadas += 1;
        return guardadorReal(email, resultado);
      }
    : () => {
        limpiezaLlamadas += 1;
        throw new Error('La Etapa B no debe escribir el registro de limpieza');
      };

  const resultado = await ejecutarCapturaC1({
    etapa: escenario.etapa,
    auth,
    crearClienteAuth: () => new FakeSupabaseAuth(estado, llamadas),
    proyecto: 'Integration',
    email: EMAIL,
    contrasenas: CONTRASENAS_SINTETICAS,
    secretos: SECRETOS,
    guardarRegistroLimpieza,
    onLog: () => {},
    ahora: () => 1735300000000
  });

  const jsonPath = join(dir, `auth-responses-integration-etapa-${escenario.etapa.toLowerCase()}.json`);
  const mdPath = join(dir, `auth-error-codes-etapa-${escenario.etapa.toLowerCase()}.md`);
  writeFileSync(jsonPath, resultado.serializado);
  writeFileSync(mdPath, resultado.md);

  const limpieza = existsSync(rutaLimpieza) ? JSON.parse(readFileSync(rutaLimpieza, 'utf8')) : null;

  return {
    ...resultado,
    dir,
    jsonPath,
    mdPath,
    rutaLimpieza,
    llamadas,
    estado,
    limpieza,
    limpiezaLlamadas
  };
}

async function main() {
  console.log('=== SIMULACIÓN LOCAL C1 EN DOS ETAPAS — Supabase Auth sintético (sin red) ===\n');

  // Bloqueo de red: cualquier intento de fetch falla y queda contado.
  const fetchOriginal = globalThis.fetch;
  let fetchLlamadas = 0;
  globalThis.fetch = () => {
    fetchLlamadas += 1;
    throw new Error('RED PROHIBIDA en la simulación local de C1');
  };

  const huellaAntes = huellaDirectorio(evidenciasReales);
  const dirBase = mkdtempSync(join(tmpdir(), 'ova-nequi-c1-simulacion-'));
  console.log(`Directorio temporal de evidencias simuladas: ${dirBase}\n`);

  const resultados = [];
  try {
    for (const escenario of ESCENARIOS) {
      const resultado = await ejecutarEscenario(escenario, dirBase);
      verificarEscenario(escenario, resultado);
      resultados.push({ escenario, resultado });
    }
  } finally {
    globalThis.fetch = fetchOriginal;
  }

  // P8 de redacción extremo a extremo: un mensaje con clave anónima y JWT
  // debe quedar redactado antes de escribirse.
  const mensajeSintetico = `error con ${ANON_KEY_SINTETICA} y eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firma`;
  const redactado = sanitizarObjeto({ message: mensajeSintetico }, SECRETOS);
  const p8RedaccionOk = !redactado.message.includes(ANON_KEY_SINTETICA) &&
    !redactado.message.includes('eyJ') &&
    redactado.message.includes('[REDACTED]');
  if (!p8RedaccionOk) {
    problemas.push('[P8] la redacción no eliminó clave anon/JWT del mensaje');
  }

  // Las evidencias reales no deben haber cambiado.
  const huellaDespues = huellaDirectorio(evidenciasReales);
  const evidenciasIntactas = JSON.stringify(huellaAntes) === JSON.stringify(huellaDespues);
  if (!evidenciasIntactas) {
    problemas.push('[evidencias] los archivos de evidencias/ cambiaron durante la simulación');
  }

  if (fetchLlamadas !== 0) {
    problemas.push(`[red] se intentó usar fetch ${fetchLlamadas} vez/veces`);
  }

  console.log('--- Escenarios ejecutados (catálogo de 10 casos por escenario) ---');
  for (const { escenario, resultado } of resultados) {
    console.log(`\n[${escenario.id}] ${escenario.titulo}`);
    console.log(`  Etapa: ${escenario.etapa} | Directorio: ${resultado.dir}`);
    if (resultado.payload.registroInicial) {
      console.log(`  registroInicial: ${JSON.stringify(resultado.payload.registroInicial)}`);
    }
    if (resultado.limpieza) {
      console.log(`  limpieza: ${resultado.limpieza.cuentas.map((c) => `${c.email} → ${c.estado}`).join(', ')}`);
    }
    console.log('  casos:');
    for (const caso of resultado.payload.casos) {
      const o = caso.observado;
      console.log(`    - ${caso.caso}: status=${o.status ?? '(omitido)'} error_code=${o.error_code ?? '(ninguno)'} category=${o.category}`);
    }
    console.log(`  llamadas sintéticas: ${JSON.stringify(resultado.llamadas.reduce((acc, l) => ({ ...acc, [l.metodo]: (acc[l.metodo] ?? 0) + 1 }), {}))}`);
  }

  console.log('\n--- Verificaciones transversales ---');
  console.log(`- fetch llamadas (debe ser 0): ${fetchLlamadas}`);
  console.log(`- P8 redacción (clave anon/JWT → [REDACTED]): ${p8RedaccionOk ? 'OK' : 'FALLO'}`);
  console.log(`- Evidencias reales en evidencias/ intactas: ${evidenciasIntactas ? 'OK' : 'FALLO'}`);
  console.log(`- Escenarios: ${resultados.length} × 10 casos = ${resultados.length * 10} casos verificados`);

  if (problemas.length > 0) {
    console.error('\nPROBLEMAS DETECTADOS:');
    for (const p of problemas) console.error(`  - ${p}`);
    process.exitCode = 1;
    return;
  }

  console.log('\nSIMULACIÓN C1 (ETAPAS A/B): OK — estructura JSON, Markdown, limpieza, omisiones, 400/422/429, P1–P8, sin red');
}

main().catch((error) => {
  console.error('Error fatal en la simulación:', error?.message ?? error);
  process.exit(1);
});
