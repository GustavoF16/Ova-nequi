import type { Mock, MockedObject } from "vitest";
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { SwUpdate } from '@angular/service-worker';
import { BehaviorSubject, Subject, of } from 'rxjs';
import { AppComponent } from './app.component';
import { NetworkService } from './services/network.service';
import { StorageService } from './services/storage.service';
import { LoggingService } from './services/logging.service';

@Component({ standalone: true, template: '' })
class DummyPage {}

describe('AppComponent', () => {
    let component: AppComponent;
    let storageService: MockedObject<Pick<StorageService, 'logout' | 'sessionExpired$' | 'cuentaRemotaIncorrecta$'>>;
    let sessionExpiredSubject: Subject<void>;
    let cuentaRemotaSubject: Subject<void>;
    let router: Router;
    let alertController: {
        create: Mock;
    };
    let alert: {
        present: Mock;
        onDidDismiss: Mock;
    };
    let dismissalRole: string;
    let onlineSubject: BehaviorSubject<boolean>;
    let swUpdate: {
        versionUpdates: Subject<{ type: string }>;
        unrecoverable: Subject<{ reason: string }>;
        activateUpdate: Mock;
    };

    beforeEach(async () => {
        dismissalRole = 'cancel';
        onlineSubject = new BehaviorSubject<boolean>(true);
        swUpdate = {
            versionUpdates: new Subject<{ type: string }>(),
            unrecoverable: new Subject<{ reason: string }>(),
            activateUpdate: vi.fn().mockResolvedValue(true)
        };
        sessionExpiredSubject = new Subject<void>();
        cuentaRemotaSubject = new Subject<void>();
        storageService = {
            logout: vi.fn().mockName("StorageService.logout"),
            sessionExpired$: sessionExpiredSubject.asObservable(),
            // R3 (5.4): se emite en la prueba dedicada; no en las demás.
            cuentaRemotaIncorrecta$: cuentaRemotaSubject.asObservable()
        };
        storageService.logout.mockResolvedValue();

        alert = {
            present: vi.fn().mockResolvedValue(undefined),
            onDidDismiss: vi.fn().mockImplementation(() => Promise.resolve({ role: dismissalRole }))
        };
        alertController = {
            create: vi.fn().mockResolvedValue(alert)
        };

        await TestBed.configureTestingModule({
            imports: [AppComponent],
            providers: [
                provideRouter([
                    { path: 'dummy', component: DummyPage }
                ]),
                { provide: AlertController, useValue: alertController },
                { provide: NetworkService, useValue: { online$: onlineSubject.asObservable(), isOnline: true, init: vi.fn() } },
                { provide: StorageService, useValue: storageService },
                { provide: SwUpdate, useValue: swUpdate }
            ]
        }).compileComponents();

        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);

        const fixture = TestBed.createComponent(AppComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create the app', async () => {
        expect(component).toBeTruthy();
    });

    it('keeps the session when logout confirmation is cancelled', async () => {
        await component.logout();

        expect(alertController.create).toHaveBeenCalledWith(expect.objectContaining({
            header: '¿Cerrar sesión?',
            buttons: expect.arrayContaining([
                expect.objectContaining({ text: 'Cancelar', role: 'cancel' }),
                expect.objectContaining({ text: 'Salir', role: 'confirm' })
            ])
        }));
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
        expect(component.toastMessage()).toBe('Sesión cerrada');
        expect(component.showToast()).toBe(true);
    });

    it('avisa y redirige al login cuando la sesión expira', () => {
        sessionExpiredSubject.next();

        expect(component.toastMessage()).toBe('Sesión expirada. Inicia sesión de nuevo.');
        expect(component.showToast()).toBe(true);
        expect(router.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });

    it('R3: hace logout suave y pide login correcto cuando la sesión remota no coincide', async () => {
        cuentaRemotaSubject.next();
        await new Promise(resolve => setTimeout(resolve));

        expect(component.toastMessage()).toBe('La cuenta activa no coincide. Inicia sesión de nuevo.');
        expect(component.showToast()).toBe(true);
        expect(storageService.logout).toHaveBeenCalledTimes(1);
        expect(router.navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });

    it('prompts to update when a new version of the PWA is ready', async () => {
        swUpdate.versionUpdates.next({ type: 'VERSION_READY' });
        await new Promise(resolve => setTimeout(resolve));

        expect(alertController.create).toHaveBeenCalledWith(expect.objectContaining({
            header: 'Nueva versión disponible',
            buttons: expect.arrayContaining([
                expect.objectContaining({ text: 'Más tarde', role: 'cancel' }),
                expect.objectContaining({ text: 'Actualizar', role: 'confirm' })
            ])
        }));
        expect(alert.present).toHaveBeenCalled();
        expect(swUpdate.activateUpdate).not.toHaveBeenCalled();
    });

    it('activates the update and reloads only when the user confirms', async () => {
        dismissalRole = 'confirm';
        const reload = vi.fn();
        (component as unknown as { reloadApplication: () => void }).reloadApplication = reload;

        swUpdate.versionUpdates.next({ type: 'VERSION_READY' });
        await new Promise(resolve => setTimeout(resolve));

        expect(swUpdate.activateUpdate).toHaveBeenCalledTimes(1);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('registra un Service Worker irrecuperable', () => {
        const logging = TestBed.inject(LoggingService);
        const error = vi.spyOn(logging, 'error').mockImplementation(() => undefined);

        swUpdate.unrecoverable.next({ reason: 'fallo' });

        expect(error).toHaveBeenCalledWith('sw', 'Service Worker en estado irrecuperable', { reason: 'fallo' });
    });

    it('no repite el aviso de actualización mientras está pendiente', async () => {
        alert.onDidDismiss.mockReturnValue(new Promise(() => undefined));
        swUpdate.versionUpdates.next({ type: 'VERSION_READY' });
        await new Promise(resolve => setTimeout(resolve));
        swUpdate.versionUpdates.next({ type: 'VERSION_READY' });
        await new Promise(resolve => setTimeout(resolve));

        expect(alertController.create).toHaveBeenCalledTimes(1);
    });

    it('avisa cuando se pierde y cuando se recupera la conexión', () => {
        onlineSubject.next(false);
        expect(component.toastMessage()).toBe('No hay conexión. Algunas funciones pueden estar limitadas.');
        expect(component.showToast()).toBe(true);

        onlineSubject.next(true);
        expect(component.toastMessage()).toBe('Conexión restaurada');
        expect(component.showToast()).toBe(true);
    });

    it('registra cada navegación completada en el trazador', async () => {
        const logging = TestBed.inject(LoggingService);
        const trace = vi.spyOn(logging, 'trace').mockImplementation(() => undefined);

        await router.navigateByUrl('/dummy');

        expect(trace).toHaveBeenCalledWith('router', 'Navegación completada', { url: '/dummy' });
    });
});

describe('AppComponent sin service worker', () => {
    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AppComponent],
            providers: [
                provideRouter([]),
                { provide: AlertController, useValue: { create: vi.fn() } },
                { provide: NetworkService, useValue: { online$: of(true), isOnline: true, init: vi.fn() } },
                { provide: StorageService, useValue: { logout: vi.fn(), sessionExpired$: of(undefined), cuentaRemotaIncorrecta$: new Subject<void>().asObservable() } }
            ]
        }).compileComponents();

        const fixture = TestBed.createComponent(AppComponent);
        fixture.detectChanges();
    });

    it('ignora las actualizaciones cuando la app no tiene service worker', () => {
        expect(() => TestBed.createComponent(AppComponent)).not.toThrow();
    });
});
