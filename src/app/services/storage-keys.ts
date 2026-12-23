import { APP_ENV } from '../../environments/supabase-env';

/**
 * Prefijo del almacenamiento local del ambiente (`ova-nequi:<ambiente>:`).
 * Lo genera scripts/generate-supabase-env.mjs desde supabase/environments.json:
 * Integration y Laboratory no comparten claves con producción (main) ni entre sí.
 */
export const ENVIRONMENT_KEY_PREFIX = APP_ENV.keyPrefix;

/** Aplica el prefijo del ambiente a una clave lógica de almacenamiento. */
export const storageKey = (key: string): string => `${ENVIRONMENT_KEY_PREFIX}${key}`;

/**
 * Claves del sistema de logs de diagnóstico. Van prefijadas para que los logs
 * de un ambiente no se mezclen con los de otro en el mismo navegador o APK.
 */
export const DIAGNOSTIC_KEYS = {
  logs: storageKey('ova-nequi-diagnostic-logs'),
  devEcho: storageKey('ova-nequi-dev-echo'),
  session: storageKey('ova-nequi-diagnostic-session'),
  archiveDb: storageKey('ova-nequi-diagnostic-logs-archive')
} as const;
