import type { Mock, MockedObject } from "vitest";
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular/standalone';
import { of } from 'rxjs';
import { AppComponent } from './app.component';
import { NetworkService } from './services/network.service';
import { StorageService } from './services/storage.service';

describe('AppComponent', () => {
    let component: AppComponent;
    let storageService: MockedObject<Pick<StorageService, 'logout'>>;
    let router: Router;
    let alertController: {
        create: Mock;
    };
    let alert: {
        present: Mock;
        onDidDismiss: Mock;
    };
    let dismissalRole: string;

    beforeEach(async () => {
        dismissalRole = 'cancel';
        storageService = {
            logout: vi.fn().mockName("StorageService.logout")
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
                provideRouter([]),
                { provide: AlertController, useValue: alertController },
                { provide: NetworkService, useValue: { online$: of(true) } },
                { provide: StorageService, useValue: storageService }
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
        expect(component.toastMessage).toBe('Sesión cerrada');
        expect(component.showToast).toBe(true);
    });
});
