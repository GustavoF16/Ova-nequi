// Integración del deep link de recuperación con Capacitor.
// Se llama una vez al arrancar la app (main.ts / AppComponent).
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SupabaseAuthGateway } from '../services/supabase-auth.gateway';
import { Router } from '@angular/router';

export function registrarRecuperacionDeepLink(router: Router): void {
  if (!Capacitor.isNativePlatform()) return;
  const gateway = new SupabaseAuthGateway();
  // Cada navegación lleva un identificador distinto: si la URL no cambia,
  // queryParams no vuelve a emitir y la página no revalidaría la sesión.
  let entrada = 0;
  const consumir = async (url: string) => {
    const ok = await gateway.consumirUrlDeRecuperacion(url);
    if (ok) {
      // Revalida incluso si ya está en /recuperar (onSameUrlNavigation='reload').
      await router.navigateByUrl(`/recuperar?revalidar=1&entrada=${++entrada}`, { onSameUrlNavigation: 'reload' });
    } else {
      // Enlace caducado o tokens inválidos: no se descarta en silencio; la
      // página muestra el aviso y la opción de solicitar otro enlace.
      await router.navigateByUrl(`/recuperar?error=expired&entrada=${++entrada}`, { onSameUrlNavigation: 'reload' });
    }
  };
  App.addListener('appUrlOpen', (event) => {
    if (event.url) void consumir(event.url);
  });
  void App.getLaunchUrl().then((res) => {
    if (res?.url) void consumir(res.url);
  });
}
