import { Component, OnDestroy, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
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
export class SimulacionesPage implements OnInit, OnDestroy {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private changeDetector = inject(ChangeDetectorRef);
  isOnline = true;
  private networkSubscription!: Subscription;

  numero: string = '';
  monto: number = 0;
  mensaje: string = '';
  enviando = false;

  ngOnInit() {
    void this.cargarSimulacion().catch(error =>
      console.error('No se pudo cargar la simulación guardada', error)
    );

    this.networkSubscription = this.networkService.online$.subscribe(
      status => this.isOnline = status
    );
  }

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
  }

  async cargarSimulacion() {
    const saved = await this.storageService.loadSimulation();

    if (saved) {
      this.numero = saved.numero;
      this.monto = saved.monto;
    }
    this.changeDetector.markForCheck();
  }

  async enviar() {
    if (this.enviando) {
      return;
    }

    if (!this.numero || this.monto <= 0) {
      this.mensaje = '⚠️ Complete todos los campos';
      return;
    }

    this.enviando = true;

    try {
      await this.storageService.saveSimulation({
        numero: this.numero,
        monto: this.monto
      });
      await this.storageService.saveModuleProgressForCurrentUser('simulation', 1);
      this.mensaje = '✅ Dinero enviado correctamente';
    } finally {
      this.enviando = false;
      this.changeDetector.markForCheck();
    }
  }

}