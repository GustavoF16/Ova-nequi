import { Component, inject, OnInit, signal } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { StorageService } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
import { AuthRemoteService, VinculacionEstado } from '../../services/auth-remote.service';
import { isValidEmail } from '../../utils/email';

@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  styleUrls: ['login.page.scss'],
  standalone: true,
  imports: [IONIC_COMPONENTS, FormsModule, RouterModule]
})
export class LoginPage implements OnInit {
  private router = inject(Router);
  private storageService = inject(StorageService);
  private loggingService = inject(LoggingService);
  private authRemote = inject(AuthRemoteService);

  readonly email = signal('');
  readonly password = signal('');
  readonly mensaje = signal('');
  readonly recuperando = signal(false);

  /**
   * Última vinculación remota lanzada (5.1). La navegación a /home NO espera
   * Supabase; las pruebas esperan esta promesa para asertar el estado.
   */
  ultimaVinculacion: Promise<VinculacionEstado | null> = Promise.resolve(null);

  ngOnInit(): void {
    void this.cargarLogin().catch(error =>
      console.error('No se pudo cargar el inicio de sesión guardado', error)
    );
  }

  async cargarLogin() {
    const login = await this.storageService.loadLogin();

    if (login) {
      this.email.set(login.email);
    }
  }

  async login() {
    const email = this.email().trim().toLowerCase();
    const password = this.password().trim();
    this.loggingService.trace('login', 'Intento de inicio de sesión', { email });

    if (!email || !password) {
      this.mensaje.set('⚠️ Ingresa correo y contraseña');
      return;
    }

    if (!isValidEmail(email)) {
      this.mensaje.set('⚠️ Ingresa un correo electrónico válido');
      return;
    }

    const profile = await this.storageService.loadUserProfile(email);

    if (!profile) {
      this.mensaje.set('⚠️ Usuario no encontrado. Regístrate primero.');
      return;
    }

    let ok = false;

    if (profile.passwordHash && profile.salt) {
      ok = await this.storageService.verifyPassword(
        password,
        profile.salt,
        profile.passwordHash
      );
    } else if (profile.password) {
      if (profile.password === password) {
        const { salt, hash } =
          await this.storageService.hashPassword(password);

        await this.storageService.saveUserProfile({
          ...profile,
          email,
          passwordHash: hash,
          salt,
          password: undefined
        });

        ok = true;
      }
    }

    if (!ok) {
      this.mensaje.set('⚠️ Contraseña incorrecta. Intenta de nuevo.');
      return;
    }

    await this.storageService.saveLogin({ email });
    this.loggingService.trace('login', 'Sesión iniciada', { email, ruta: '/home' });

    // 5.1 — Vinculación remota best-effort: la contraseña viaja a Supabase
    // SOLO después de validarla localmente, y la navegación a /home NO espera
    // a Supabase (D6: login sin red local). El estado resultante
    // (VINCULADA | RESTRINGIDO | PENDIENTE) se registra sin datos sensibles.
    this.ultimaVinculacion = this.vincularRemoto(email, password);

    await this.router.navigate(['/home']);
  }

  /**
   * A4 — Recuperación de contraseña: solicita a Supabase Auth el correo con el
   * enlace para restablecerla.
   * La respuesta es neutra (no se revela si el correo está registrado).
   */
  async recuperarContrasena(): Promise<void> {
    const email = this.email().trim().toLowerCase();

    if (!email || !isValidEmail(email)) {
      this.mensaje.set('⚠️ Ingresa tu correo electrónico para recuperar la contraseña');
      return;
    }

    if (this.recuperando()) {
      return;
    }

    this.recuperando.set(true);
    try {
      this.loggingService.trace('login', 'Solicitud de recuperación de contraseña', { email });
      const enviado = await this.authRemote.solicitarRecuperacionPassword(email);
      this.mensaje.set(enviado
        ? '✅ Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.'
        : '⚠️ No se pudo enviar el correo de recuperación. Intenta de nuevo más tarde.');
    } catch (error) {
      this.loggingService.trace('login', 'Solicitud de recuperación fallida', {
        motivo: error instanceof Error ? error.message : String(error)
      });
      this.mensaje.set('⚠️ No se pudo enviar el correo de recuperación. Intenta de nuevo más tarde.');
    } finally {
      this.recuperando.set(false);
    }
  }

  /**
   * Vincula la cuenta remota sin bloquear el login (5.1):
   *  signIn → OK = VINCULADA; falla → signUp SIN inferir del error de signIn;
   *  "ya existe" = RESTRINGIDO (aviso no bloqueante, nunca sobrescribe);
   *  red/rate-limit/desconocido = PENDIENTE. Un fallo inesperado jamás
   *  revierte la sesión local ya abierta.
   */
  private async vincularRemoto(email: string, password: string): Promise<VinculacionEstado | null> {
    try {
      const estado = await this.authRemote.vincular(email, password);

      if (estado === 'RESTRINGIDO') {
        this.mensaje.set('⚠️ Tu cuenta requiere registrarse de nuevo.');
      }

      if (estado === 'VINCULADA') {
        // R2 (5.4): al vincular se guarda el UUID y se dispara el flush de la
        // cola que quedó pendiente (R1). Best-effort: no bloquea el login.
        void this.storageService.flushPendingSyncQueue();
      }

      this.loggingService.trace('login', 'Vinculación remota intentada', { email, estado });
      return estado;
    } catch (error) {
      this.loggingService.trace('login', 'Vinculación remota omitida', {
        motivo: error instanceof Error ? error.message : String(error)
      });
      return null;
    }
  }
}