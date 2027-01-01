import { DestroyRef, Injectable, inject } from '@angular/core';
import { BehaviorSubject, Subject, firstValueFrom } from 'rxjs';
import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { DatabaseService } from './database.service';
import { NetworkService } from './network.service';
import { ApiService } from './api.service';
import { LoggingService } from './logging.service';
import { storageKey } from './storage-keys';
import { isStrongPassword } from '../utils/password';
import {
  SYNCED_OPS_MAX,
  contentFingerprint,
  deduplicatesByContent,
  queueOp
} from './sync-idempotency';
import {
  AUTH_GATEWAY,
  AuthGateway,
  AuthLogger,
  AuthRemoteService,
  MaterialPasswordState,
  PasswordRemoteState,
  RemoteStateStore,
  VinculacionEstado,
  VinculacionRecord,
  evaluarCambioPasswordRemoto,
  evaluarProbe,
  evaluarProbeIntento
} from './auth-remote.service';

/** Cada cuánto se reintenta enviar la cola si sigue habiendo pendientes. */
const PENDING_SYNC_RETRY_MS = 60_000;

export interface AppSettings {
  modoOscuro: boolean;
  tamanoTexto: 'pequeno' | 'medio' | 'grande';
}

export interface SurveyAnswers {
  respuesta1: string;
  respuesta2: string;
}

export interface SendMoneyLessonAnswers {
  pregunta1: string;
  pregunta2: string;
  pregunta3: string;
}

export interface SendMoneyLessonRecord extends SendMoneyLessonAnswers {
  score: number;
  completed: boolean;
  savedAt: string;
}

export interface ReceivePaymentsAttempt {
  selectedOption: string;
  isCorrect: boolean;
  savedAt: string;
}

export interface PayServicesAttempt {
  crosswordAnswers: Record<string, string>;
  foundWords: string[];
  score: number;
  completed: boolean;
  savedAt: string;
}

export interface LoginData {
  email: string;
}

export type ChangePasswordResult =
  | 'ok'
  | 'usuario-no-encontrado'
  | 'contrasena-actual-incorrecta'
  | 'contrasena-debil'
  /** 5.5 prerrequisitos: sin conexión o sin sesión remota válida. */
  | 'sin-sesion-remota'
  /** 5.5.3: SIN_RESPUESTA — nada concluido; se reintentará. */
  | 'verificacion-pendiente'
  /** 5.5.4: hace falta material del usuario («introduce la de la nube»). */
  | 'reconciliacion-requerida'
  /** 5.5.4: LOCAL_PENDIENTE + material PERDIDO («la nube ya cambió»). */
  | 'material-perdido'
  /** 5.5.3: consistente (ambas = P); el usuario repite el cambio. */
  | 'reconciliacion-verificada'
  /** 5.5.3 fila 4: el cambio SÍ está en la nube; falta confirmarlo. */
  | 'cambio-nube-confirmar'
  /** 5.5.3: ACEPTADA_NO_ESPERADA — pedir la cuenta correcta. */
  | 'cuenta-no-esperada'
  /** 5.5.2: respuesta remota perdida; hash local intacto (DESCONOCIDO). */
  | 'remoto-desc-conocido'
  /** Respuesta explícita de error: nada cambió en la nube ni localmente. */
  | 'remoto-rechazado'
  /** 5.5.5: nube OK, escritura local falló (material en cola de reintento). */
  | 'local-pendiente';

export interface SimulationData {
  numero: string;
  monto: number;
}

export interface CertificateData {
  nombre: string;
  fecha: string;
}

export interface UserProfile {
  nombre?: string;
  apellido?: string;
  cedula?: string;
  email: string;
  passwordHash?: string;
  salt?: string;
  password?: string;
  /** Estado de vinculación con Supabase Auth (5.1, R2: en el perfil local). */
  vinculacion?: VinculacionEstado;
  /** UUID remoto (`auth.uid()`) guardado al vincular (R2). */
  remoteUserId?: string;
}
export type UserProgressMap = Record<string, number | undefined> & {
  overall?: number;
};

export type PendingSyncType = 'survey' | 'simulation' | 'certificate';

export interface PendingSyncItem {
  id: string;
  userEmail: string;
  type: PendingSyncType;
  data: SurveyAnswers | SimulationData | CertificateData;
  timestamp: number;
}

