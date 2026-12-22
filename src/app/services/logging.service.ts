import { ErrorHandler, Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { BUILD_INFO } from '../../environments/build-info';
import { DIAGNOSTIC_KEYS } from './storage-keys';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogExportFormat = 'json' | 'txt' | 'csv';

export interface LogExportMetadata {
  application: string;
  appVersion: string;
  gitCommit: string;
  gitBranch: string;
  exportedAt: string;
  platform: string;
  isNative: boolean;
  route: string;
  userAgent: string;
  sessionId: string;
  totalEntries: number;
  counts: Record<LogLevel, number>;
}

export interface LogExportResult {
  fileName: string;
  destination: string;
}

export interface AppLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  source: string;
  message: string;
  details?: Record<string, unknown>;
  route?: string;
}

const LOG_STORAGE_KEY = DIAGNOSTIC_KEYS.logs;
const DEV_ECHO_KEY = DIAGNOSTIC_KEYS.devEcho;
export const MAX_LOG_ENTRIES = 50000;
const LOG_ARCHIVE_DB = DIAGNOSTIC_KEYS.archiveDb;
const LOG_ARCHIVE_STORE = 'entries';
const LOG_ARCHIVE_VERSION = 1;
const REDACTED_KEYS = /password|token|secret|apikey|authorization|salt/i;

// Console hooks are process-wide, not per instance, so several LoggingService
// instances never wrap console more than once and never capture duplicates.
let consoleHooked = false;
let capturingConsole = false;

@Injectable({ providedIn: 'root' })
export class LoggingService {
  private fallbackIdCounter = 0;
  private readonly sessionId = this.getOrCreateSessionId();
  private listenersRegistered = false;
  private maxEntries = MAX_LOG_ENTRIES;
  private archiveQueue: Promise<void> = Promise.resolve();
  private devEcho = this.loadDevEcho();

  constructor() {
    this.registerGlobalListeners();
  }

  debug(source: string, message: string, details?: unknown): void {
    this.write('debug', source, message, details);
  }

  info(source: string, message: string, details?: unknown): void {
    this.write('info', source, message, details);
  }

  warn(source: string, message: string, details?: unknown): void {
    this.write('warn', source, message, details);
  }

  error(source: string, message: string, details?: unknown): void {
    this.write('error', source, message, details);
  }

  /** Rastro de pasos clave (nivel debug), pensado para diagnosticar flujos. */
  trace(source: string, message: string, details?: unknown): void {
    this.write('debug', source, message, details);
  }

  /**
   * Eco de depuración: cuando está activo, los niveles debug e info se
   * reenvían también a la consola del WebView (visibles en logcat), además de
   * guardarse en el log interno. Pensado para diagnóstico en vivo.
   */
  setDevEcho(enabled: boolean): void {
    this.devEcho = enabled;
    try {
      localStorage.setItem(DEV_ECHO_KEY, enabled ? '1' : '0');
    } catch {
      // Sin localStorage el eco funciona igual durante esta sesión.
    }
    this.info('logs', enabled ? 'Eco de depuración en consola activado' : 'Eco de depuración en consola desactivado');
  }

  isDevEchoEnabled(): boolean {
    return this.devEcho;
  }

  private loadDevEcho(): boolean {
    try {
      return localStorage.getItem(DEV_ECHO_KEY) === '1';
    } catch {
      return false;
    }
  }

  getEntries(): AppLogEntry[] {
    try {
      const stored = localStorage.getItem(LOG_STORAGE_KEY);
      const entries = stored ? JSON.parse(stored) : [];
      return Array.isArray(entries) ? entries : [];
    } catch {
      return [];
    }
  }

  clear(): void {
    localStorage.removeItem(LOG_STORAGE_KEY);
    void this.clearArchive();
  }

  /**
   * Exporta los registros en el formato pedido con el detalle del entorno.
   *
   * En web descarga el archivo; en la APK lo escribe en Documentos
   * (OVA-Nequi/...) para poder sacarlo por cable, y si no hay permiso
   * cae al almacenamiento caché de la aplicación.
   */
  async export(format: LogExportFormat = 'json'): Promise<LogExportResult> {
    const fileName = `ova-nequi-logs-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`;
    const content = await this.buildExportWithArchive(format);
    if (Capacitor.isNativePlatform()) {
      return { fileName, destination: await this.saveNative(fileName, content) };
    }
    this.download(fileName, content, format);
    return { fileName, destination: 'descarga del navegador' };
  }

