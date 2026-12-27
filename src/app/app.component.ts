import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  IonApp,
  IonRouterOutlet,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonChip,
  IonIcon,
  IonLabel,
  IonToast,
  IonContent,
  AlertController
} from '@ionic/angular';
import { distinctUntilChanged, skip } from 'rxjs';
import { SwUpdate } from '@angular/service-worker';
import { addIcons } from 'ionicons';
import { logOutOutline, wifi } from 'ionicons/icons';
import { NetworkService } from './services/network.service';
import { StorageService } from './services/storage.service';
import { Router, NavigationEnd } from '@angular/router';
import { LoggingService } from './services/logging.service';

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: 'app.component.html',
  imports: [
    IonApp,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonChip,
    IonIcon,
    IonLabel,
    IonToast,
    IonContent,
    IonRouterOutlet
  ],
})
export class AppComponent implements OnInit {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private router = inject(Router);
  private loggingService = inject(LoggingService);
  private alertController = inject(AlertController);
  private readonly destroyRef = inject(DestroyRef);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir el componente.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });
  readonly showToast = signal(false);
  readonly toastMessage = signal('');
  private swUpdate = inject(SwUpdate, { optional: true });
  private updatePrompted = false;

  constructor() {
    // Ionicons only loads the icons registered here; without this the header
    // icons fail with "URL constructor: is not a valid URL".
    addIcons({ logOutOutline, wifi });
  }

  ngOnInit() {
    this.networkService.init();

    this.storageService.sessionExpired$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.handleSessionExpired());

    // R3 (5.4): la sesión remota no corresponde a la cuenta local → logout
    // suave y petición de login con la cuenta correcta.
    this.storageService.cuentaRemotaIncorrecta$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.handleCuentaRemotaIncorrecta());

    this.networkService.online$
      .pipe(skip(1), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(status => {
        this.toastMessage.set(status
          ? 'Conexión restaurada'
          : 'No hay conexión. Algunas funciones pueden estar limitadas.');
        this.showToast.set(true);
      });

    this.router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(event => {
        if (event instanceof NavigationEnd) {
          this.loggingService.trace('router', 'Navegación completada', { url: event.urlAfterRedirects });
        }
      });

    this.watchForUpdates();
  }

  /**
   * Avisa de una versión nueva de la PWA y recarga solo si el usuario acepta.
   * Sin esto, el Service Worker mantiene la versión anterior en pantalla.
   */
  private watchForUpdates(): void {
    if (!this.swUpdate) {
      return;
    }
    this.swUpdate.versionUpdates.subscribe(event => {
      if (event.type === 'VERSION_READY') {
        void this.promptUpdate();
      }
    });
    this.swUpdate.unrecoverable.subscribe(event => {
      this.loggingService.error('sw', 'Service Worker en estado irrecuperable', { reason: event.reason });
    });
  }

  async promptUpdate(): Promise<void> {
    if (!this.swUpdate || this.updatePrompted) {
      return;
    }
    this.updatePrompted = true;
    this.loggingService.trace('sw', 'Nueva versión disponible; se pide confirmación');
    const alert = await this.alertController.create({
      header: 'Nueva versión disponible',
      message: 'Hay una actualización de la aplicación con mejoras y correcciones.',
      buttons: [
        { text: 'Más tarde', role: 'cancel' },
        { text: 'Actualizar', role: 'confirm' }
      ]
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'confirm') {
      this.updatePrompted = false;
      return;
    }
    await this.swUpdate.activateUpdate();
    this.reloadApplication();
  }

  private reloadApplication(): void {
    location.reload();
  }

  /** La sesión de 24 h venció: se avisa y se vuelve al login. */
  private handleSessionExpired(): void {
    this.toastMessage.set('Sesión expirada. Inicia sesión de nuevo.');
    this.showToast.set(true);
    if (!this.router.url.startsWith('/login')) {
      void this.router.navigate(['/login'], { replaceUrl: true });
    }
  }

  /** R3 (5.4): logout suave + /login para autenticar con la cuenta correcta. */
  private async handleCuentaRemotaIncorrecta(): Promise<void> {
    this.toastMessage.set('La cuenta activa no coincide. Inicia sesión de nuevo.');
    this.showToast.set(true);
    await this.storageService.logout();
    if (!this.router.url.startsWith('/login')) {
      void this.router.navigate(['/login'], { replaceUrl: true });
    }
  }

  async logout() {
    const alert = await this.alertController.create({
      header: '¿Cerrar sesión?',
      message: '¿Deseas salir de tu cuenta?',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Salir', role: 'confirm' }
      ]
    });

    await alert.present();
    const { role } = await alert.onDidDismiss();

    if (role !== 'confirm') {
      return;
    }

    await this.storageService.logout();
    this.toastMessage.set('Sesión cerrada');
    this.showToast.set(true);
    await this.router.navigate(['/login'], { replaceUrl: true });
  }
}
