import type {
  CertificateData,
  PendingSyncType,
  SimulationData,
  SurveyAnswers
} from './storage.service';

/**
 * Idempotencia de sincronización (lado cliente).
 *
 * Supabase solo acepta inserciones con la clave publicable (GET responde 401),
 * por lo que la deduplicación no puede consultarse en el servidor sin cambiar
 * esquemas o políticas RLS. En su lugar se recuerdan localmente las
 * operaciones ya confirmadas con HTTP 2xx:
 *
 * - `id:<id de la cola>`: el elemento ya fue enviado con éxito; si vuelve a
 *   aparecer en la cola (reintento tras un corte entre el 201 y vaciar la
 *   cola) se omite en lugar de insertar una fila repetida.
 * - `fp:<tipo>:<huella>`: el mismo contenido del mismo usuario ya llegó al
 *   servidor; evita las filas duplicadas al volver a guardar una encuesta o
 *   un certificado idénticos.
 *
 * Las simulaciones quedan fuera de la deduplicación por contenido: se acordó
 * conservar cada una como historial. Sus reintentos de la cola sí se cubren
 * con el ID estable.
 *
 * El registro es de mejor esfuerzo: si la app muere entre el 201 y guardarlo,
 * el reintento puede repetir esa fila. Eliminar del todo ese riesgo exige una
 * clave de idempotencia del lado del servidor (futuro trabajo de
 * autenticación/esquema).
 */

/** Tipos cuyo reenvío del mismo contenido produce filas duplicadas. */
const DEDUPLICATE_TYPES: readonly PendingSyncType[] = ['survey', 'certificate'];

/** Operaciones confirmadas que se recuerdan; las más antiguas se descartan. */
export const SYNCED_OPS_MAX = 100;

type SyncPayload = SurveyAnswers | SimulationData | CertificateData;

/**
 * Serialización determinística: las claves se ordenan para que dos guardados
 * idénticos produzcan siempre el mismo texto, sin importar el orden en que
 * se construyeron los objetos.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }

  if (Array.isArray(value)) {
    return `[${value.map(entry => canonicalJson(entry)).join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  // Orden explícito por código UTF-16: idéntico al sort() por defecto, pero
  // determinista por regla y sin caer en localeCompare, cuyo orden varía con el
  // locale del dispositivo y rompería las huellas de contenido.
  const keys = Object.keys(record).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

/** FNV-1a de 32 bits; `seed` permite obtener pasadas independientes. */
function fnv1a(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Huella de 64 bits (dos pasadas FNV-1a) en hexadecimal de 16 dígitos. */
function digest(input: string): string {
  const first = fnv1a(input, 0x811c9dc5).toString(16).padStart(8, '0');
  const second = fnv1a(input, 0x9e3779b9).toString(16).padStart(8, '0');
  return `${first}${second}`;
}

/**
 * Huella estable del contenido que un usuario guardó. Dos guardados idénticos
 * de la misma persona generan la misma huella; otro usuario u otro contenido,
 * una distinta.
 */
export function contentFingerprint(
  type: PendingSyncType,
  userEmail: string,
  data: SyncPayload
): string {
  return `fp:${type}:${digest(`${userEmail}|${canonicalJson(data)}`)}`;
}

/** Entrada de registro para un elemento de la cola ya confirmado. */
export function queueOp(itemId: string): string {
  return `id:${itemId}`;
}

/**
 * Encuesta y certificado: reenviar el mismo contenido duplica filas en
 * Supabase. Las simulaciones no, porque cada una es historial.
 */
export function deduplicatesByContent(type: PendingSyncType): boolean {
  return DEDUPLICATE_TYPES.includes(type);
}