  /** Construye el contenido exportable; separado de la escritura para poder probarlo. */
  buildExport(format: LogExportFormat): string {
    return this.formatExport(this.getEntries(), format);
  }

  /**
   * Igual que `buildExport`, pero incluye los registros que se archivaron en
   * IndexedDB cuando localStorage se llenó. Es lo que usa la exportación real.
   */
  async buildExportWithArchive(format: LogExportFormat): Promise<string> {
    const archived = await this.loadArchivedEntries();
    return this.formatExport([...archived, ...this.getEntries()], format);
  }

  private formatExport(entries: AppLogEntry[], format: LogExportFormat): string {
    const metadata = this.buildMetadata(entries);
    if (format === 'json') {
      return JSON.stringify({ metadata, entries }, null, 2);
    }
    if (format === 'csv') {
      return this.toCsv(entries);
    }
    return this.toText(metadata, entries);
  }

  // ---------------------------------------------------------------------------
  // Archivo de registros en IndexedDB
  //
  // localStorage tiene una cuota pequeña (~5-10 MB); IndexedDB permite cientos
  // de MB. Cuando localStorage se llena, los registros más antiguos se mueven
  // aquí en lugar de perderse, y la exportación los vuelve a unir en orden.
  // ---------------------------------------------------------------------------

  private archiveEntries(entries: AppLogEntry[]): void {
    if (entries.length === 0) {
      return;
    }

    this.archiveQueue = this.archiveQueue
      .then(() => this.appendToArchive(entries))
      .catch(() => undefined);
  }

