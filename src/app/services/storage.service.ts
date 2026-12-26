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
  | 'contrasena-debil';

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
export class StorageService {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private isNative = false;

  private databaseService = inject(DatabaseService);
  private networkService = inject(NetworkService);
  private apiService = inject(ApiService);
  private loggingService = inject(LoggingService);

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

      if (!this.networkService.isOnline) {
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

      if (!this.networkService.isOnline) {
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

      if (!this.networkService.isOnline) {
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
      return;
    }

    await this.saveValue('login', '');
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
   * Cambia la contraseña local de un usuario verificando primero la actual.
   * La nueva se guarda con un salt nuevo y PBKDF2-SHA256 (mismo formato que el
   * registro); los perfiles legados con contraseña en claro se migran al cambio.
   */
  async changePassword(
    email: string,
    currentPassword: string,
    newPassword: string
  ): Promise<ChangePasswordResult> {
    const profile = await this.loadUserProfile(email);
    if (!profile) {
      return 'usuario-no-encontrado';
    }

    const currentOk = profile.passwordHash && profile.salt
      ? await this.verifyPassword(currentPassword, profile.salt, profile.passwordHash)
      : profile.password === currentPassword;
    if (!currentOk) {
      return 'contrasena-actual-incorrecta';
    }

    if (!isStrongPassword(newPassword)) {
      return 'contrasena-debil';
    }

    const { salt, hash } = await this.hashPassword(newPassword);
    await this.saveUserProfile({
      ...profile,
      email,
      passwordHash: hash,
      salt,
      password: undefined
    });
    return 'ok';
  }

  async saveUserProfile(profile: UserProfile) {
    await this.saveValue(`user:${profile.email}`, JSON.stringify(profile));
  }

  async loadUserProfile(email: string): Promise<UserProfile | null> {
    const value = await this.loadValue(`user:${email}`);
    return value ? JSON.parse(value) as UserProfile : null;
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

  private shouldUseSecureStorage(key: string): boolean {
    if (!key) return false;
    return key === 'login' || key.startsWith('user:') || key.includes('token');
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