import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { StorageService, AppSettings } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
import { isValidEmail } from '../../utils/email';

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
  private changeDetector = inject(ChangeDetectorRef);

  nombre: string = '';
  apellido: string = '';
  cedula: string = '';
  email: string = '';
  password: string = '';
  confirmPassword: string = '';

  modoOscuro: boolean = false;
  tamanoTexto: 'pequeno' | 'medio' | 'grande' = 'medio';
  mensaje: string = '';

  async register() {
    try {
      const nombre = this.nombre.trim();
      const apellido = this.apellido.trim();
      const cedula = this.cedula.trim();
      const email = this.email.trim().toLowerCase();
      const password = this.password.trim();
      const confirmPassword = this.confirmPassword.trim();
      this.loggingService.trace('register', 'Intento de registro', {
        campos: ['nombre', 'apellido', 'cedula', 'email', 'password', 'confirmPassword'],
        email,
        cedula
      });

      if (!nombre || !apellido || !cedula) {
        this.mensaje = '⚠️ Ingresa nombre, apellido y cédula';
        return;
      }

      if (!email || !password || !confirmPassword) {
        this.mensaje = '⚠️ Ingresa correo y contraseña';
        return;
      }

      if (!isValidEmail(email)) {
        this.mensaje = '⚠️ Ingresa un correo electrónico válido';
        return;
      }

      if (!/^\d{6,10}$/.test(cedula)) {
        this.mensaje = '⚠️ La cédula debe tener entre 6 y 10 dígitos';
        return;
      }

      if (!this.isStrongPassword(password)) {
        this.mensaje = '⚠️ Usa mínimo 8 caracteres, una mayúscula, una minúscula y un número';
        return;
      }

      if (password !== confirmPassword) {
        this.mensaje = '⚠️ Las contraseñas no coinciden';
        return;
      }

      const existingUser = await this.storageService.loadUserProfile(email);

      if (existingUser) {
        this.mensaje = '⚠️ Este usuario ya existe. Inicia sesión.';
        this.changeDetector.markForCheck();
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
        modoOscuro: this.modoOscuro,
        tamanoTexto: this.tamanoTexto
      };

      await this.storageService.saveSettingsForUser(email, settings);

      this.mensaje = '✅ Cuenta creada correctamente. Ahora inicia sesión.';
      this.loggingService.trace('register', 'Cuenta creada', { email, ruta: '/login' });
      this.changeDetector.markForCheck();

      setTimeout(() => {
        void this.router.navigate(['/login']);
      }, 1500);

    } catch (error) {
      this.loggingService.error(
        'register',
        'No se pudo crear la cuenta',
        error instanceof Error ? error.message : String(error)
      );
      this.mensaje = '❌ No se pudo crear la cuenta. Inténtalo de nuevo.';
      this.changeDetector.markForCheck();
    }
  }

  goToLogin() {
    void this.router.navigate(['/login']);
  }

  private isStrongPassword(password: string): boolean {
    return password.length >= 8
      && /[A-Z]/.test(password)
      && /[a-z]/.test(password)
      && /\d/.test(password);
  }
}