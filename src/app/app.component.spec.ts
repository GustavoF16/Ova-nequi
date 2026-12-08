import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular/standalone';
import { of } from 'rxjs';
import { AppComponent } from './app.component';
import { NetworkService } from './services/network.service';
import { StorageService } from './services/storage.service';

describe('AppComponent', () => {
  let component: AppComponent;
  let storageService: jasmine.SpyObj<StorageService>;
  let router: Router;
  let alertController: {
    create: jasmine.Spy;
  };
  let alert: {
    present: jasmine.Spy;
    onDidDismiss: jasmine.Spy;
  };
  let dismissalRole: string;

  beforeEach(async () => {
    dismissalRole = 'cancel';
    storageService = jasmine.createSpyObj<StorageService>(
      'StorageService',
      ['logout']
    );
    storageService.logout.and.resolveTo();

    alert = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onDidDismiss: jasmine
        .createSpy('onDidDismiss')
        .and.callFake(() => Promise.resolve({ role: dismissalRole }))
    };
    alertController = {
      create: jasmine.createSpy('create').and.resolveTo(alert)
    };

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([]),
        { provide: AlertController, useValue: alertController },
        { provide: NetworkService, useValue: { online$: of(true) } },
        { provide: StorageService, useValue: storageService }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);

    const fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the app', async () => {
    expect(component).toBeTruthy();
  });

  it('keeps the session when logout confirmation is cancelled', async () => {
    await component.logout();

    expect(alertController.create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        header: '¿Cerrar sesión?',
        buttons: jasmine.arrayContaining([
          jasmine.objectContaining({ text: 'Cancelar', role: 'cancel' }),
          jasmine.objectContaining({ text: 'Salir', role: 'confirm' })
        ])
      })
    );
    expect(alert.present).toHaveBeenCalled();
    expect(storageService.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('logs out and redirects only after confirmation', async () => {
    dismissalRole = 'confirm';

    await component.logout();

    expect(storageService.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      replaceUrl: true
    });
    expect(component.toastMessage).toBe('Sesión cerrada');
    expect(component.showToast).toBeTrue();
  });
});
