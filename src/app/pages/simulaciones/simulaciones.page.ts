import { Component, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

@Component({
  selector: 'app-simulaciones',
  templateUrl: 'simulaciones.page.html',
  styleUrls: ['simulaciones.page.scss'],
  standalone: true,
  imports: [
    IONIC_COMPONENTS,
    FormsModule,
    RouterModule
  ]
})
export class SimulacionesPage implements OnInit {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir la página.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });

  readonly numero = signal('');
  readonly monto = signal(0);
  readonly mensaje = signal('');
  readonly enviando = signal(false);

  ngOnInit() {
    void this.cargarSimulacion().catch(error =>
      console.error('No se pudo cargar la simulación guardada', error)
    );
  }

  async cargarSimulacion() {
    const saved = await this.storageService.loadSimulation();

    if (saved) {
      this.numero.set(saved.numero);
      this.monto.set(saved.monto);
    }
  }

  async enviar() {
    if (this.enviando()) {
      return;
    }

    if (!this.numero() || this.monto() <= 0) {
      this.mensaje.set('⚠️ Complete todos los campos');
      return;
    }

    this.enviando.set(true);

    try {
      await this.storageService.saveSimulation({
        numero: this.numero(),
        monto: this.monto()
      });
      await this.storageService.saveModuleProgressForCurrentUser('simulation', 1);
      this.mensaje.set('✅ Dinero enviado correctamente');
    } finally {
      this.enviando.set(false);
    }
  }

}