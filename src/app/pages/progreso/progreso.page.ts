import { Component, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { StorageService, UserProgressMap } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

@Component({
  selector: 'app-progreso',
  templateUrl: 'progreso.page.html',
  styleUrls: ['progreso.page.scss'],
  standalone: true,
  imports: [
    IONIC_COMPONENTS,
    CommonModule,
    RouterModule
  ]
})
export class ProgresoPage implements OnInit {

  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir la página.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });

  readonly progreso = signal(0);
  /** En la APK el progreso se lee de SQLite de forma asíncrona. */
  readonly cargando = signal(true);

  readonly moduleProgress = signal<UserProgressMap>({
    modulos: 0,
    sendMoney: 0,
    receivePayments: 0,
    payServices: 0,
    simulation: 0,
    survey: 0,
    certificate: 0
  });

  moduleKeys: Array<keyof UserProgressMap> = [
    'modulos',
    'sendMoney',
    'receivePayments',
    'payServices',
    'simulation',
    'survey',
    'certificate'
  ];

  moduleLabels: Record<string, string> = {
    modulos: 'Módulos educativos',
    sendMoney: 'Enviar dinero',
    receivePayments: 'Recibir pagos',
    payServices: 'Pagar servicios',
    simulation: 'Simulación',
    survey: 'Encuesta',
    certificate: 'Certificado'
  };

  readonly mensaje = signal('');

  ngOnInit() {
    void this.cargarProgreso().catch(error =>
      console.error('No se pudo cargar el progreso', error)
    );
  }

  async cargarProgreso() {
    try {
      this.moduleProgress.set(
        await this.storageService.loadAllModuleProgressForCurrentUser()
      );

      let progreso =
        await this.storageService.loadOverallProgressForCurrentUser();

      if (progreso > 1) {
        progreso = 1;
      }

      this.progreso.set(progreso);

      if (progreso >= 1) {

        this.mensaje.set('🎉 Has completado todo el curso.');

      } else if (progreso >= 0.5) {

        this.mensaje.set('👍 Vas muy bien, sigue así.');

      } else {

        this.mensaje.set('🚀 Comienza a aprender con los módulos.');
      }
    } finally {
      this.cargando.set(false);
    }
  }

  getModuleProgress(key: keyof UserProgressMap): number {
    return this.moduleProgress()[key] ?? 0;
  }

}