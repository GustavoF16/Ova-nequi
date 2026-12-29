import { inject, Injectable, InjectionToken } from '@angular/core';
import {
  classifyAuthError,
  noPermiteConcluir
} from './auth-error-codes';

/**
 * Autenticación remota con Supabase Auth — Fase 1 (diseño A1 v10, sección 5).
 *
 * Reglas vinculantes que este servicio respeta:
 *  - Nunca se infiere el resultado de una operación remota desde un error de
 *    red (5.5.3: `SIN_RESPUESTA` no permite concluir nada).
 *  - `probe()` verifica la IDENTIDAD de la cuenta, no solo la contraseña
 *    (5.5.3): `ACEPTADA_NO_ESPERADA` no concluye nada sobre nuestra cuenta.
 *  - `signUp` "ya existe" → `RESTRINGIDO` sin sobrescribir el perfil (5.1).
 *  - Código de error desconocido → estado conservador documentado (5.7/C1).
 *  - Solo las TRANSICIONES dependen de respuestas; el mapa único de códigos
 *    vive en `auth-error-codes.ts`.
 *
 * Este paso (1.1) define la máquina y sus transiciones. La persistencia de los
 * estados llega en 1.4 (`storage.service.ts`, condición C2) mediante el
 * adaptador `RemoteStateStore`.
 */

/** Estados de vinculación local → remota (5.1). */
export type VinculacionEstado =
  | 'SIN_VINCULAR'
  | 'PENDIENTE'
  | 'VINCULADA'
  | 'RESTRINGIDO';

/** Resultado de `probe()` con verificación de identidad (5.5.3). */
export type ProbeResultado =
  | 'ACEPTADA_VERIFICADA'
  | 'ACEPTADA_NO_ESPERADA'
  | 'RECHAZADA'
  | 'SIN_RESPUESTA';

/** Estados de `passwordRemoteState` (5.5.1). */
export type PasswordRemoteState = 'IDLE' | 'DESCONOCIDO' | 'LOCAL_PENDIENTE' | 'REQUIERE_PROMPT';

/** Estados del material de contraseña (5.5.2). Excluyentes. */
export type MaterialPasswordState = 'PERSISTIDO' | 'EN_MEMORIA' | 'PERDIDO';

/** Estado de vinculación persistible (5.1). */
export interface VinculacionRecord {
  estado: VinculacionEstado;
  /** UUID remoto (`auth.uid()`) guardado al vincular (R2). */
  remoteUserId?: string;
  email: string;
}

/** Resultado uniforme del gateway remoto. */
export interface AuthGatewayResult {
  ok: boolean;
  /** UUID devuelto por Supabase en operaciones con sesión. */
  userId?: string;
  /** Falla cruda (error de red o respuesta del servidor). */
  error?: unknown;
}

/**
 * Sesión remota vigente (5.3): el JWT de acceso y `auth.uid()` salen de la
 * MISMA sesión para que token y identidad nunca se mezclen.
 */
export interface AuthSession {
  /** UUID del usuario autenticado (`auth.uid()`). */
  userId: string;
  /** JWT de acceso para `Authorization: Bearer <JWT>`. */
  accessToken: string;
  /** Email de la sesión (lo usa la recuperación de contraseña). */
  email?: string | null;
}

/**
 * Adaptador sobre Supabase Auth. La implementación real (supabase-js) entra en
 * 1.2/1.3; las pruebas inyectan un doble falso.
 */
export interface AuthGateway {
  signUp(email: string, password: string): Promise<AuthGatewayResult>;
  signIn(email: string, password: string): Promise<AuthGatewayResult>;
  signOut(): Promise<AuthGatewayResult>;
  updateUserPassword(password: string): Promise<AuthGatewayResult>;
  /** A4: envía el correo de recuperación de contraseña (reset por email). */
  resetPasswordForEmail(email: string): Promise<AuthGatewayResult>;
  getSessionUserId(): Promise<string | null>;
  /** Sesión vigente para firmar escrituras (5.3); null sin sesión. */
  getSession(): Promise<AuthSession | null>;
}

