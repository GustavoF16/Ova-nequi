import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { AuthRemoteService } from '../../services/auth-remote.service';
import { StorageService } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
import { isStrongPassword, PASSWORD_REQUIREMENTS } from '../../utils/password';

/**
 * A4 — Recuperación de contraseña (reset por email).
 *
 * Supabase Auth envía el enlace al correo; al abrirlo con `type=recovery`,
 * supabase-js crea una sesión de recuperación. Esta página pide la nueva
 * contraseña, la actualiza primero en Supabase (`updateUser`) y, si el perfil
 * local existe en este dispositivo, alinea su hash; después cierra la sesión de
 * recuperación y vuelve al login.
 */
@Component({
  selector: 'app-recuperar',
  templateUrl: 'recuperar.page.html',
  styleUrls: ['recuperar.page.scss'],
  standalone: true,
  imports: [IONIC_COMPONENTS, FormsModule, RouterModule]
})
export class RecuperarPage implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private authRemote = inject(AuthRemoteService);
  private storageService = inject(StorageService);
  private loggingService = inject(LoggingService);

  readonly password = signal('');
  readonly confirmPassword = signal('');
  readonly mensaje = signal('');
  readonly procesando = signal(false);
  readonly sesionValida = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      const sesion = await this.authRemote.sesionRemota();
      if (sesion?.userId) {
        this.sesionValida.set(true);
        this.limpiarUrl();
      } else {
        this.sesionValida.set(false);
        this.mensaje.set(
          '⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».'
        );
      }
    } catch {
      this.sesionValida.set(false);
      this.mensaje.set(
        '⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».'
      );
    }

    // Deep link (APK): si llega otro enlace mientras la página ya está abierta,
    // se revalida la sesión y se limpia el estado anterior.
    this.route.queryParams.subscribe(() => {
      void this.revalidarSesionPorDeepLink();
    });
  }

  private async revalidarSesionPorDeepLink(): Promise<void> {
    const errorParam = this.route.snapshot.queryParamMap.get('error');
    if (errorParam === 'expired' || errorParam === 'invalid') {
      this.sesionValida.set(false);
      this.password.set('');
      this.confirmPassword.set('');
      this.mensaje.set(
        '⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».'
      );
      return;
    }
    if (this.route.snapshot.queryParamMap.get('revalidar') === '1') {
      // Llegó un enlace nuevo: se revalida la sesión y se limpia el estado anterior.
      this.password.set('');
      this.confirmPassword.set('');
      try {
        const sesion = await this.authRemote.sesionRemota();
        this.sesionValida.set(!!sesion?.userId);
        if (!sesion?.userId) {
          this.mensaje.set('⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».');
        } else {
          this.mensaje.set('');
        }
      } catch {
        this.sesionValida.set(false);
        this.mensaje.set('⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo desde «¿Olvidaste tu contraseña?».');
      }
    }
  }

  private limpiarUrl(): void {
    try {
      if (typeof window !== 'undefined' && window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // No crítico: limpiar el hash es solo higiene del enlace.
    }
  }

  async restablecer(): Promise<void> {
    if (this.procesando()) {
      return;
    }

    const nueva = this.password().trim();
    const confirmacion = this.confirmPassword().trim();

    if (!nueva || !confirmacion) {
      this.mensaje.set('⚠️ Ingresa la nueva contraseña y su confirmación');
      return;
    }

    if (!isStrongPassword(nueva)) {
      this.mensaje.set(`⚠️ Usa ${PASSWORD_REQUIREMENTS}`);
      return;
    }

    if (nueva !== confirmacion) {
      this.mensaje.set('⚠️ Las contraseñas no coinciden');
      return;
    }

    this.procesando.set(true);
    try {
      const sesion = await this.authRemote.sesionRemota();
      if (!sesion?.userId) {
        this.sesionValida.set(false);
        this.mensaje.set('⚠️ El enlace de recuperación no es válido o expiró. Solicita uno nuevo.');
        return;
      }

      // Remoto primero (updateUser con la sesión de recuperación).
      const estado = await this.authRemote.cambiarPasswordRemoto(nueva);

      if (estado === 'LOCAL_PENDIENTE') {
        // Si el perfil local existe en este dispositivo, se alinea su hash.
        if (sesion.email) {
          await this.storageService.actualizarPasswordLocalTrasRecuperacion(sesion.email, nueva);
        }
        await this.authRemote.cerrarSesionRemota();
        this.loggingService.trace('recuperar', 'Contraseña restablecida', { email: sesion.email ?? null });
        this.mensaje.set('✅ Contraseña restablecida correctamente. Ahora inicia sesión con la nueva contraseña.');
        setTimeout(() => {
          void this.router.navigate(['/login']);
        }, 1500);
        return;
      }

      if (estado === 'DESCONOCIDO') {
        this.loggingService.trace('recuperar', 'Cambio de contraseña sin confirmar', { email: sesion.email ?? null });
        this.mensaje.set('⚠️ No se pudo confirmar el cambio con la nube. Inténtalo de nuevo.');
        return;
      }

      this.loggingService.trace('recuperar', 'Supabase rechazó el cambio de contraseña', { email: sesion.email ?? null });
      this.mensaje.set('⚠️ No se pudo restablecer la contraseña. Solicita un nuevo enlace.');
    } catch (error) {
      this.loggingService.error(
        'recuperar',
        'Error al restablecer la contraseña',
        error instanceof Error ? error.message : String(error)
      );
      this.mensaje.set('❌ No se pudo restablecer la contraseña. Inténtalo de nuevo.');
    } finally {
      this.procesando.set(false);
    }
  }

  irALogin(): void {
    void this.router.navigate(['/login']);
  }
}
