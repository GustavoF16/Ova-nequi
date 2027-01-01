import { describe, expect, it, vi } from 'vitest';
import { SupabaseAuthGateway } from '../services/supabase-auth.gateway';

describe('SupabaseAuthGateway — recuperación con deep link (A4 APK)', () => {
  it('parsea el fragmento de la URL de retorno de Supabase', () => {
    const url = 'ovanequi://recuperar#access_token=abc123&refresh_token=xyz789&type=recovery';
    expect(SupabaseAuthGateway.parsearUrlDeRecuperacion(url)).toEqual({
      accessToken: 'abc123',
      refreshToken: 'xyz789',
      type: 'recovery'
    });
  });

  it('devuelve null si no hay access_token', () => {
    const url = 'ovanequi://recuperar#type=recovery';
    expect(SupabaseAuthGateway.parsearUrlDeRecuperacion(url)).toBeNull();
  });

  it('en web usa redirectTo con el origen actual', () => {
    const original = (globalThis as any).Capacitor;
    (globalThis as any).Capacitor = { isNativePlatform: () => false };
    const url = SupabaseAuthGateway.redirectUrlDeRecuperacion();
    expect(url).toContain('/recuperar');
    expect(url).not.toBe('ovanequi://recuperar');
    (globalThis as any).Capacitor = original;
  });

  it('en nativo usa el esquema propio ovanequi://recuperar', () => {
    const original = (globalThis as any).Capacitor;
    (globalThis as any).Capacitor = { isNativePlatform: () => true };
    expect(SupabaseAuthGateway.redirectUrlDeRecuperacion()).toBe('ovanequi://recuperar');
    (globalThis as any).Capacitor = original;
  });
});
