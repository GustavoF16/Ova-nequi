import { Component, inject, ChangeDetectorRef, OnInit } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { StorageService, AppSettings } from '../../services/storage.service';
import { LoggingService, LogExportFormat } from '../../services/logging.service';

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
  private changeDetector = inject(ChangeDetectorRef);

  modoOscuro: boolean = false;

  tamanoTexto: 'pequeno' | 'medio' | 'grande' = 'medio';

  mensaje: string = '';

  ecoDepuracion: boolean = false;

  ngOnInit(): void {
    this.ecoDepuracion = this.loggingService.isDevEchoEnabled();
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
      this.modoOscuro = settings.modoOscuro;
      this.tamanoTexto = settings.tamanoTexto;
      this.aplicarConfiguracion(settings);
    }
    this.changeDetector.markForCheck();
  }

  async cambiarModo() {

    const settings: AppSettings = {
      modoOscuro: this.modoOscuro,
      tamanoTexto: this.tamanoTexto
    };

    const login = await this.storageService.loadLogin();
    if (login && login.email) {
      await this.storageService.saveSettingsForUser(login.email, settings);
    } else {
      await this.storageService.saveSettings(settings);
    }

    this.aplicarConfiguracion(settings);
    this.mensaje = this.modoOscuro ? '🌙 Modo oscuro activado' : '☀️ Modo claro activado';
    this.changeDetector.markForCheck();
  }

  async cambiarTexto() {

    const settings: AppSettings = {
      modoOscuro: this.modoOscuro,
      tamanoTexto: this.tamanoTexto
    };

    const login = await this.storageService.loadLogin();
    if (login && login.email) {
      await this.storageService.saveSettingsForUser(login.email, settings);
    } else {
      await this.storageService.saveSettings(settings);
    }

    this.aplicarConfiguracion(settings);
    this.mensaje = '🔤 Tamaño de texto cambiado';
    this.changeDetector.markForCheck();

  }

  async exportarLogs(formato: LogExportFormat = 'json'): Promise<void> {
    try {
      const result = await this.loggingService.export(formato);
      this.mensaje = `📄 Registros exportados (${formato.toUpperCase()}): ${result.destination}`;
    } catch (error) {
      this.mensaje = '⚠️ No se pudieron exportar los registros';
      this.loggingService.error('logs', 'No se pudieron exportar los registros', error);
    }
    this.changeDetector.markForCheck();
  }

  limpiarLogs(): void {
    this.loggingService.clear();
    this.mensaje = '🧹 Registros de diagnóstico eliminados';
  }

  cambiarEcoDepuracion(): void {
    this.loggingService.setDevEcho(this.ecoDepuracion);
    this.mensaje = this.ecoDepuracion
      ? '🐞 Eco de depuración activado (visible en logcat)'
      : 'Eco de depuración desactivado';
    this.changeDetector.markForCheck();
  }

  private aplicarConfiguracion(settings: AppSettings) {
    document.body.classList.toggle('dark', settings.modoOscuro);
    document.body.classList.remove('text-small', 'text-medium', 'text-large');
    document.body.classList.add(`text-${settings.tamanoTexto}`);
  }

}