/**
 * Persistencia de los estados decisorios (5.1/5.5.1/5.5.2).
 * Implementado en 1.4 sobre `StorageService`; las pruebas usan un doble.
 */
export interface RemoteStateStore {
  loadVinculacion(email: string): Promise<VinculacionRecord | null>;
  saveVinculacion(record: VinculacionRecord): Promise<void>;
  loadPasswordState(email: string): Promise<PasswordRemoteState>;
  savePasswordState(email: string, state: PasswordRemoteState): Promise<void>;
  loadMaterialState(email: string): Promise<MaterialPasswordState | null>;
  saveMaterialState(email: string, state: MaterialPasswordState | null): Promise<void>;
}

/** Token para inyectar el gateway (las pruebas lo sustituyen). */
export const AUTH_GATEWAY = new InjectionToken<AuthGateway>('AUTH_GATEWAY');
/** Token para inyectar el almacén de estados (1.4 lo implementa). */
export const REMOTE_STATE_STORE = new InjectionToken<RemoteStateStore>('REMOTE_STATE_STORE');
/** Token para el log técnico sin datos sensibles. */
export const AUTH_LOGGER = new InjectionToken<AuthLogger>('AUTH_LOGGER');

/** Log técnico sin datos sensibles (5.7/C1: nunca contraseñas ni tokens). */
export type AuthLogger = (evento: string, detalle: Record<string, unknown>) => void;

@Injectable({ providedIn: 'root' })
export class AuthRemoteService {
  private gateway: AuthGateway = inject(AUTH_GATEWAY);
  private store: RemoteStateStore | null = inject(REMOTE_STATE_STORE, { optional: true });
  private logger: AuthLogger = inject(AUTH_LOGGER, { optional: true }) ?? (() => undefined);

  // ------------------------------------------------------------------
  // 5.1 — Migración simplificada: estados de vinculación
  // ------------------------------------------------------------------

  /**
   * Vincula la cuenta con Supabase Auth en el login (5.1, flujo 3):
   *  signIn → OK = VINCULADA; falla → signUp SIN inferir del error de signIn;
   *  signUp "ya existe" = RESTRINGIDO (nunca sobrescribe); red/rate-limit =
   *  PENDIENTE.
   */
  async vincular(email: string, password: string): Promise<VinculacionEstado> {
    // 5.2: cambio de cuenta → signOut anterior antes del signIn nuevo.
    await this.cerrarSesionPreviaSiCambioDeCuenta(email);

    const intento = await this.gateway.signIn(email, password);

    if (intento.ok) {
      await this.persistirVinculacion({
        estado: 'VINCULADA',
        remoteUserId: intento.userId,
        email
      });
      return 'VINCULADA';
    }

    // Sin inferir nada del error de signIn: se intenta dar de alta (5.1).
    return this.altaCuenta(email, password);
  }

  /**
   * Registro de cuenta nueva (5.1): signUp best-effort con red.
   *  OK = VINCULADA; "ya existe" = RESTRINGIDO sin sobrescribir;
   *  red/rate-limit/desconocido = PENDIENTE.
   */
  async altaCuenta(email: string, password: string): Promise<VinculacionEstado> {
    const registro = await this.gateway.signUp(email, password);

    if (registro.ok) {
      await this.persistirVinculacion({
        estado: 'VINCULADA',
        remoteUserId: registro.userId,
        email
      });
      return 'VINCULADA';
    }

    const info = classifyAuthError(registro.error);

    if (info.categoria === 'cuenta-existente') {
      await this.restringir(email);
      return 'RESTRINGIDO';
    }

    if (noPermiteConcluir(info.categoria) || info.categoria === 'rate-limit') {
      // PENDIENTE: se reintenta en el próximo login con red (5.1).
      await this.marcarPendiente(email);
      return 'PENDIENTE';
    }

    // Código desconocido (C1): estado conservador documentado, jamás VINCULADA.
    this.logger('vinculacion-desconocida', { crudo: info.crudo, hipotetico: info.hipotetico });
    await this.marcarPendiente(email);
    return 'PENDIENTE';
  }

