import { Component, inject, OnDestroy, OnInit, ChangeDetectorRef } from '@angular/core';
import { IONIC_COMPONENTS } from '../ionic.imports';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StorageService, AppSettings } from '../services/storage.service';
import { NetworkService } from '../services/network.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'], // <-- ESTA ES LA CORRECCIÓN
  standalone: true,
  imports: [IONIC_COMPONENTS, RouterModule]
})
export class HomePage implements OnInit, OnDestroy {

  private router = inject(Router);
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private changeDetector = inject(ChangeDetectorRef);

  isOnline = true;
  private networkSubscription!: Subscription;

  bienvenida: string = '';

  ngOnInit() {
    void this.cargarBienvenida().catch(error =>
      console.error('No se pudo cargar el mensaje de bienvenida', error)
    );

    this.networkSubscription = this.networkService.online$.subscribe(
      status => {
        this.isOnline = status;
        this.changeDetector.markForCheck();
      }
    );
  }

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
  }

  async cargarBienvenida() {

    const login = await this.storageService.loadLogin();

    if (login) {

      this.bienvenida =
        `Bienvenido de nuevo, ${login.email}`;

      const settings =
        await this.storageService.loadSettingsForUser(
          login.email
        );

      if (settings) {
        this.aplicarConfiguracion(settings);
      }

      this.changeDetector.markForCheck();
      return;
    }

    this.bienvenida =
      'Bienvenido a OVA NEQUI';
    this.changeDetector.markForCheck();
  }

  async logout() {

    await this.storageService.logout();

    await this.router.navigate(['/login']);
  }

  private aplicarConfiguracion(
    settings: AppSettings
  ) {

    if (settings.modoOscuro) {

      document.body.style.backgroundColor =
        '#121212';

      document.body.style.color =
        '#f5f5f5';

    } else {

      document.body.style.backgroundColor =
        '#ffffff';

      document.body.style.color =
        '#000000';
    }

    if (settings.tamanoTexto === 'pequeno') {

      document.body.style.fontSize =
        '14px';

    } else if (
      settings.tamanoTexto === 'medio'
    ) {

      document.body.style.fontSize =
        '16px';

    } else {

      document.body.style.fontSize =
        '20px';
    }
  }
}