import { Component, inject, ChangeDetectorRef, OnInit } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { StorageService } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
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
  private changeDetector = inject(ChangeDetectorRef);

  email: string = '';
  password: string = '';
  mensaje: string = '';

  ngOnInit(): void {
    void this.cargarLogin().catch(error =>
      console.error('No se pudo cargar el inicio de sesión guardado', error)
    );
  }

  async cargarLogin() {
    const login = await this.storageService.loadLogin();

    if (login) {
      this.email = login.email;
    }
    this.changeDetector.markForCheck();
  }

  async login() {
    const email = this.email.trim().toLowerCase();
    const password = this.password.trim();
    this.loggingService.trace('login', 'Intento de inicio de sesión', { email });

    if (!email || !password) {
      this.mensaje = '⚠️ Ingresa correo y contraseña';
      return;
    }

    if (!isValidEmail(email)) {
      this.mensaje = '⚠️ Ingresa un correo electrónico válido';
      return;
    }

    const profile = await this.storageService.loadUserProfile(email);

    if (!profile) {
      this.mensaje = '⚠️ Usuario no encontrado. Regístrate primero.';
      this.changeDetector.markForCheck();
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
      this.mensaje = '⚠️ Contraseña incorrecta. Intenta de nuevo.';
      this.changeDetector.markForCheck();
      return;
    }

    await this.storageService.saveLogin({ email });
    this.loggingService.trace('login', 'Sesión iniciada', { email, ruta: '/home' });
    this.changeDetector.markForCheck();

    await this.router.navigate(['/home']);
  }
}