/**
 * Mapa ÚNICO de respuestas de Supabase Auth → categorías de la máquina de
 * estados (diseño A1 v10, sección 5.7 / condición C1).
 *
 * Reglas del documento:
 *  - Los códigos de este archivo son HIPÓTESIS de trabajo hasta la captura
 *    empírica (etapa 1.9, `scripts/auth-probe-capture.mjs`). Ninguna máquina
 *    los da por buenos sin contrastarlos con la evidencia real.
 *  - Ante un código DESCONOCIDO la máquina cae en el estado conservador
 *    documentado (PENDIENTE / DESCONOCIDO / RECHAZADA según el flujo) y se
 *    registra el código crudo en el log técnico SIN datos sensibles.
 *  - Un error de red NUNCA se interpreta como respuesta del servidor: no
 *    permite concluir nada sobre la cuenta.
 *
 * Tras la captura C1, `auth-error-codes.md` (evidencia) es la fuente de verdad:
 * si lo observado difiere de las hipótesis de aquí, se ajusta ESTE archivo
 * (un solo lugar para corregir) antes de continuar.
 */

/** Categorías que las máquinas de estados (5.1 / 5.5) entienden. */
export type AuthErrorCategory =
  | 'cuenta-existente'
  | 'credenciales-invalidas'
  | 'rate-limit'
  | 'sin-red'
  | 'sin-respuesta'
  | 'desconocido';

/** Resultado de clasificar una falla de autenticación. */
export interface AuthErrorInfo {
  /** Categoría para la máquina de estados. */
  categoria: AuthErrorCategory;
  /** Código crudo observado (o 'sin-codigo'), solo para log técnico. */
  crudo: string;
  /** true mientras el código no esté confirmado por la evidencia C1. */
  hipotetico: boolean;
}

/**
 * Hipótesis de códigos GoTrue → categoría.
 * `confirmed` pasa a true en la etapa 1.9 solo para los que confirme la
 * evidencia; el resto sigue siendo hipótesis.
 */
const CODIGOS_HIPOTESIS: Record<string, { categoria: AuthErrorCategory; confirmed?: boolean }> = {
  // signIn con credenciales inválidas.
  invalid_credentials: { categoria: 'credenciales-invalidas' },
  // signUp de un email ya registrado.
  user_already_exists: { categoria: 'cuenta-existente' },
  email_exists: { categoria: 'cuenta-existente' },
  // Límite de peticiones por IP (sign-up 30/5 min en los defaults).
  rate_limit_exceeded: { categoria: 'rate-limit' }
};

/** Categorías que significan "el servidor respondió de forma explícita". */
const RESPUESTA_EXPLICITA: ReadonlySet<AuthErrorCategory> = new Set([
  'cuenta-existente',
  'credenciales-invalidas',
  'rate-limit'
]);

/**
 * Clasifica una falla ocurrida durante una operación de autenticación.
 *
 * Conservadurismo (C1 / U19):
 *  - Sin error o sin forma de leerlo → `sin-respuesta` (no se sabe nada).
 *  - Aviso de red (sin respuesta HTTP) → `sin-red` (no se sabe nada).
 *  - Código reconocido → su categoría (marcada `hipotetico` salvo confirmación).
 *  - Cualquier otra cosa → `desconocido` (estado conservador documentado).
 *
 * Nunca lanza; nunca infiere éxito; nunca eleva `desconocido` a una categoría
 * más específica de la que la evidencia justifique.
 */
export function classifyAuthError(error: unknown): AuthErrorInfo {
  if (error === null || error === undefined) {
    return { categoria: 'sin-respuesta', crudo: 'sin-error', hipotetico: false };
  }

  const mensaje = mensajeDe(error);
  const codigo = codigoDe(error);

  // Avisos de red: no hubo (o no se completó) una respuesta del servidor.
  if (esFallaDeRed(mensaje, codigo)) {
    return { categoria: 'sin-red', crudo: codigo ?? 'red', hipotetico: false };
  }

  if (codigo && CODIGOS_HIPOTESIS[codigo]) {
    const hipotesis = CODIGOS_HIPOTESIS[codigo];
    return {
      categoria: hipotesis.categoria,
      crudo: codigo,
      hipotetico: hipotesis.confirmed !== true
    };
  }

  // Código desconocido o ausente: estado conservador + crudo para el log.
  return { categoria: 'desconocido', crudo: codigo ?? mensaje ?? 'sin-codigo', hipotetico: true };
}

/** ¿La categoría corresponde a una respuesta explícita del servidor? */
export function esRespuestaExplicita(categoria: AuthErrorCategory): boolean {
  return RESPUESTA_EXPLICITA.has(categoria);
}

/** ¿La falla impide saber algo sobre la cuenta (red / sin respuesta)? */
export function noPermiteConcluir(categoria: AuthErrorCategory): boolean {
  return categoria === 'sin-red' || categoria === 'sin-respuesta';
}

function codigoDe(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidato = (error as { code?: unknown }).code;
  return typeof candidato === 'string' && candidato.length > 0 ? candidato : undefined;
}

function mensajeDe(error: unknown): string | undefined {
  if (typeof error === 'string') {
    return error;
  }
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidato = (error as { message?: unknown }).message;
  return typeof candidato === 'string' && candidato.length > 0 ? candidato : undefined;
}

/**
 * ¿Es un aviso de red (sin respuesta HTTP)?
 * supabase-js lanza `TypeError: Failed fetch` cuando falla la conexión;
 * también se reconocen los códigos de red del runtime.
 */
function esFallaDeRed(mensaje?: string, codigo?: string): boolean {
  const red = ['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'ERR_SOCKET_NOT_CONNECTED'];
  if (codigo && red.includes(codigo)) {
    return true;
  }
  if (!mensaje) {
    return false;
  }
  return /failed to fetch|fetch failed|networkerror|network request failed|load failed/i.test(mensaje);
}