  private async appendToArchive(entries: AppLogEntry[]): Promise<void> {
    const db = await this.openArchive();
    if (!db) {
      return;
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(LOG_ARCHIVE_STORE, 'readwrite');
        const store = transaction.objectStore(LOG_ARCHIVE_STORE);
        for (const entry of entries) {
          store.add(entry);
        }
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
        transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
      });
      await this.pruneArchive(db);
    } catch {
      // El diagnóstico nunca debe interrumpir la aplicación.
    } finally {
      db.close();
    }
  }

  /** Mantiene el archivo dentro del mismo límite que el log en memoria. */
  private async pruneArchive(db: IDBDatabase): Promise<void> {
    const count = await new Promise<number>((resolve, reject) => {
      const transaction = db.transaction(LOG_ARCHIVE_STORE, 'readonly');
      const request = transaction.objectStore(LOG_ARCHIVE_STORE).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
    });

    const excess = count - this.maxEntries;
    if (excess <= 0) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(LOG_ARCHIVE_STORE, 'readwrite');
      const request = transaction.objectStore(LOG_ARCHIVE_STORE).openCursor();
      let deleted = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          return;
        }
        if (deleted >= excess) {
          return;
        }
        cursor.delete();
        deleted += 1;
        cursor.continue();
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
    });
  }

  private async loadArchivedEntries(): Promise<AppLogEntry[]> {
    await this.archiveQueue;

    const db = await this.openArchive();
    if (!db) {
      return [];
    }

    try {
      return await new Promise<AppLogEntry[]>((resolve, reject) => {
        const transaction = db.transaction(LOG_ARCHIVE_STORE, 'readonly');
        const request = transaction.objectStore(LOG_ARCHIVE_STORE).getAll();
        request.onsuccess = () => resolve(request.result as AppLogEntry[]);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
      });
    } catch {
      return [];
    } finally {
      db.close();
    }
  }

  private async clearArchive(): Promise<void> {
    const db = await this.openArchive();
    if (!db) {
      return;
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(LOG_ARCHIVE_STORE, 'readwrite');
        transaction.objectStore(LOG_ARCHIVE_STORE).clear();
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
      });
    } catch {
      // Best effort: si IndexedDB no está disponible no hay nada que borrar.
    } finally {
      db.close();
    }
  }

  private openArchive(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') {
      return Promise.resolve(null);
    }

    return new Promise(resolve => {
      try {
        const request = indexedDB.open(LOG_ARCHIVE_DB, LOG_ARCHIVE_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(LOG_ARCHIVE_STORE)) {
            db.createObjectStore(LOG_ARCHIVE_STORE, { autoIncrement: true });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private buildMetadata(entries: AppLogEntry[]): LogExportMetadata {
    const counts: Record<LogLevel, number> = { debug: 0, info: 0, warn: 0, error: 0 };
    for (const entry of entries) {
      counts[entry.level] += 1;
    }
    const isNative = Capacitor.isNativePlatform();
    return {
      application: 'OVA Nequi',
      appVersion: BUILD_INFO.appVersion,
      gitCommit: BUILD_INFO.gitCommit,
      gitBranch: BUILD_INFO.gitBranch,
      exportedAt: new Date().toISOString(),
      platform: isNative ? Capacitor.getPlatform() : 'web',
      isNative,
      route: typeof location !== 'undefined' ? location.pathname : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      sessionId: this.sessionId,
      totalEntries: entries.length,
      counts
    };
  }

  private toText(metadata: LogExportMetadata, entries: AppLogEntry[]): string {
    const separator = '='.repeat(70);
    const lines: string[] = [
      'OVA Nequi - registros de diagnostico',
      `Version:    ${metadata.appVersion} (rama ${metadata.gitBranch}, commit ${metadata.gitCommit})`,
      `Exportado:  ${metadata.exportedAt}`,
      `Plataforma: ${metadata.platform}${metadata.isNative ? ' (aplicacion nativa)' : ' (navegador)'}`,
      `Ruta:       ${metadata.route}`,
      `Sesion:     ${metadata.sessionId}`,
      `Equipo:     ${metadata.userAgent}`,
      `Entradas:   ${metadata.totalEntries} (error=${metadata.counts.error}, warn=${metadata.counts.warn}, info=${metadata.counts.info}, debug=${metadata.counts.debug})`,
      separator,
      ''
    ];
    for (const entry of entries) {
      lines.push(`[${entry.timestamp}] ${entry.level.toUpperCase().padEnd(5)} ${entry.source} | ${entry.message}`);
      if (entry.route) {
        lines.push(`  ruta: ${entry.route}`);
      }
      if (entry.details) {
        lines.push('  detalles:');
        for (const line of JSON.stringify(entry.details, null, 2).split('\n')) {
          lines.push(`    ${line}`);
        }
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  private toCsv(entries: AppLogEntry[]): string {
    const rows: string[] = ['timestamp,level,source,route,message,details'];
    for (const entry of entries) {
      const details = entry.details ? JSON.stringify(entry.details) : '';
      rows.push([
        this.csvCell(entry.timestamp),
        this.csvCell(entry.level),
        this.csvCell(entry.source),
        this.csvCell(entry.route ?? ''),
        this.csvCell(entry.message),
        this.csvCell(details)
      ].join(','));
    }
    return rows.join('\r\n');
  }

  private csvCell(value: string): string {
    return `"${value.replace(/"/g, '""')}"`;
  }

  private async saveNative(fileName: string, content: string): Promise<string> {
    const path = `OVA-Nequi/${fileName}`;
    try {
      const saved = await Filesystem.writeFile({
        path,
        data: content,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true
      });
      return saved.uri;
    } catch {
      const cached = await Filesystem.writeFile({
        path: fileName,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8
      });
      return cached.uri;
    }
  }

  private download(fileName: string, content: string, format: LogExportFormat): void {
    const types: Record<LogExportFormat, string> = {
      json: 'application/json',
      txt: 'text/plain',
      csv: 'text/csv'
    };
    const blob = new Blob([content], { type: `${types[format]};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }

  private write(level: LogLevel, source: string, message: string, details?: unknown, echo = true): void {
    const entry: AppLogEntry = {
      id: `${Date.now()}-${this.createSecureId().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      level,
      source,
      message: this.truncate(message),
      details: this.sanitize(details),
      route: typeof location !== 'undefined' ? location.pathname : undefined
    };

    let entries = [...this.getEntries(), entry].slice(-this.maxEntries);
    while (entries.length > 0) {
      try {
        localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries));
        break;
      } catch {
        if (entries.length === 1) {
          break;
        }
        // Cuota llena: el bloque más antiguo se archiva en IndexedDB (para que
        // la exportación no lo pierda) y se reintenta con el resto.
        const remove = Math.max(1, Math.floor(entries.length / 4));
        this.archiveEntries(entries.slice(0, remove));
        entries = entries.slice(remove);
      }
    }

    if (!echo) {
      return;
    }

    // The echo itself is not captured again by the console hook.
    capturingConsole = true;
    try {
      if (level === 'error') {
        console.error(`[${source}] ${message}`, details);
      } else if (level === 'warn') {
        console.warn(`[${source}] ${message}`, details);
      } else if (this.devEcho && level === 'info') {
        console.info(`[${source}] ${message}`, details);
      } else if (this.devEcho && level === 'debug') {
        console.log(`[${source}] ${message}`, details);
      }
    } finally {
      capturingConsole = false;
    }
  }

  /**
   * Registra en el log los `console.error` y `console.warn` de cualquier
   * origen (por ejemplo, errores internos de Ionic), de forma que también
   * lleguen al archivo exportado y no solo a la consola del navegador.
   */
  private hookConsole(): void {
    if (consoleHooked || typeof console === 'undefined') {
      return;
    }

    consoleHooked = true;
    const originalError = console.error.bind(console);
    const originalWarn = console.warn.bind(console);
    const originalLog = console.log.bind(console);
    const originalInfo = console.info.bind(console);
    const originalDebug = console.debug ? console.debug.bind(console) : originalLog;
    console.error = (...args: unknown[]) => {
      this.captureConsole('error', args);
      originalError(...args);
    };
    console.warn = (...args: unknown[]) => {
      this.captureConsole('warn', args);
      originalWarn(...args);
    };
    console.log = (...args: unknown[]) => {
      this.captureConsole('debug', args);
      originalLog(...args);
    };
    console.info = (...args: unknown[]) => {
      this.captureConsole('info', args);
      originalInfo(...args);
    };
    console.debug = (...args: unknown[]) => {
      this.captureConsole('debug', args);
      originalDebug(...args);
    };
  }

  /**
   * Registra lo observable del Service Worker desde la pagina: registro,
   * actualizaciones, mensajes y cambios de control. Los errores internos del
   * propio script del Service Worker no pueden reenviarse sin modificarlo.
   */
  private hookServiceWorker(): void {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    const container = navigator.serviceWorker;
    const describe = (registration: ServiceWorkerRegistration) => {
      this.trace('sw', 'Service Worker disponible', {
        scope: registration.scope,
        instalando: Boolean(registration.installing),
        esperando: Boolean(registration.waiting),
        activo: Boolean(registration.active)
      });
    };

    try {
      container.addEventListener('message', event => {
        this.trace('sw', 'Mensaje del Service Worker', { data: event.data });
      });
      container.addEventListener('controllerchange', () => {
        this.trace('sw', 'El Service Worker tomó el control de la página');
      });
      container.ready.then(registration => describe(registration)).catch(error => {
        this.error('sw', 'El Service Worker no pudo activarse', error);
      });

      const originalRegister = container.register.bind(container);
      container.register = ((...args: Parameters<ServiceWorkerContainer['register']>) => {
        this.trace('sw', 'Registrando Service Worker', { script: String(args[0]) });
        return originalRegister(...args).then(registration => {
          describe(registration);
          registration.addEventListener('updatefound', () => {
            this.trace('sw', 'Nueva versión de la PWA instalándose');
          });
          return registration;
        }).catch(error => {
          this.error('sw', 'No se pudo registrar el Service Worker', error);
          throw error;
        });
      }) as ServiceWorkerContainer['register'];
    } catch (error) {
      this.warn('sw', 'No se pudo observar el Service Worker', error);
    }
  }

  /**
   * Parchea el constructor global Worker para registrar los errores que
   * ocurren dentro de un Web Worker: su contexto es aparte, pero el objeto
   * Worker de la pagina recibe sus eventos de error.
   */
  private hookWorker(): void {
    if (typeof window === 'undefined' || typeof window.Worker !== 'function') {
      return;
    }

    const OriginalWorker = window.Worker;
    const logger = this;
    window.Worker = class extends OriginalWorker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        logger.trace('worker', 'Web Worker creado', { script: String(args[0]) });
        this.addEventListener('error', event => {
          logger.error('worker', 'Error en un Web Worker', {
            message: event.message,
            file: event.filename,
            line: event.lineno
          });
        });
        this.addEventListener('messageerror', () => {
          logger.error('worker', 'Mensaje inválido de un Web Worker');
        });
      }
    } as typeof Worker;
  }

  /** Recoge los errores capturados por el script temprano de index.html. */
  private drainEarlyDiagnostics(): void {
    const holder = window as unknown as {
      __ovaEarlyDiagnostics?: Array<{ level?: string; message?: string; details?: unknown; timestamp?: string }>;
    };
    const buffer = holder.__ovaEarlyDiagnostics;
    if (!Array.isArray(buffer) || buffer.length === 0) {
      return;
    }

    for (const item of buffer.splice(0, buffer.length)) {
      const level: LogLevel = item.level === 'warn' ? 'warn' : item.level === 'info' ? 'info' : item.level === 'debug' ? 'debug' : 'error';
      const details = { ...(item.details as Record<string, unknown> | null), capturedAt: item.timestamp };
      this.write(level, 'early', item.message ?? 'Evento previo al arranque', details);
    }
  }

  private captureConsole(level: LogLevel, args: unknown[]): void {
    if (capturingConsole) {
      return;
    }

    const [first, ...rest] = args;
    const message = typeof first === 'string'
      ? first
      : first instanceof Error
        ? first.message
        : 'Mensaje de consola';
    const extra = rest.length > 0 ? rest : (typeof first === 'string' ? [] : [first]);
    const details = extra.length > 0 ? { args: extra } : undefined;
    this.write(level, 'console', message, details, false);
  }

  private sanitize(value: unknown): Record<string, unknown> | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (value instanceof Error) {
      return {
        name: value.name,
        message: this.truncate(value.message),
        stack: this.truncate(value.stack ?? '')
      };
    }

    if (typeof value !== 'object' || value === null) {
      return { value: this.truncate(String(value)) };
    }

    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = REDACTED_KEYS.test(key)
        ? '[REDACTED]'
        : typeof item === 'object' && item !== null
          ? this.sanitize(item)
          : this.truncate(String(item));
    }
    return result;
  }

  private truncate(value: string): string {
    return value.length > 1000 ? `${value.slice(0, 1000)}…` : value;
  }

  private getOrCreateSessionId(): string {
    const key = DIAGNOSTIC_KEYS.session;
    const existing = localStorage.getItem(key);
    if (existing) {
      return existing;
    }

    const id = this.createSecureId();
    localStorage.setItem(key, id);
    return id;
  }

  /**
   * Genera un identificador único usando el PRNG criptográfico del navegador.
   *
   * `crypto.randomUUID()` solo está disponible en contextos seguros (HTTPS o
   * localhost), por lo que se usa `crypto.getRandomValues()` como alternativa
   * segura cuando aquél no existe. `Math.random()` se ha eliminado por completo
   * para no exponer un valor predecible en un contexto de sesión.
   */
  private createSecureId(): string {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }

      if (typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      }
    }

    // Sin Web Crypto (entornos de test muy restringidos): se usa un contador
    // monotónico en lugar de un generador pseudorandom predecible.
    this.fallbackIdCounter += 1;
    return `${Date.now()}-${this.fallbackIdCounter}`;
  }

  private registerGlobalListeners(): void {
    if (this.listenersRegistered || typeof window === 'undefined') {
      return;
    }

    this.listenersRegistered = true;
    this.hookConsole();
    this.hookServiceWorker();
    this.hookWorker();
    this.drainEarlyDiagnostics();
    window.addEventListener('error', event => {
      this.error('window', event.message || 'Error global del navegador', event.error);
    });
    window.addEventListener('unhandledrejection', event => {
      this.error('window', 'Promesa rechazada sin manejar', event.reason);
    });
    this.info('app', 'Sistema de diagnóstico inicializado', { sessionId: this.sessionId });
  }
}

@Injectable()
export class GlobalErrorHandler implements ErrorHandler {
  private readonly logger = inject(LoggingService);

  handleError(error: unknown): void {
    this.logger.error('angular', 'Error no controlado de Angular', error);
  }
}