  /** RESTRINGIDO conserva lo ya guardado: nunca sobrescribe un vínculo (U2). */
  private async restringir(email: string): Promise<void> {
    const actual = await this.store?.loadVinculacion(email);
    if (actual?.estado === 'VINCULADA') {
      this.logger('restringido-ignorado', { motivo: 'ya-vinculada' });
      return;
    }
    await this.persistirVinculacion({ estado: 'RESTRINGIDO', email });
  }

  private async marcarPendiente(email: string): Promise<void> {
    const actual = await this.store?.loadVinculacion(email);
    if (actual?.estado === 'VINCULADA') {
      return;
    }
    await this.persistirVinculacion({ estado: 'PENDIENTE', email });
  }

  private async persistirVinculacion(record: VinculacionRecord): Promise<void> {
    await this.store?.saveVinculacion(record);
  }

  /**
   * 5.2 — «cambio de cuenta → signOut anterior antes del signIn nuevo».
   *  Solo se cierra si la sesión activa NO corresponde a la cuenta que se va a
   *  vincular (misma cuenta → se conserva y el signIn la refresca). Best-effort:
   *  un fallo aquí jamás bloquea ni altera el login.
   */
  private async cerrarSesionPreviaSiCambioDeCuenta(email: string): Promise<void> {
    try {
      const sesionActual = await this.gateway.getSessionUserId();
      if (!sesionActual) {
        return;
      }

      const vinculacion = await this.store?.loadVinculacion(email);
      if (vinculacion?.remoteUserId === sesionActual) {
        return;
      }

      await this.gateway.signOut();
      this.logger('sesion-anterior-cerrada', { motivo: 'cambio-de-cuenta' });
    } catch (error) {
      this.logger('signout-previo-omitido', {
        motivo: error instanceof Error ? error.message : String(error)
      });
    }
  }

  // ------------------------------------------------------------------
  // 5.5.3 — probe() con verificación de identidad
  // ------------------------------------------------------------------

  /**
   * Verifica la contraseña P contra Supabase Y la identidad de la cuenta.
   *
   *  ACEPTA P + UUID == esperado  → ACEPTADA_VERIFICADA (conclusión válida)
   *  ACEPTA P + UUID != esperado  → ACEPTADA_NO_ESPERADA (OTRA cuenta; sin
   *                                 conclusión sobre la nuestra)
   *  Rechazo explícito            → RECHAZADA (la vinculada existe y P no es
   *                                 la suya)
   *  Red/timeout/rate-limit/desconocido → SIN_RESPUESTA (no se sabe nada)
   *
   * Nunca lanza; nunca infiere desde un fallo de red.
   */
  async probe(email: string, password: string, uuidEsperado: string | null): Promise<ProbeResultado> {
    let intento = await this.gateway.signIn(email, password);

    if (intento.ok && !intento.userId) {
      // Sin UUID en la respuesta se consulta la sesión abierta por el signIn.
      intento = { ...intento, userId: (await this.gateway.getSessionUserId()) ?? undefined };
    }

    return evaluarProbeIntento(intento, uuidEsperado, this.logger);
  }

  // ------------------------------------------------------------------
  // 5.5.1 / 5.5.2 — estados de contraseña y material (persistencia en 1.4)
  // ------------------------------------------------------------------

  async loadPasswordState(email: string): Promise<PasswordRemoteState> {
    return (await this.store?.loadPasswordState(email)) ?? 'IDLE';
  }

  async savePasswordState(email: string, state: PasswordRemoteState): Promise<void> {
    await this.store?.savePasswordState(email, state);
  }

