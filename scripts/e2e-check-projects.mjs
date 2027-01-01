// Paso 0 — disponibilidad de cada proyecto Supabase (K1–K5, K2 en 5 pasos +
// evidencia combinada P2, contraste P1).
//
// Uso:
//   node scripts/e2e-check-projects.mjs                 # los 3 proyectos
//   node scripts/e2e-check-projects.mjs --project main  # uno solo
//
// Solo hace GET con apikey (lectura). No crea datos. Escribe evidencia
// sanitizada en evidencias/check-projects-<timestamp>.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  identificarTipoClave,
  decodificarJwtPayload,
  extraerClaims,
  refCoincide,
  expVigente,
  validarCombinado,
  clasificarError,
  DECLARACION_LIMITE
} from './lib/k-checks.mjs';
import { verificarSinSecretos } from './lib/auth-sanitize.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const environments = JSON.parse(readFileSync(join(repoRoot, 'supabase', 'environments.json'), 'utf8'));

const args = process.argv.slice(2);
const projectArg = args.includes('--project') ? args[args.indexOf('--project') + 1] : null;
const projects = projectArg ? [projectArg] : Object.keys(environments);

const TIMEOUT_MS = 10000;

async function fetchWithTimeout(url, apiKey, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { apikey: apiKey },
      signal: controller.signal
    });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch { body = text; }
    return { ok: true, status: res.status, body, networkError: null };
  } catch (error) {
    return { ok: false, status: null, body: null, networkError: error };
  } finally {
    clearTimeout(timer);
  }
}

function refDeUrl(url) {
  try {
    const host = new URL(url).hostname; // xxx.supabase.co
    return host.split('.')[0];
  } catch {
    return null;
  }
}

async function checkProject(name) {
  const env = environments[name];
  const url = env.url.replace(/\/$/, '');
  const apiKey = env.anonKey;
  const refEsperado = refDeUrl(env.url);

  // K1/K3/K4: peticiones reales (solo GET, solo lectura).
  const health = await fetchWithTimeout(`${url}/auth/v1/health`, apiKey);
  const settings = await fetchWithTimeout(`${url}/auth/v1/settings`, apiKey);
  const rest = await fetchWithTimeout(`${url}/rest/v1/`, apiKey);

  const tipoInfo = identificarTipoClave(apiKey);
  const claims = extraerClaims(apiKey);
  const refCheck = refCoincide(apiKey, refEsperado);
  const expCheck = expVigente(apiKey);

  // Aceptación por endpoints (PASO 4): el servidor acepta la clave en ese contexto.
  const aceptado = health.status === 200 || settings.status === 200;
  const status401 = [health.status, settings.status, rest.status].includes(401);

  const combinado = validarCombinado({
    refEsperado,
    tipoClave: tipoInfo.tipo,
    respuestasServidor: { aceptado, status401 },
    configEsperada: { coincidente: true }
  });

  const k1 = health.networkError === null; // llegó respuesta HTTP
  const k3 = health.status === 200;
  const k4a = rest.networkError === null;
  const k4b = settings.status === 200;

  // K5: clasificación de las observaciones.
  const clasificaciones = {
    health: clasificarError({ status: health.status, body: health.body, keyType: tipoInfo.tipo, combinadoCoherente: combinado.ok, endpoint: 'health' }),
    settings: clasificarError({ status: settings.status, body: settings.body, keyType: tipoInfo.tipo, combinadoCoherente: combinado.ok, endpoint: 'health' }),
    rest: clasificarError({ status: rest.status, body: rest.body, keyType: tipoInfo.tipo, combinadoCoherente: combinado.ok, endpoint: 'rest' })
  };

  const resultado = {
    proyecto: name,
    url: env.url,
    namespace: env.namespace,
    K1_responde: k1,
    K2: {
      paso1_tipo: tipoInfo.tipo,
      paso1_decodificable: tipoInfo.decodificable,
      paso2_claims: claims,
      paso2_ref: refCheck,
      paso2_exp: expCheck,
      paso3_nota: tipoInfo.tipo === 'publishable' || tipoInfo.tipo === 'unknown'
        ? 'No se decodifica; solo se registra el tipo (O5).'
        : 'JWT legacy: claims disponibles arriba.',
      paso4_aceptacion: {
        health: { status: health.status, networkError: health.networkError?.message ?? null },
        settings: { status: settings.status, networkError: settings.networkError?.message ?? null },
        rest: { status: rest.status, networkError: rest.networkError?.message ?? null },
        aceptado
      },
      paso5_declaracion_limite: DECLARACION_LIMITE,
      evidencia_combinada: {
        a_url_ref_esperado: refEsperado,
        b_tipo_clave: tipoInfo.tipo,
        c_respuestas_servidor: { aceptado, status401 },
        d_config_esperada_coincidente: true,
        ok: combinado.ok,
        incoherencias: combinado.incoherencias
      }
    },
    K3_auth_disponible: k3,
    K4a_rest_llega: k4a,
    K4b_settings_200: k4b,
    K5_clasificacion: clasificaciones,
    disponible: k1 && k3 && k4a && combinado.ok
  };

  return resultado;
}

async function main() {
  console.log('=== Paso 0 — Disponibilidad de proyectos (K1–K5) ===');
  const resultados = [];
  for (const name of projects) {
    console.log(`\n--- ${name} ---`);
    const r = await checkProject(name);
    resultados.push(r);
    console.log(`K1 responde: ${r.K1_responde}`);
    console.log(`K2 tipo: ${r.K2.paso1_tipo} | combinado OK: ${r.K2.evidencia_combinada.ok}`);
    console.log(`K3 Auth disponible: ${r.K3_auth_disponible}`);
    console.log(`K4a REST llega: ${r.K4a_rest_llega} | K4b settings 200: ${r.K4b_settings_200}`);
    console.log(`K5: ${JSON.stringify(r.K5_clasificacion)}`);
    console.log(`DISPONIBLE: ${r.disponible ? 'SI' : 'NO'}`);
  }

  const evidenciasDir = join(repoRoot, 'evidencias');
  mkdirSync(evidenciasDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = join(evidenciasDir, `check-projects-${stamp}.json`);
  const payload = { fecha: new Date().toISOString(), resultados };
  const serializado = JSON.stringify(payload, null, 2);

  // P8: verificación final sin secretos.
  const verificacion = verificarSinSecretos(serializado, {});
  if (!verificacion.ok) {
    console.error('P8 FALLÓ: la evidencia contiene secretos:', verificacion.hallazgos);
    process.exit(2);
  }

  writeFileSync(outPath, serializado);
  console.log(`\nEvidencia escrita: ${outPath}`);

  const algunoNoDisponible = resultados.some((r) => !r.disponible);
  if (algunoNoDisponible) {
    console.log('\nADVERTENCIA: al menos un proyecto NO está disponible. Revisar K5 antes de continuar.');
    process.exitCode = 1;
  } else {
    console.log('\nTodos los proyectos disponibles (K1–K5 OK).');
  }
}

main().catch((error) => {
  console.error('Error fatal:', error?.message ?? error);
  process.exit(1);
});
