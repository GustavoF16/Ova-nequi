import { Component, inject, signal } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { StorageService, AppSettings } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
import { AuthRemoteService } from '../../services/auth-remote.service';
import { isValidEmail } from '../../utils/email';
import { isStrongPassword, PASSWORD_REQUIREMENTS } from '../../utils/password';

@Component({
  selector: 'app-register',
  templateUrl: 'register.page.html',
  styleUrls: ['register.page.scss'],
  standalone: true,
  imports: [IONIC_COMPONENTS, FormsModule, RouterModule]
})
export class RegisterPage {
  private router = inject(Router);
  private storageService = inject(StorageService);
  private loggingService = inject(LoggingService);
  private authRemote = inject(AuthRemoteService);

  readonly nombre = signal('');
  readonly apellido = signal('');
  readonly cedula = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly confirmPassword = signal('');

  readonly modoOscuro = signal(false);
  readonly tamanoTexto = signal<'pequeno' | 'medio' | 'grande'>('medio');
  readonly mensaje = signal('');

  async register() {
    try {
      const nombre = this.nombre().trim();
      const apellido = this.apellido().trim();
      const cedula = this.cedula().trim();
      const email = this.email().trim().toLowerCase();
      const password = this.password().trim();
      const confirmPassword = this.confirmPassword().trim();
      this.loggingService.trace('register', 'Intento de registro', {
        campos: ['nombre', 'apellido', 'cedula', 'email', 'password', 'confirmPassword'],
        email,
        cedula
      });

      if (!nombre || !apellido || !cedula) {
        this.mensaje.set('⚠️ Ingresa nombre, apellido y cédula');
        return;
      }

      if (!email || !password || !confirmPassword) {
        this.mensaje.set('⚠️ Ingresa correo y contraseña');
        return;
      }

      if (!isValidEmail(email)) {
        this.mensaje.set('⚠️ Ingresa un correo electrónico válido');
        return;
      }

      if (!/^\d{6,10}$/.test(cedula)) {
        this.mensaje.set('⚠️ La cédula debe tener entre 6 y 10 dígitos');
        return;
      }

      if (!isStrongPassword(password)) {
        this.mensaje.set(`⚠️ Usa ${PASSWORD_REQUIREMENTS}`);
        return;
      }

      if (password !== confirmPassword) {
        this.mensaje.set('⚠️ Las contraseñas no coinciden');
        return;
      }

      const existingUser = await this.storageService.loadUserProfile(email);

      if (existingUser) {
        this.mensaje.set('⚠️ Este usuario ya existe. Inicia sesión.');
        return;
      }

      const { salt, hash } = await this.storageService.hashPassword(password);

      await this.storageService.saveUserProfile({
        nombre,
        apellido,
        cedula,
        email,
        passwordHash: hash,
        salt
      });

      const settings: AppSettings = {
        modoOscuro: this.modoOscuro(),
        tamanoTexto: this.tamanoTexto()
      };

      await this.storageService.saveSettingsForUser(email, settings);

      // Vinculación remota BEST-EFFORT (5.1, D1): signUp con red, sin cambiar
      // el mensaje ni la navegación de hoy. Nunca lanza ni bloquea el registro
      // local: VINCULADA | RESTRINGIDO | PENDIENTE (la contraseña viaja a
      // Supabase Auth solo aquí, después de validarla localmente).
      await this.vincularRemoto(email, password);

      this.mensaje.set('✅ Cuenta creada correctamente. Ahora inicia sesión.');
      this.loggingService.trace('register', 'Cuenta creada', { email, ruta: '/login' });

      setTimeout(() => {
        void this.router.navigate(['/login']);
      }, 1500);

    } catch (error) {
      this.loggingService.error(
        'register',
        'No se pudo crear la cuenta',
        error instanceof Error ? error.message : String(error)
      );
      this.mensaje.set('❌ No se pudo crear la cuenta. Inténtalo de nuevo.');
    }
  }

  goToLogin() {
    void this.router.navigate(['/login']);
  }

  /**
   * Mejora best-effort del registro (5.1): intenta crear la cuenta remota y
   * registra SOLO el estado resultante (sin contraseñas ni tokens).
   * Si algo falla, el registro local ya está hecho y el mensaje no cambia.
   */
  private async vincularRemoto(email: string, password: string): Promise<void> {
    try {
      const estado = await this.authRemote.altaCuenta(email, password);
      this.loggingService.trace('register', 'Vinculación remota intentada', { email, estado });
    } catch (error) {
      // Best-effort: un fallo inesperado jamás revierte el registro local.
      this.loggingService.trace('register', 'Vinculación remota omitida', {
        motivo: error instanceof Error ? error.message : String(error)
      });
    }
  }
}