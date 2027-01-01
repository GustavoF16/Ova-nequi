// Integración del deep link de recuperación con Capacitor.
// Se llama una vez al arrancar la app (main.ts / AppComponent).
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SupabaseAuthGateway } from '../services/supabase-auth.gateway';
import { Router } from '@angular/router';

export function registrarRecuperacionDeepLink(router: Router): void {
  if (!Capacitor.isNativePlatform()) return;
  const consumir = async (url: string) => {
    const ok = await SupabaseAuthGateway.prototype.consumirUrlDeRecuperacion.call(
      new SupabaseAuthGateway(),
      url
    );
    if (ok) await router.navigateByUrl('/recuperar');
  };
  App.addListener('appUrlOpen', (event) => {
    if (event.url) void consumir(event.url);
  });
  // La app puede haberse lanzado por el deep link: procesarlo al arrancar.
  void App.getLaunchUrl().then((res) => {
    if (res?.url) void consumir(res.url);
  });
}