  async loadMaterialState(email: string): Promise<MaterialPasswordState | null> {
    return (await this.store?.loadMaterialState(email)) ?? null;
  }

  async saveMaterialState(email: string, state: MaterialPasswordState | null): Promise<void> {
    await this.store?.saveMaterialState(email, state);
  }

  /**
   * Cambio de contraseña remoto-primero (5.5.2, orden de escritura):
   *  1. updateUser → OK pasa al paso 4; TIMEOUT/red → DESCONOCIDO con el hash
   *     local intacto; error explícito → solo mensaje (nada cambia).
   *  2. El llamador deriva y persiste el material antes de escribir el hash
   *     definitivo (maximiza PERSISTIDO).
   */
  async cambiarPasswordRemoto(password: string): Promise<PasswordRemoteState> {
    const resultado = await this.gateway.updateUserPassword(password);
    return evaluarCambioPasswordRemoto(resultado, this.logger);
  }

  // ------------------------------------------------------------------
  // A4 — Recuperación de contraseña (reset por email)
  // ------------------------------------------------------------------

  /**
   * A4: solicita el correo de recuperación de contraseña a Supabase Auth.
   * La respuesta es neutra (no se revela si el correo está registrado).
   * Devuelve true si la solicitud se aceptó.
   */
  async solicitarRecuperacionPassword(email: string): Promise<boolean> {
    const resultado = await this.gateway.resetPasswordForEmail(email);

    if (resultado.ok) {
      return true;
    }

    const info = classifyAuthError(resultado.error);
    this.logger('recuperacion-error', {
      crudo: info.crudo,
      categoria: info.categoria,
      hipotetico: info.hipotetico
    });
    return false;
  }

  /** Sesión remota vigente (la usa la página de recuperación tras el enlace). */
  async sesionRemota(): Promise<AuthSession | null> {
    try {
      return await this.gateway.getSession();
    } catch {
      return null;
    }
  }

  /** Cierre de sesión remota best-effort (p. ej. tras restablecer la contraseña). */
  async cerrarSesionRemota(): Promise<void> {
    try {
      await this.gateway.signOut();
    } catch (error) {
      this.logger('signout-omitido', {
        motivo: error instanceof Error ? error.message : String(error)
      });
    }
  }

  /** ¿Se puede reintentar el material? Solo PERSISTIDO (5.5.2). */
  static reintentoAutomaticoPermitido(material: MaterialPasswordState | null): boolean {
    return material === 'PERSISTIDO';
  }

  /**
   * Transición del material al reiniciar (5.5.2):
   *  EN_MEMORIA no sobrevive al reinicio → PERDIDO (prompt obligatorio).
   */
  static materialTrasReinicio(material: MaterialPasswordState | null): MaterialPasswordState {
    return material === 'EN_MEMORIA' ? 'PERDIDO' : material ?? 'PERDIDO';
  }
}

/**
 * Tabla de decisión 5.5.3 (fila por fila). El llamador solo puede actuar
 * según `conclusion`/`accion`; ninguna fila permite inferir desde la red.
 */
export interface ProbeSituacion {
  /** ¿La contraseña P valida en el perfil LOCAL? */
  localConP: boolean;
  probe: ProbeResultado;
}

export interface ProbeDecision {
  /** false cuando no se concluyó nada sobre nuestra cuenta. */
  permiteConcluir: boolean;
  nuevoEstado: PasswordRemoteState;
  accion: 'idle' | 'prompt-nube' | 'prompt-cambio-aplicado' | 'contrasena-incorrecta'
    | 'sin-conclusion' | 'pedir-cuenta-correcta';
}

