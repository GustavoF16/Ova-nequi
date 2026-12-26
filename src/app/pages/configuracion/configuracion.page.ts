import { Component, inject, OnInit, signal } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { StorageService, AppSettings } from '../../services/storage.service';
import { LoggingService, LogExportFormat } from '../../services/logging.service';
import { isStrongPassword, PASSWORD_REQUIREMENTS } from '../../utils/password';

// El tamaño se guarda en español ('pequeno' | 'medio' | 'grande'), pero las
// clases CSS de global.scss son text-small | text-medium | text-large.
const TEXT_SIZE_CLASSES: Record<AppSettings['tamanoTexto'], string> = {
  pequeno: 'text-small',
  medio: 'text-medium',
  grande: 'text-large'
};

@Component({
  selector: 'app-configuracion',
  templateUrl: 'configuracion.page.html',
  standalone: true,
  imports: [
    IONIC_COMPONENTS,
    FormsModule,
    RouterModule
  ]
})
export class ConfiguracionPage implements OnInit {
  private storageService = inject(StorageService);
  private loggingService = inject(LoggingService);

  readonly modoOscuro = signal(false);

  readonly tamanoTexto = signal<'pequeno' | 'medio' | 'grande'>('medio');

  readonly mensaje = signal('');

  readonly ecoDepuracion = signal(false);

  readonly contrasenaActual = signal('');
  readonly nuevaContrasena = signal('');
  readonly confirmarNuevaContrasena = signal('');
  readonly mensajeContrasena = signal('');
  readonly cambiandoContrasena = signal(false);

  ngOnInit(): void {
    this.ecoDepuracion.set(this.loggingService.isDevEchoEnabled());
    void this.cargarConfiguracion().catch(error =>
      console.error('No se pudo cargar la configuración', error)
    );
  }

  async cargarConfiguracion() {
    const login = await this.storageService.loadLogin();
    let settings = null;

    if (login && login.email) {
      settings = await this.storageService.loadSettingsForUser(login.email);
    }

    // Fallback to global settings
    if (!settings) {
      settings = await this.storageService.loadSettings();
    }

    if (settings) {
      this.modoOscuro.set(settings.modoOscuro);
      this.tamanoTexto.set(settings.tamanoTexto);
      this.aplicarConfiguracion(settings);
    }
  }

  async cambiarModo() {

    const settings: AppSettings = {
      modoOscuro: this.modoOscuro(),
      tamanoTexto: this.tamanoTexto()
    };

    const login = await this.storageService.loadLogin();
    if (login && login.email) {
      await this.storageService.saveSettingsForUser(login.email, settings);
    } else {
      await this.storageService.saveSettings(settings);
    }

    this.aplicarConfiguracion(settings);
    this.mensaje.set(this.modoOscuro() ? '🌙 Modo oscuro activado' : '☀️ Modo claro activado');
  }

  async cambiarTexto() {

    const settings: AppSettings = {
      modoOscuro: this.modoOscuro(),
      tamanoTexto: this.tamanoTexto()
    };

    const login = await this.storageService.loadLogin();
    if (login && login.email) {
      await this.storageService.saveSettingsForUser(login.email, settings);
    } else {
      await this.storageService.saveSettings(settings);
    }

    this.aplicarConfiguracion(settings);
    this.mensaje.set('🔤 Tamaño de texto cambiado');

  }

  async cambiarContrasena(): Promise<void> {
    if (this.cambiandoContrasena()) {
      return;
    }

    const actual = this.contrasenaActual().trim();
    const nueva = this.nuevaContrasena().trim();
    const confirmacion = this.confirmarNuevaContrasena().trim();

    if (!actual || !nueva || !confirmacion) {
      this.mensajeContrasena.set('⚠️ Ingresa la contraseña actual y la nueva');
      return;
    }

    if (!isStrongPassword(nueva)) {
      this.mensajeContrasena.set(`⚠️ Usa ${PASSWORD_REQUIREMENTS}`);
      return;
    }

    if (nueva !== confirmacion) {
      this.mensajeContrasena.set('⚠️ Las contraseñas nuevas no coinciden');
      return;
    }

    this.cambiandoContrasena.set(true);
    try {
      const login = await this.storageService.loadLogin();
      if (!login?.email) {
        this.mensajeContrasena.set('⚠️ Debes iniciar sesión para cambiar tu contraseña');
        return;
      }

      const result = await this.storageService.changePassword(login.email, actual, nueva);
      if (result === 'usuario-no-encontrado') {
        this.mensajeContrasena.set('⚠️ Usuario no encontrado. Inicia sesión de nuevo.');
      } else if (result === 'contrasena-actual-incorrecta') {
        this.mensajeContrasena.set('⚠️ La contraseña actual no es correcta');
      } else if (result === 'contrasena-debil') {
        this.mensajeContrasena.set(`⚠️ Usa ${PASSWORD_REQUIREMENTS}`);
      } else {
        this.contrasenaActual.set('');
        this.nuevaContrasena.set('');
        this.confirmarNuevaContrasena.set('');
        this.mensajeContrasena.set('✅ Contraseña actualizada correctamente');
        this.loggingService.trace('password', 'Contraseña actualizada', { email: login.email });
      }
    } catch (error) {
      this.mensajeContrasena.set('❌ No se pudo cambiar la contraseña. Inténtalo de nuevo.');
      this.loggingService.error(
        'password',
        'No se pudo cambiar la contraseña',
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      this.cambiandoContrasena.set(false);
    }
  }

  async exportarLogs(formato: LogExportFormat = 'json'): Promise<void> {
    try {
      const result = await this.loggingService.export(formato);
      this.mensaje.set(`📄 Registros exportados (${formato.toUpperCase()}): ${result.destination}`);
    } catch (error) {
      this.mensaje.set('⚠️ No se pudieron exportar los registros');
      this.loggingService.error('logs', 'No se pudieron exportar los registros', error);
    }
  }

  limpiarLogs(): void {
    this.loggingService.clear();
    this.mensaje.set('🧹 Registros de diagnóstico eliminados');
  }

  cambiarEcoDepuracion(): void {
    this.loggingService.setDevEcho(this.ecoDepuracion());
    this.mensaje.set(this.ecoDepuracion()
      ? '🐞 Eco de depuración activado (visible en logcat)'
      : 'Eco de depuración desactivado');
  }

  private aplicarConfiguracion(settings: AppSettings) {
    document.body.classList.toggle('dark', settings.modoOscuro);
    document.body.classList.remove('text-small', 'text-medium', 'text-large');
    document.body.classList.add(TEXT_SIZE_CLASSES[settings.tamanoTexto] ?? 'text-medium');
  }

}
