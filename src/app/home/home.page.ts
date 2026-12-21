import { Component, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IONIC_COMPONENTS } from '../ionic.imports';
import { Router, RouterModule } from '@angular/router';
import { StorageService, AppSettings } from '../services/storage.service';
import { NetworkService } from '../services/network.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'], // <-- ESTA ES LA CORRECCIÓN
  standalone: true,
  imports: [IONIC_COMPONENTS, RouterModule]
})
export class HomePage implements OnInit {

  private router = inject(Router);
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir la página.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });

  readonly bienvenida = signal('');

  ngOnInit() {
    void this.cargarBienvenida().catch(error =>
      console.error('No se pudo cargar el mensaje de bienvenida', error)
    );
  }

  async cargarBienvenida() {

    const login = await this.storageService.loadLogin();

    if (login) {

      this.bienvenida.set(
        `Bienvenido de nuevo, ${login.email}`
      );

      const settings =
        await this.storageService.loadSettingsForUser(
          login.email
        );

      if (settings) {
        this.aplicarConfiguracion(settings);
      }

      return;
    }

    this.bienvenida.set('Bienvenido a OVA NEQUI');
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