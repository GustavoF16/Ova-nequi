import { SUPABASE_ENV } from './supabase-env';

export const environment = {
  production: true,
  apiUrl: SUPABASE_ENV.apiUrl,
  apiKey: SUPABASE_ENV.apiKey,
  remoteSyncEnabled: true
};
