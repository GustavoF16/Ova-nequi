import { Component, OnDestroy, OnInit, inject, ChangeDetectorRef } from '@angular/core';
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
} from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';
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
export class AppComponent implements OnInit, OnDestroy {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private router = inject(Router);
  private loggingService = inject(LoggingService);
  private alertController = inject(AlertController);
  private changeDetector = inject(ChangeDetectorRef);
  isOnline = true;
  showToast = false;
  toastMessage = '';
  private networkSubscription!: Subscription;
  private navigationSubscription!: Subscription;
  private initialStatusSet = false;
  private swUpdate = inject(SwUpdate, { optional: true });
  private updatePrompted = false;

  constructor() {
    // Ionicons only loads the icons registered here; without this the header
    // icons fail with "URL constructor: is not a valid URL".
    addIcons({ logOutOutline, wifi });
  }

  ngOnInit() {
    this.networkService.init();

    this.networkSubscription = this.networkService.online$.subscribe(
      status => {
        if (this.initialStatusSet && status !== this.isOnline) {
          this.toastMessage = status
            ? 'Conexión restaurada'
            : 'No hay conexión. Algunas funciones pueden estar limitadas.';
          this.showToast = true;
        }

        this.isOnline = status;
        this.initialStatusSet = true;
        // The component uses OnPush: mark it so the header reflects the new status.
        this.changeDetector.markForCheck();
      }
    );

    this.navigationSubscription = this.router.events.subscribe(event => {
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

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
    this.navigationSubscription?.unsubscribe();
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
    this.toastMessage = 'Sesión cerrada';
    this.showToast = true;
    this.changeDetector.markForCheck();
    await this.router.navigate(['/login'], { replaceUrl: true });
  }
}