export function evaluarProbe(situacion: ProbeSituacion): ProbeDecision {
  const { localConP, probe } = situacion;

  if (probe === 'ACEPTADA_NO_ESPERADA') {
    return { permiteConcluir: false, nuevoEstado: 'DESCONOCIDO', accion: 'pedir-cuenta-correcta' };
  }

  if (probe === 'SIN_RESPUESTA') {
    return { permiteConcluir: false, nuevoEstado: 'DESCONOCIDO', accion: 'sin-conclusion' };
  }

  if (probe === 'ACEPTADA_VERIFICADA') {
    if (localConP) {
      return { permiteConcluir: true, nuevoEstado: 'IDLE', accion: 'idle' };
    }
    // El cambio SÍ se aplicó en la nube; hay que confirmar P con el usuario.
    return { permiteConcluir: true, nuevoEstado: 'REQUIERE_PROMPT', accion: 'prompt-cambio-aplicado' };
  }

  // RECHAZADA por la cuenta vinculada.
  if (localConP) {
    // Divergencia: local = P, nube ≠ P → pedir la que SÍ está en la nube.
    return { permiteConcluir: true, nuevoEstado: 'REQUIERE_PROMPT', accion: 'prompt-nube' };
  }
  return { permiteConcluir: true, nuevoEstado: 'DESCONOCIDO', accion: 'contrasena-incorrecta' };
}

/**
 * Transiciones de `probe()` sobre una respuesta ya obtenida (5.5.3).
 *
 * Función pura compartida: la usan `AuthRemoteService.probe()` y
 * `StorageService.changePassword()` (fase 1.4) sin duplicar la lógica de
 * transición — C1 exige un mapa único de decisiones.
 */
export function evaluarProbeIntento(
  intento: AuthGatewayResult,
  uuidEsperado: string | null,
  logger?: AuthLogger
): ProbeResultado {
  if (intento.ok) {
    const uuid = intento.userId ?? null;
    if (uuidEsperado && uuid && uuid === uuidEsperado) {
      return 'ACEPTADA_VERIFICADA';
    }
    if (uuidEsperado && uuid && uuid !== uuidEsperado) {
      logger?.('probe-cuenta-no-esperada', { coincide: false });
      return 'ACEPTADA_NO_ESPERADA';
    }
    // Sin UUID esperado no hay identidad que verificar: nada concluido.
    return 'ACEPTADA_NO_ESPERADA';
  }

  const info = classifyAuthError(intento.error);

  if (info.categoria === 'credenciales-invalidas') {
    return 'RECHAZADA';
  }
  if (noPermiteConcluir(info.categoria) || info.categoria === 'rate-limit') {
    return 'SIN_RESPUESTA';
  }

  // Respuesta explícita inesperada o código desconocido: sin conclusión.
  logger?.('probe-sin-conclusion', { crudo: info.crudo, hipotetico: info.hipotetico });
  return 'SIN_RESPUESTA';
}

/**
 * Transición del cambio remoto de contraseña (5.5.2): OK → `LOCAL_PENDIENTE`
 * (el llamador escribe después el material); red/sin respuesta → `DESCONOCIDO`
 * (jamás se infiere desde la red); error explícito del servidor → `IDLE`
 * (nada cambió en la nube ni en el dispositivo). Función pura compartida.
 */
export function evaluarCambioPasswordRemoto(
  resultado: AuthGatewayResult,
  logger?: AuthLogger
): PasswordRemoteState {
  if (resultado.ok) {
    return 'LOCAL_PENDIENTE';
  }

  const info = classifyAuthError(resultado.error);

  if (noPermiteConcluir(info.categoria)) {
    // Red / sin respuesta: NO se sabe si Supabase aplicó el cambio.
    logger?.('password-desc-conocido', { crudo: info.crudo, categoria: info.categoria });
    return 'DESCONOCIDO';
  }

  // Respuesta explícita del servidor (aunque el código sea desconocido):
  // la operación falló, así que nada cambió en ningún lado.
  if (info.categoria === 'desconocido') {
    logger?.('password-error-desconocido', { crudo: info.crudo, hipotetico: true });
  }
  return 'IDLE';
}