@Injectable({
  providedIn: 'root'
})
export class StorageService implements RemoteStateStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private isNative = false;

  private databaseService = inject(DatabaseService);
  private networkService = inject(NetworkService);
  private apiService = inject(ApiService);
  private loggingService = inject(LoggingService);
  /**
   * Gateway remoto (5.2/5.4/5.5): opcional para que las pruebas aisladas de
   * almacenamiento sigan funcionando; sin él no hay sesión remota usable.
   */
  private gateway: AuthGateway | null = inject(AUTH_GATEWAY, { optional: true });

  private pendingSyncItemsKey = 'pendingSyncQueue';
  /** Operaciones ya confirmadas por el servidor (idempotencia de sincronización). */
  private syncedOpsKey = 'syncedOps';
  private pendingSyncSubject = new BehaviorSubject<number>(0);
  private pendingSyncFlush: Promise<number> | null = null;
  private surveySaveInProgress = false;
  private simulationSaveInProgress = false;
  private certificateSaveInProgress = false;
  public pendingSyncCount$ = this.pendingSyncSubject.asObservable();
  /** Se emite cuando `loadLogin()` detecta una sesión vencida y la cierra. */
  private sessionExpiredSubject = new Subject<void>();
  public sessionExpired$ = this.sessionExpiredSubject.asObservable();
  /**
   * R3 (5.4): el UUID de la sesión remota no corresponde a la cuenta local →
   * logout suave y petición de login con la cuenta correcta.
   */
  private cuentaRemotaIncorrectaSubject = new Subject<void>();
  public cuentaRemotaIncorrecta$ = this.cuentaRemotaIncorrectaSubject.asObservable();

  constructor() {
    this.networkService.online$.subscribe(async online => {
      this.loggingService.trace('sync', 'Cambio de conexión', {
        enLinea: online,
        inicializado: this.initialized
      });
      if (online) {
        await this.retryPendingSync('red recuperada');
      }
    });

    const retryTimer = setInterval(() => {
      void this.retryPendingSync('reintento periódico');
    }, PENDING_SYNC_RETRY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(retryTimer));
  }

  /**
   * Intenta vaciar la cola pendiente. Se llama al recuperar la red y cada
   * minuto: antes solo se enviaba al guardar un dato nuevo, así que si la red
   * volvía sin disparar el evento "online" los pendientes se quedaban ahí.
   */
  private async retryPendingSync(reason: string): Promise<void> {
    if (!this.initialized || !this.networkService.isOnline) {
      return;
    }

    const queue = await this.loadPendingSyncQueue();
    const currentUserEmail = await this.getCurrentUserEmail();
    const pendingForCurrentUser = currentUserEmail
      ? queue.filter(item => item.userEmail === currentUserEmail).length
      : 0;

    if (pendingForCurrentUser === 0) {
      // Lo que quede en la cola pertenece a otras sesiones: no se toca.
      return;
    }

    const count = await this.flushPendingSyncQueue();
    if (count > 0) {
      this.loggingService.info('sync', 'Elementos pendientes sincronizados', { count, motivo: reason });
    } else {
      this.loggingService.trace('sync', 'La cola pendiente sigue sin sincronizarse', {
        motivo: reason,
        pendientes: pendingForCurrentUser
      });
    }
  }

  async init() {
    if (this.initialized) {
      return;
    }

    // Si otra operación ya está inicializando el almacenamiento, se espera a la
    // misma promesa: retornar antes de tiempo dejaría usar SQLite sin abrir.
    if (!this.initPromise) {
      this.initPromise = this.runInit().finally(() => {
        // Si initDB falla, permitir que el próximo acceso lo vuelva a intentar
        // en lugar de dejar la app sin base de datos para siempre.
        this.initPromise = null;
      });
    }

    await this.initPromise;
  }

  private async runInit() {
    this.isNative = Capacitor.getPlatform() !== 'web';

    if (this.isNative) {
      await this.databaseService.initDB();
    }

    this.initialized = true;

    await this.updatePendingSyncCount();

    // Reentrada: si el init fue desencadenado desde dentro de un flush (vía
    // loadValue), no se vuelve a lanzar otro: el flush que espera ya se
    // encargará de la cola. Sin esta guarda, init → flush → init forma un
    // bloqueo circular y la primera sincronización de una instancia nueva
    // queda colgada para siempre.
    if (this.networkService.isOnline && !this.pendingSyncFlush) {
      await this.flushPendingSyncQueue();
    }

    // 5.5.2 / C2: al reabrir se reconcilian los estados de contraseña
    // (EN_MEMORIA → PERDIDO; material PERSISTIDO se reintenta). Nunca debe
    // romper la inicialización: es un reintento best-effort.
    await this.reconciliarEstadosPasswordAlReiniciar();
  }

  async saveProgress(progreso: number) {
    const email = await this.getCurrentUserEmail();
    if (email) {
      await this.saveOverallProgressForUser(email, progreso);
      return;
    }

    await this.saveValue('progress', progreso.toString());
  }

  async loadProgress(): Promise<number> {
    const email = await this.getCurrentUserEmail();
    if (email) {
      return await this.loadOverallProgressForUser(email);
    }

    const value = await this.loadValue('progress');
    return value !== null ? Number.parseFloat(value) || 0 : 0;
  }

  async saveSettings(settings: AppSettings) {
    await this.saveValue('settings', JSON.stringify(settings));
  }

  async loadSettings(): Promise<AppSettings | null> {
    const value = await this.loadValue('settings');
    return value ? JSON.parse(value) as AppSettings : null;
  }

  async saveSettingsForUser(email: string, settings: AppSettings) {
    if (!email) {
      await this.saveSettings(settings);
      return;
    }

    await this.saveValue(`settings:${email}`, JSON.stringify(settings));
  }

  async loadSettingsForUser(email: string): Promise<AppSettings | null> {
    if (!email) {
      return this.loadSettings();
    }

    const value = await this.loadValue(`settings:${email}`);
    return value ? JSON.parse(value) as AppSettings : null;
  }

  async getCurrentUserEmail(): Promise<string | null> {
    const login = await this.loadLogin();
    return login?.email ?? null;
  }

  private getProgressKey(email: string): string {
    return `progress:${email}`;
  }

  async saveModuleProgressForCurrentUser(moduleId: string, progreso: number) {
    const email = await this.getCurrentUserEmail();
    if (!email) return;

    await this.saveModuleProgress(email, moduleId, progreso);
  }

  async loadModuleProgressForCurrentUser(moduleId: string): Promise<number> {
    const email = await this.getCurrentUserEmail();
    if (!email) return 0;

    return await this.loadModuleProgress(email, moduleId);
  }

  async loadAllModuleProgressForCurrentUser(): Promise<UserProgressMap> {
    const email = await this.getCurrentUserEmail();
    if (!email) return {};

    return await this.loadAllModuleProgressForUser(email);
  }

  async loadOverallProgressForCurrentUser(): Promise<number> {
    const email = await this.getCurrentUserEmail();
    if (!email) {
      const value = await this.loadValue('progress');
      return value !== null ? Number.parseFloat(value) || 0 : 0;
    }

    return await this.loadOverallProgressForUser(email);
  }

  async saveModuleProgress(email: string, moduleId: string, progreso: number) {
    const progressMap = await this.loadUserProgressMap(email) ?? {};
    progressMap[moduleId] = Math.max(0, Math.min(1, progreso));
    await this.saveUserProgressMap(email, progressMap);
  }

  async loadModuleProgress(email: string, moduleId: string): Promise<number> {
    const progressMap = await this.loadUserProgressMap(email);
    return progressMap?.[moduleId] ?? 0;
  }

  async loadAllModuleProgressForUser(email: string): Promise<UserProgressMap> {
    const progressMap = await this.loadUserProgressMap(email) ?? {};
    const moduleIds = ['modulos', 'sendMoney', 'receivePayments', 'payServices', 'simulation', 'survey', 'certificate'];
    const result: UserProgressMap = {};

    for (const key of moduleIds) {
      result[key] = progressMap[key] ?? 0;
    }

    return result;
  }

  async saveUserProgressMap(email: string, progressMap: UserProgressMap) {
    await this.saveValue(this.getProgressKey(email), JSON.stringify(progressMap));
  }

  async loadUserProgressMap(email: string): Promise<UserProgressMap | null> {
    const value = await this.loadValue(this.getProgressKey(email));
    const progressMap = value ? JSON.parse(value) as UserProgressMap : null;
    this.loggingService.trace('progress', 'Mapa de progreso leído', {
      usuario: email,
      claves: progressMap ? Object.keys(progressMap).join(',') : 'sin datos',
      general: progressMap && typeof progressMap.overall === 'number' ? progressMap.overall : undefined
    });
    return progressMap;
  }

  async saveOverallProgressForUser(email: string, progreso: number) {
    const progressMap = await this.loadUserProgressMap(email) ?? {};
    progressMap.overall = Math.max(0, Math.min(1, progreso));
    await this.saveUserProgressMap(email, progressMap);
  }

  async loadOverallProgressForUser(email: string): Promise<number> {

  const progressMap =
    await this.loadUserProgressMap(email) ?? {};

  /**
   * NO incluimos "modulos" porque ya es
   * un promedio de:
   *
   * sendMoney
   * receivePayments
   * payServices
   *
   * Si se incluye aquí se cuenta dos veces.
   */
  const moduleIds = [
    'sendMoney',
    'receivePayments',
    'payServices',
    'simulation',
    'survey',
    'certificate'
  ];

  let sum = 0;
  let foundAny = false;

  for (const key of moduleIds) {

    if (typeof progressMap[key] === 'number') {
      foundAny = true;
    }

    sum += progressMap[key] ?? 0;
  }

  if (foundAny) {
    return moduleIds.length > 0
      ? sum / moduleIds.length
      : 0;
  }

  return typeof progressMap.overall === 'number'
    ? progressMap.overall
    : 0;
}

  async saveSurvey(answers: SurveyAnswers) {
    if (this.surveySaveInProgress) {
      return;
    }

    this.surveySaveInProgress = true;

    try {
      await this.saveLocalSurvey(answers);

      const item = await this.createPendingItem('survey', answers);

      // R1–R3 (5.4): sin identidad remota verificable NO se sincroniza; el
      // elemento queda en cola con su dueño local original.
      const gate = await this.gateSincronizacion();
      if (!gate.permite) {
        this.loggingService.trace('sync', 'Guardado local sin sincronizar', { tipo: 'survey', motivo: gate.motivo });
        await this.enqueuePendingItem(item);
        return;
      }

      try {
        await this.sendPendingItem(item);
      } catch (error) {
        this.loggingService.warn('sync', 'No se pudo sincronizar la encuesta; quedó pendiente.', error);
        await this.enqueuePendingItem(item);
      }

      await this.flushPendingSyncQueue();
    } finally {
      this.surveySaveInProgress = false;
    }
  }

  async loadSurvey(): Promise<SurveyAnswers | null> {
    const value = await this.loadUserScopedValue('survey');
    return value ? JSON.parse(value) as SurveyAnswers : null;
  }

  async saveSendMoneyLesson(record: SendMoneyLessonRecord) {
    await this.saveUserScopedValue('send-money-lesson', JSON.stringify(record));
  }

  async loadSendMoneyLesson(): Promise<SendMoneyLessonRecord | null> {
    const value = await this.loadUserScopedValue('send-money-lesson');
    return value ? JSON.parse(value) as SendMoneyLessonRecord : null;
  }

  async saveReceivePaymentsAttempt(attempt: ReceivePaymentsAttempt) {
    const email = await this.getCurrentUserEmail();
    const key = email ? `receive-payments-history:${email}` : 'receive-payments-history';
    const history = await this.loadReceivePaymentsHistory();
    history.unshift(attempt);
    await this.saveValue(key, JSON.stringify(history.slice(0, 10)));
  }

  async loadReceivePaymentsHistory(): Promise<ReceivePaymentsAttempt[]> {
    const email = await this.getCurrentUserEmail();
    const key = email ? `receive-payments-history:${email}` : 'receive-payments-history';
    const value = await this.loadValue(key);

    if (!value) {
      return [];
    }

    try {
      return JSON.parse(value) as ReceivePaymentsAttempt[];
    } catch {
      return [];
    }
  }

  async savePayServicesAttempt(attempt: PayServicesAttempt) {
    const email = await this.getCurrentUserEmail();
    const key = email ? `pay-services-history:${email}` : 'pay-services-history';
    const history = await this.loadPayServicesHistory();
    history.unshift(attempt);
    await this.saveValue(key, JSON.stringify(history.slice(0, 10)));
  }

  async loadPayServicesHistory(): Promise<PayServicesAttempt[]> {
    const email = await this.getCurrentUserEmail();
    const key = email ? `pay-services-history:${email}` : 'pay-services-history';
    const value = await this.loadValue(key);

    if (!value) {
      return [];
    }

    try {
      return JSON.parse(value) as PayServicesAttempt[];
    } catch {
      return [];
    }
  }

  async saveSimulation(data: SimulationData) {
    if (this.simulationSaveInProgress) {
      return;
    }

    this.simulationSaveInProgress = true;

    try {
      await this.saveLocalSimulation(data);

      const item = await this.createPendingItem('simulation', data);

      // R1–R3 (5.4): sin identidad remota verificable NO se sincroniza.
      const gate = await this.gateSincronizacion();
      if (!gate.permite) {
        this.loggingService.trace('sync', 'Guardado local sin sincronizar', { tipo: 'simulation', motivo: gate.motivo });
        await this.enqueuePendingItem(item);
        return;
      }

      try {
        await this.sendPendingItem(item);
      } catch (error) {
        this.loggingService.warn('sync', 'No se pudo sincronizar la simulación; quedó pendiente.', error);
        await this.enqueuePendingItem(item);
      }

      await this.flushPendingSyncQueue();
    } finally {
      this.simulationSaveInProgress = false;
    }
  }

  async loadSimulation(): Promise<SimulationData | null> {
    const value = await this.loadUserScopedValue('simulation');
    return value ? JSON.parse(value) as SimulationData : null;
  }

  async saveCertificate(data: CertificateData) {
    if (this.certificateSaveInProgress) {
      return;
    }

    this.certificateSaveInProgress = true;

    try {
      await this.saveLocalCertificate(data);

      const item = await this.createPendingItem('certificate', data);

      // R1–R3 (5.4): sin identidad remota verificable NO se sincroniza.
      const gate = await this.gateSincronizacion();
      if (!gate.permite) {
        this.loggingService.trace('sync', 'Guardado local sin sincronizar', { tipo: 'certificate', motivo: gate.motivo });
        await this.enqueuePendingItem(item);
        return;
      }

      try {
        await this.sendPendingItem(item);
      } catch (error) {
        this.loggingService.warn('sync', 'No se pudo sincronizar el certificado; quedó pendiente.', error);
        await this.enqueuePendingItem(item);
      }

      await this.flushPendingSyncQueue();
    } finally {
      this.certificateSaveInProgress = false;
    }
  }

  async loadCertificate(): Promise<CertificateData | null> {
    const value = await this.loadUserScopedValue('certificate');
    return value ? JSON.parse(value) as CertificateData : null;
  }

  async saveLogin(data: LoginData) {
    const tokenBytes = new Uint8Array(32);
    crypto.getRandomValues(tokenBytes);
    const token = this.base64Encode(tokenBytes.buffer);
    const expires = Date.now() + 24 * 60 * 60 * 1000;
    const payload = { email: data.email, token, expires };

    await this.saveValue('login', JSON.stringify(payload));
  }

  async loadLogin(): Promise<LoginData | null> {
    const value = await this.loadValue('login');
    if (!value) return null;

    try {
      const parsed = JSON.parse(value) as { email: string; token?: string; expires?: number };

      if (parsed.expires && Date.now() > parsed.expires) {
        await this.logout();
        this.loggingService.info('login', 'Sesión expirada; se cierra la sesión');
        this.sessionExpiredSubject.next();
        return null;
      }

      return { email: parsed.email };
    } catch {
      return null;
    }
  }

  async logout() {
    await this.init();
    if (this.isNative) {
      await this.secureRemove(storageKey('login'));
    } else {
      await this.saveValue('login', '');
    }

    // 5.2: cierre remoto best-effort — el cierre local NUNCA depende de la
    // red ni del resultado de signOut().
    await this.cerrarSesionRemota('logout');
  }

  /** `signOut()` best-effort (5.2): un fallo jamás revierte ni bloquea. */
  private async cerrarSesionRemota(motivo: string): Promise<void> {
    if (!this.gateway) {
      return;
    }

    try {
      await this.gateway.signOut();
      this.loggingService.trace('login', 'Sesión remota cerrada', { motivo });
    } catch (error) {
      this.loggingService.trace('login', 'signOut remoto omitido', {
        motivo,
        detalle: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private async generateSalt(): Promise<string> {
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    return this.base64Encode(array.buffer);
  }

  private base64Encode(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';

    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }

    return btoa(binary);
  }

  private base64Decode(str: string): ArrayBuffer {
    const binary = atob(str);
    const len = binary.length;
    const bytes = new Uint8Array(len);

    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    return bytes.buffer;
  }

  async hashPassword(password: string, saltIn?: string): Promise<{ salt: string; hash: string }> {
    const salt = saltIn ?? await this.generateSalt();
    const enc = new TextEncoder();
    const passKey = enc.encode(password);
    const saltBuf = this.base64Decode(salt);

    const key = await crypto.subtle.importKey(
      'raw',
      passKey,
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBuf, iterations: 100000, hash: 'SHA-256' },
      key,
      256
    );

    const hash = this.base64Encode(derived);
    return { salt, hash };
  }

  async verifyPassword(
    plain: string,
    salt: string | undefined,
    expectedHash: string | undefined
  ): Promise<boolean> {
    if (!expectedHash || !salt) return false;

    const { hash } = await this.hashPassword(plain, salt);
    return hash === expectedHash;
  }

  /**
   * Cambio de contraseña remoto-primero (5.5, D5).
   *
   *  - Validaciones locales primero (mensajes precisos sin red); después los
   *    prerrequisitos 5.5: conexión Y sesión remota válida.
   *  - Con duda remota (`DESCONOCIDO`/`REQUIERE_PROMPT`) la contraseña tecleada
   *    se contrasta con `probe()` (5.5.3) en lugar de fallar contra el hash.
   *  - Orden de escritura 5.5.2: REMOTO primero; después el hash local con el
   *    material persistido como pendiente (maximiza PERSISTIDO).
   *  - Nunca se infiere el resultado remoto desde un error de red.
   */
  async changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<ChangePasswordResult> {
    let estado = await this.loadPasswordState(email);

    // 5.5.2: LOCAL_PENDIENTE con material PERSISTIDO → reintento automático.
    // Sin material utilizable → prompt obligatorio 5.5.4.
    if (estado === 'LOCAL_PENDIENTE') {
      if (await this.reintentarPasswordPendiente(email)) {
        estado = 'IDLE';
      } else {
        // 5.5.4: material PERDIDO → «tu contraseña ya cambió en la nube;
        // introduce la contraseña nueva» (verificada con probe() después).
        await this.savePasswordState(email, 'REQUIERE_PROMPT');
        this.loggingService.trace('password', 'Material perdido; se pide reconciliación', { email });
        return 'material-perdido';
      }
    }

    // Se lee DESPUÉS del posible reintento para ver el hash definitivo.
    const profile = await this.loadUserProfile(email);
    if (!profile) {
      return 'usuario-no-encontrado';
    }

    const localConP = profile.passwordHash && profile.salt
      ? await this.verifyPassword(currentPassword, profile.salt, profile.passwordHash)
      : profile.password === currentPassword;

    // 5.5.3: con duda remota no se falla contra el hash local: se verifica
    // con probe() (que además confirma la identidad de la cuenta).
    const requiereSonda = estado === 'DESCONOCIDO' || estado === 'REQUIERE_PROMPT';

    if (!requiereSonda && !localConP) {
      return 'contrasena-actual-incorrecta';
    }

    if (!isStrongPassword(newPassword)) {
      return 'contrasena-debil';
    }

    // 5.5 prerrequisitos: conexión Y sesión remota válida.
    const gateway = this.gateway;
    const sesion = await this.remoteSessionUserId();
    if (!this.networkService.isOnline || !sesion || !gateway) {
      return 'sin-sesion-remota';
    }

    const vinculacion = await this.loadVinculacion(email);
    if (vinculacion?.remoteUserId && vinculacion.remoteUserId !== sesion) {
      // Misma idea que R3: la sesión remota NO es esta cuenta local.
      this.loggingService.warn('password', 'La sesión remota no corresponde a la cuenta local', { email });
      return 'cuenta-no-esperada';
    }

    if (requiereSonda) {
      return await this.reconciliarPasswordConSonda(email, currentPassword, profile, localConP, estado, gateway);
    }

    // 3. REMOTO PRIMERO (5.5.2): updateUser contra Supabase Auth.
    const intentoCambio = await gateway.updateUserPassword(newPassword);
    const estadoCambio = evaluarCambioPasswordRemoto(intentoCambio, this.authLogger());

    if (estadoCambio === 'DESCONOCIDO') {
      // Respuesta perdida: NO se sabe si Supabase aplicó el cambio; el hash
      // local queda intacto y el estado habilita la reconciliación (5.5.1).
      await this.savePasswordState(email, 'DESCONOCIDO');
      this.loggingService.warn('password', 'Cambio remoto sin confirmación; queda DESCONOCIDO', { email });
      return 'remoto-desc-conocido';
    }

    if (estadoCambio === 'IDLE') {
      // Respuesta explícita de error: nada cambió en la nube ni localmente.
      return 'remoto-rechazado';
    }

    // 4. Supabase CONFIRMÓ la nueva (LOCAL_PENDIENTE) → material + hash local.
    const { salt, hash } = await this.hashPassword(newPassword);

    // Material PERSISTIDO: el hash nuevo se escribe como pendiente ANTES del
    // hash definitivo (5.5.2: maximiza el reintento automático).
    let material: MaterialPasswordState = 'EN_MEMORIA';
    try {
      await this.saveValue(this.passwordPendingKey(email), JSON.stringify({ salt, hash }));
      material = 'PERSISTIDO';
    } catch (error) {
      this.loggingService.warn('password', 'No se pudo persistir el material; queda en memoria', {
        email,
        detalle: this.describeSyncError(error)
      });
    }

    try {
      await this.saveUserProfile({
        ...profile,
        email,
        passwordHash: hash,
        salt,
        password: undefined
      });
    } catch (error) {
      // 5.5.5 (T8b): nube OK pero escritura local FALLA → LOCAL_PENDIENTE con
      // su material; el hash local NO se revierte.
      await this.savePasswordState(email, 'LOCAL_PENDIENTE');
      await this.saveMaterialState(email, material);
      this.loggingService.warn('password', 'Escritura local falló tras confirmar en la nube', {
        email,
        material,
        detalle: this.describeSyncError(error)
      });
      return 'local-pendiente';
    }

    // OK → limpiar pendiente → IDLE (5.5.2).
    await this.removeValue(this.passwordPendingKey(email));
    await this.savePasswordState(email, 'IDLE');
    await this.saveMaterialState(email, null);
    this.loggingService.trace('password', 'Contraseña actualizada en nube y local', { email });
    return 'ok';
  }

  /**
   * 5.5.3: reconciliación con `probe()` cuando hay duda remota. Aplica la
   * tabla de decisión tal cual; ninguna fila infiere desde la red.
   */
  private async reconciliarPasswordConSonda(
    email: string,
    password: string,
    profile: UserProfile,
    localConP: boolean,
    estadoPrevio: PasswordRemoteState,
    gateway: AuthGateway
  ): Promise<ChangePasswordResult> {
    let intento = await gateway.signIn(email, password);
    if (intento.ok && !intento.userId) {
      intento = { ...intento, userId: (await this.remoteSessionUserId()) ?? undefined };
    }

    const uuidEsperado = (await this.loadVinculacion(email))?.remoteUserId ?? null;
    const probe = evaluarProbeIntento(intento, uuidEsperado, this.authLogger());
    const decision = evaluarProbe({ localConP, probe });

    await this.savePasswordState(email, decision.nuevoEstado);
    this.loggingService.trace('password', 'Reconciliación con probe() (5.5.3)', {
      email,
      estadoPrevio,
      probe,
      accion: decision.accion,
      nuevoEstado: decision.nuevoEstado
    });

    switch (decision.accion) {
      case 'idle':
        // Consistente (ambas = P): IDLE; si quería cambiar, que repita (5.5.3).
        return 'reconciliacion-verificada';

      case 'prompt-nube':
        // Divergencia: local = P, nube ≠ P → «introduce la que SÍ está en la nube».
        return 'reconciliacion-requerida';

      case 'sin-conclusion':
        // SIN_RESPUESTA: nada concluido; se mantiene DESCONOCIDO.
        return 'verificacion-pendiente';

      case 'pedir-cuenta-correcta':
        return 'cuenta-no-esperada';

      case 'contrasena-incorrecta':
        return 'contrasena-actual-incorrecta';

      case 'prompt-cambio-aplicado':
        if (estadoPrevio !== 'REQUIERE_PROMPT') {
          // Primera vez: REQUIERE_PROMPT quedó guardado → «confirma P».
          return 'cambio-nube-confirmar';
        }
        // «confirma P» dado: hash y guardar → IDLE (5.5.3, fila 4).
        try {
          const { salt, hash } = await this.hashPassword(password);
          await this.saveUserProfile({ ...profile, email, salt, passwordHash: hash, password: undefined });
          await this.savePasswordState(email, 'IDLE');
          await this.saveMaterialState(email, null);
          await this.removeValue(this.passwordPendingKey(email));
          return 'reconciliacion-verificada';
        } catch (error) {
          await this.savePasswordState(email, 'LOCAL_PENDIENTE');
          await this.saveMaterialState(email, 'EN_MEMORIA');
          this.loggingService.warn('password', 'Guardado local falló al reconciliar', {
            email,
            detalle: this.describeSyncError(error)
          });
          return 'local-pendiente';
        }
    }
  }

  /**
   * Reintenta la escritura definitiva del hash pendiente (5.5.2, material
   * PERSISTIDO). `true` = quedó IDLE; `false` = sigue LOCAL_PENDIENTE.
   */
  private async reintentarPasswordPendiente(email: string): Promise<boolean> {
    const raw = await this.loadValue(this.passwordPendingKey(email));
    if (!raw) {
      return false;
    }

    let pendiente: { salt?: string; hash?: string };
    try {
      pendiente = JSON.parse(raw) as { salt?: string; hash?: string };
    } catch {
      return false;
    }

    if (!pendiente.salt || !pendiente.hash) {
      return false;
    }

    const profile = await this.loadUserProfile(email);
    if (!profile) {
      return false;
    }

    try {
      await this.saveUserProfile({
        ...profile,
        email,
        salt: pendiente.salt,
        passwordHash: pendiente.hash,
        password: undefined
      });
      await this.removeValue(this.passwordPendingKey(email));
      await this.savePasswordState(email, 'IDLE');
      await this.saveMaterialState(email, null);
      this.loggingService.trace('password', 'Contraseña pendiente reintegrada automáticamente', { email });
      return true;
    } catch (error) {
      // Sigue PERSISTIDO: se reintentará en el próximo intento/apertura.
      this.loggingService.warn('password', 'Reintento de contraseña pendiente falló', {
        email,
        detalle: this.describeSyncError(error)
      });
      return false;
    }
  }

  /**
   * 5.5.2 / C2: al reabrir — `EN_MEMORIA` → `PERDIDO` (prompt obligatorio) y
   * `PERSISTIDO` se reintenta automáticamente. Best-effort: jamás rompe init.
   */
  private async reconciliarEstadosPasswordAlReiniciar(): Promise<void> {
    try {
      const email = await this.getCurrentUserEmail();
      if (!email) {
        return;
      }

      const material = await this.loadMaterialState(email);
      const trasReinicio = AuthRemoteService.materialTrasReinicio(material);
      if (material && material !== trasReinicio) {
        await this.saveMaterialState(email, trasReinicio);
        this.loggingService.trace('password', 'Material EN_MEMORIA → PERDIDO tras reinicio', { email });
      }

      const estado = await this.loadPasswordState(email);
      if (estado === 'LOCAL_PENDIENTE' && AuthRemoteService.reintentoAutomaticoPermitido(material)) {
        await this.reintentarPasswordPendiente(email);
      }
    } catch (error) {
      this.loggingService.warn('password', 'No se pudieron reconciliar los estados de contraseña', {
        detalle: this.describeSyncError(error)
      });
    }
  }

  async saveUserProfile(profile: UserProfile) {
    await this.saveValue(`user:${profile.email}`, JSON.stringify(profile));
  }

  async loadUserProfile(email: string): Promise<UserProfile | null> {
    const value = await this.loadValue(`user:${email}`);
    return value ? JSON.parse(value) as UserProfile : null;
  }

  // ------------------------------------------------------------------
  // RemoteStateStore (5.1 / 5.5.1 / 5.5.2) — persistencia real (C2)
  // ------------------------------------------------------------------

  /** Clave de `passwordRemoteState` por usuario (5.5.1). */
  private passwordStateKey(email: string): string {
    return `passwordRemoteState:${email}`;
  }

  /** Clave del estado del material por usuario (5.5.2). */
  private passwordMaterialKey(email: string): string {
    return `passwordMaterial:${email}`;
  }

  /** Clave del hash nuevo "pendiente" (material PERSISTIDO, 5.5.2). */
  private passwordPendingKey(email: string): string {
    return `passwordPending:${email}`;
  }

  /**
   * Vinculación guardada en el PERFIL LOCAL (5.1, R2: el UUID remoto vive
   * junto a la cuenta). Sin registro → `SIN_VINCULAR` implícito (null).
   */
  async loadVinculacion(email: string): Promise<VinculacionRecord | null> {
    const profile = await this.loadUserProfile(email);
    if (!profile?.vinculacion) {
      return null;
    }

    return { estado: profile.vinculacion, remoteUserId: profile.remoteUserId, email };
  }

  async saveVinculacion(record: VinculacionRecord): Promise<void> {
    const profile: UserProfile = (await this.loadUserProfile(record.email)) ?? { email: record.email };
    profile.vinculacion = record.estado;
    profile.remoteUserId = record.remoteUserId;
    await this.saveUserProfile(profile);
  }

  async loadPasswordState(email: string): Promise<PasswordRemoteState> {
    const value = await this.loadValue(this.passwordStateKey(email));
    return value === 'DESCONOCIDO' || value === 'LOCAL_PENDIENTE' || value === 'REQUIERE_PROMPT'
      ? value
      : 'IDLE';
  }

  async savePasswordState(email: string, state: PasswordRemoteState): Promise<void> {
    await this.saveValue(this.passwordStateKey(email), state);
  }

  async loadMaterialState(email: string): Promise<MaterialPasswordState | null> {
    const value = await this.loadValue(this.passwordMaterialKey(email));
    return value === 'PERSISTIDO' || value === 'EN_MEMORIA' || value === 'PERDIDO' ? value : null;
  }

  async saveMaterialState(email: string, state: MaterialPasswordState | null): Promise<void> {
    if (state === null) {
      await this.removeValue(this.passwordMaterialKey(email));
      return;
    }

    await this.saveValue(this.passwordMaterialKey(email), state);
  }

  /**
   * A4 — Tras restablecer la contraseña por recuperación (enlace del correo),
   * alinea el hash local si el perfil existe en este dispositivo y limpia los
   * estados de contraseña pendientes.
   * Devuelve true si existía el perfil local.
   */
  async actualizarPasswordLocalTrasRecuperacion(email: string, newPassword: string): Promise<boolean> {
    if (!email) {
      return false;
    }

    const profile = await this.loadUserProfile(email);
    if (!profile) {
      return false;
    }

    const { salt, hash } = await this.hashPassword(newPassword);
    await this.saveUserProfile({
      ...profile,
      email,
      salt,
      passwordHash: hash,
      password: undefined
    });
    await this.savePasswordState(email, 'IDLE');
    await this.saveMaterialState(email, null);
    await this.removeValue(this.passwordPendingKey(email));
    return true;
  }

  async loadPendingSyncQueue(): Promise<PendingSyncItem[]> {
    const value = await this.loadValue(this.pendingSyncItemsKey);
    if (!value) return [];

    try {
      return JSON.parse(value) as PendingSyncItem[];
    } catch {
      return [];
    }
  }

  private async savePendingSyncQueue(items: PendingSyncItem[]) {
    await this.saveValue(this.pendingSyncItemsKey, JSON.stringify(items));
    this.pendingSyncSubject.next(items.length);
  }

  /**
   * Crea el ítem de sincronización una sola vez, con un ID estable generado
   * antes de enviar. El mismo ID se usa para el envío directo y para la cola:
   * si el directo falla y se encola, el reintento conserva el ID y el registro
   * de idempotencia puede reconocerlo.
   */
  private async createPendingItem(
    type: PendingSyncType,
    data: SurveyAnswers | SimulationData | CertificateData
  ): Promise<PendingSyncItem> {
    return {
      id: this.createClientId(),
      userEmail: await this.getCurrentUserEmailOrThrow(),
      type,
      data,
      timestamp: Date.now()
    };
  }

  private async enqueuePendingItem(item: PendingSyncItem): Promise<void> {
    const queue = await this.loadPendingSyncQueue();

    // Un mismo guardado no debe encolarse dos veces si se reintenta.
    if (queue.some(queued => queued.id === item.id)) {
      return;
    }

    queue.push(item);
    await this.savePendingSyncQueue(queue);
  }

  /** ID estable por guardado; `randomUUID` con respaldo en Web Crypto. */
  private createClientId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }

    return `${Date.now()}-${this.createRandomId()}`;
  }

  private createRandomId(): string {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return this.base64Encode(bytes.buffer);
  }

  /**
   * Reglas R1–R3 (5.4): ¿puede enviarse algo a la nube AHORA?
   *
   *  R1: sin UUID guardado (cuenta no vinculada) → NO sincronizar; la cola
   *      queda intacta con su dueño local original.
   *  R3: el UUID guardado debe coincidir con `auth.uid()` de la sesión activa;
   *      si no → NO enviar + conservar cola + pedir login correcto (logout
   *      suave → /login). Log de anomalía sin datos sensibles.
   */
  private async gateSincronizacion(): Promise<{ permite: boolean; motivo: string }> {
    if (!this.networkService.isOnline) {
      return { permite: false, motivo: 'sin-red' };
    }

    const email = await this.getCurrentUserEmail();
    if (!email) {
      return { permite: false, motivo: 'sin-sesion-local' };
    }

    const vinculacion = await this.loadVinculacion(email);
    if (!vinculacion || vinculacion.estado !== 'VINCULADA' || !vinculacion.remoteUserId) {
      // R1: nada se envía; el próximo login con red vincula (R2) y dispara
      // el flush. Sin pérdida; retraso documentado (5.4).
      return { permite: false, motivo: 'sin-vincular' };
    }

    const sesion = await this.remoteSessionUserId();
    if (!sesion) {
      // R3: sin sesión remota usable → la cola espera al próximo login (R2).
      return { permite: false, motivo: 'sin-sesion-remota' };
    }

    if (sesion !== vinculacion.remoteUserId) {
      this.loggingService.warn('sync', 'Anomalía de identidad remota; no se sincroniza', { usuario: email });
      this.cuentaRemotaIncorrectaSubject.next();
      return { permite: false, motivo: 'uuid-no-coincide' };
    }

    return { permite: true, motivo: 'ok' };
  }

  /** `auth.uid()` de la sesión remota activa; null sin gateway o sin sesión. */
  private async remoteSessionUserId(): Promise<string | null> {
    if (!this.gateway) {
      return null;
    }

    try {
      return await this.gateway.getSessionUserId();
    } catch {
      return null;
    }
  }

  /** Log técnico de auth sin datos sensibles (5.7/C1). */
  private authLogger(): AuthLogger {
    return (evento, detalle) => this.loggingService.trace('auth', evento, detalle);
  }

  async flushPendingSyncQueue(): Promise<number> {
    if (this.pendingSyncFlush) {
      return this.pendingSyncFlush;
    }

    this.pendingSyncFlush = this.flushPendingSyncQueueInternal();

    try {
      return await this.pendingSyncFlush;
    } finally {
      this.pendingSyncFlush = null;
    }
  }

  private async flushPendingSyncQueueInternal(): Promise<number> {
    if (!this.networkService.isOnline) {
      return 0;
    }

    // R1–R3 (5.4): sin identidad remota verificable la cola NO se envía.
    const gate = await this.gateSincronizacion();
    if (!gate.permite) {
      this.loggingService.trace('sync', 'Cola en espera; no se sincroniza', { motivo: gate.motivo });
      return 0;
    }

    const queue = await this.loadPendingSyncQueue();
    if (!queue.length) {
      return 0;
    }

    const currentUserEmail = await this.getCurrentUserEmail();
    if (!currentUserEmail) {
      return 0;
    }

    const pendingForCurrentUser = queue.filter(
      item => item.userEmail === currentUserEmail
    );
    this.loggingService.trace('sync', 'Procesando cola pendiente', {
      total: queue.length,
      delUsuario: pendingForCurrentUser.length,
      usuario: currentUserEmail
    });

    const processedIds = new Set(pendingForCurrentUser.map(item => item.id));
    const failedItems: PendingSyncItem[] = [];

    for (const item of pendingForCurrentUser) {
      try {
        await this.sendPendingItem(item);
        this.loggingService.trace('sync', 'Elemento sincronizado', {
          tipo: item.type,
          usuario: item.userEmail
        });
      } catch (error) {
        failedItems.push(item);
        this.loggingService.warn('sync', 'Elemento sigue pendiente', {
          tipo: item.type,
          usuario: item.userEmail,
          error: this.describeSyncError(error)
        });
      }
    }

    // Se relee la cola por si se encolaron elementos nuevos mientras se
    // enviaba: así no se pierden al reescribir la cola al final.
    const latestQueue = await this.loadPendingSyncQueue();
    const remaining = latestQueue.filter(item => !processedIds.has(item.id));

    await this.savePendingSyncQueue([...remaining, ...failedItems]);
    return pendingForCurrentUser.length - failedItems.length;
  }

  private async sendPendingItem(item: PendingSyncItem): Promise<void> {
    // Idempotencia: si esta operación ya fue confirmada por el servidor, no se
    // vuelve a enviar (evita filas duplicadas por reintento o re-guardado).
    if (await this.wasAlreadySynced(item)) {
      this.loggingService.trace('sync', 'Envío omitido, ya sincronizado', {
        id: item.id,
        tipo: item.type,
        usuario: item.userEmail
      });
      await this.markAsSynced(item);
      return;
    }

    switch (item.type) {
      case 'survey':
        await firstValueFrom(this.apiService.saveSurvey(
          item.data as SurveyAnswers,
          item.userEmail
        ));
        await this.saveLocalSurvey(item.data as SurveyAnswers);
        break;
      case 'simulation':
        await firstValueFrom(this.apiService.saveSimulation(
          item.data as SimulationData,
          item.userEmail
        ));
        await this.saveLocalSimulation(item.data as SimulationData);
        break;
      case 'certificate':
        await firstValueFrom(this.apiService.saveCertificate(
          item.data as CertificateData,
          item.userEmail
        ));
        await this.saveLocalCertificate(item.data as CertificateData);
        break;
    }

    await this.markAsSynced(item);
  }

  /**
   * Idempotencia de sincronización: el ítem ya se confirmó antes (por su ID o,
   * para encuestas y certificados, por contenido idéntico del mismo usuario).
   */
  private async wasAlreadySynced(item: PendingSyncItem): Promise<boolean> {
    const ops = await this.loadSyncedOps();

    if (ops.includes(queueOp(item.id))) {
      return true;
    }

    return deduplicatesByContent(item.type)
      && ops.includes(contentFingerprint(item.type, item.userEmail, item.data));
  }

  /** Registra el ítem como confirmado para no enviarlo de nuevo. */
  private async markAsSynced(item: PendingSyncItem): Promise<void> {
    const ops = await this.loadSyncedOps();
    const entries = [queueOp(item.id)];

    if (deduplicatesByContent(item.type)) {
      entries.push(contentFingerprint(item.type, item.userEmail, item.data));
    }

    const next = [...ops];
    for (const entry of entries) {
      if (!next.includes(entry)) {
        next.push(entry);
      }
    }

    // Se conservan solo las operaciones más recientes para no crecer sin límite.
    await this.saveValue(this.syncedOpsKey, JSON.stringify(next.slice(-SYNCED_OPS_MAX)));
  }

  private async loadSyncedOps(): Promise<string[]> {
    const value = await this.loadValue(this.syncedOpsKey);
    if (!value) return [];

    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((entry): entry is string => typeof entry === 'string')
        : [];
    } catch {
      return [];
    }
  }

  private async getCurrentUserEmailOrThrow(): Promise<string> {
    const email = await this.getCurrentUserEmail();
    if (!email) {
      throw new Error('No hay una sesión activa para sincronizar datos.');
    }

    return email;
  }

  /** Extrae un mensaje legible de un error HTTP o de red para el log. */
  private describeSyncError(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }

    if (typeof error === 'object' && error !== null) {
      const candidate = error as { message?: unknown; status?: unknown; statusText?: unknown };
      if (typeof candidate.message === 'string' && candidate.message) {
        return candidate.message;
      }
      if (candidate.status !== undefined) {
        return `status ${String(candidate.status)} ${String(candidate.statusText ?? '')}`.trim();
      }
    }

    return String(error);
  }

  private async updatePendingSyncCount() {
    const queue = await this.loadPendingSyncQueue();
    this.pendingSyncSubject.next(queue.length);
  }

  private async saveLocalSurvey(answers: SurveyAnswers) {
    await this.saveUserScopedValue('survey', JSON.stringify(answers));
  }

  private async saveLocalSimulation(data: SimulationData) {
    await this.saveUserScopedValue('simulation', JSON.stringify(data));
  }

  private async saveLocalCertificate(data: CertificateData) {
    await this.saveUserScopedValue('certificate', JSON.stringify(data));
  }

  private async saveUserScopedValue(key: string, value: string) {
    const email = await this.getCurrentUserEmail();
    await this.saveValue(email ? `${key}:${email}` : key, value);
  }

  private async loadUserScopedValue(key: string): Promise<string | null> {
    const email = await this.getCurrentUserEmail();
    return this.loadValue(email ? `${key}:${email}` : key);
  }

  private async saveValue(key: string, value: string) {
    await this.init();
    const namespacedKey = storageKey(key);
    this.loggingService.trace('storage', 'Guardando valor', {
      clave: namespacedKey,
      bytes: value.length,
      destino: this.isNative ? (this.shouldUseSecureStorage(key) ? 'almacenamiento-seguro' : 'sqlite') : 'localStorage'
    });

    if (this.isNative) {
      if (this.shouldUseSecureStorage(key)) {
        await this.secureSet(namespacedKey, value);
        return;
      }

      await this.databaseService.setItem(namespacedKey, value);
      return;
    }

    this.setWebItem(namespacedKey, value);
  }

  private async loadValue(key: string): Promise<string | null> {
    await this.init();
    const namespacedKey = storageKey(key);

    let value: string | null;
    if (this.isNative) {
      if (this.shouldUseSecureStorage(key)) {
        value = await this.secureGet(namespacedKey);
        if (value === null) {
          const legacyValue = await this.databaseService.getItem(namespacedKey);
          if (legacyValue !== null) {
            await this.secureSet(namespacedKey, legacyValue);
            await this.databaseService.removeItem(namespacedKey);
            value = legacyValue;
          }
        }
      } else {
        value = await this.databaseService.getItem(namespacedKey);
      }
    } else {
      value = this.getWebItem(namespacedKey);
    }

    this.loggingService.trace('storage', 'Leyendo valor', {
      clave: namespacedKey,
      encontrado: value !== null,
      bytes: value ? value.length : 0,
      origen: this.isNative
        ? (this.shouldUseSecureStorage(key) ? 'almacenamiento-seguro' : 'sqlite')
        : 'localStorage'
    });
    return value;
  }

  /** Elimina una clave (mismo enrutado seguro/SQLite/localStorage que saveValue). */
  private async removeValue(key: string): Promise<void> {
    await this.init();
    const namespacedKey = storageKey(key);
    this.loggingService.trace('storage', 'Eliminando valor', { clave: namespacedKey });

    if (this.isNative) {
      if (this.shouldUseSecureStorage(key)) {
        await this.secureRemove(namespacedKey);
        return;
      }

      await this.databaseService.removeItem(namespacedKey);
      return;
    }

    try {
      if (typeof window === 'undefined') {
        return;
      }

      window.localStorage.removeItem(namespacedKey);
    } catch {
      // localStorage puede no estar disponible.
    }
  }

  private shouldUseSecureStorage(key: string): boolean {
    if (!key) return false;
    // `password*`: estados, material y hash pendiente de la fase 1 (5.5).
    return key === 'login' || key.startsWith('user:') || key.includes('token')
      || key.startsWith('password');
  }

  private async secureSet(key: string, value: string): Promise<void> {
    await SecureStorage.setItem(key, value);
  }

  private async secureGet(key: string): Promise<string | null> {
    return await SecureStorage.getItem(key);
  }

  private async secureRemove(key: string): Promise<void> {
    await SecureStorage.removeItem(key);
  }

  private getWebItem(key: string): string | null {
    try {
      if (typeof window === 'undefined') {
        return null;
      }

      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private setWebItem(key: string, value: string) {
    try {
      if (typeof window === 'undefined') {
        return;
      }

      window.localStorage.setItem(key, value);
    } catch {
      // localStorage puede no estar disponible.
    }
  }
}