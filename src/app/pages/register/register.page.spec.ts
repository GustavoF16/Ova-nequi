import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RegisterPage } from './register.page';
import { LoggingService } from '../../services/logging.service';
import { StorageService } from '../../services/storage.service';

describe('RegisterPage', () => {
    let component: RegisterPage;
    let fixture: ComponentFixture<RegisterPage>;
    let storageService: MockedObject<Pick<StorageService,
        'loadUserProfile' | 'hashPassword' | 'saveUserProfile' | 'saveSettingsForUser'>>;
    let loggingService: MockedObject<Pick<LoggingService, 'error' | 'trace'>>;

    beforeEach(() => {
        storageService = {
            loadUserProfile: vi.fn().mockName("StorageService.loadUserProfile"),
            hashPassword: vi.fn().mockName("StorageService.hashPassword"),
            saveUserProfile: vi.fn().mockName("StorageService.saveUserProfile"),
            saveSettingsForUser: vi.fn().mockName("StorageService.saveSettingsForUser")
        };
        storageService.loadUserProfile.mockResolvedValue(null);
        storageService.hashPassword.mockResolvedValue({ salt: 'salt', hash: 'hash' });
        storageService.saveUserProfile.mockResolvedValue();
        storageService.saveSettingsForUser.mockResolvedValue();
        loggingService = {
            error: vi.fn().mockName("LoggingService.error"),
            trace: vi.fn().mockName("LoggingService.trace")
        };

        TestBed.configureTestingModule({
            imports: [RegisterPage],
            providers: [
                provideRouter([]),
                { provide: StorageService, useValue: storageService },
                { provide: LoggingService, useValue: loggingService }
            ]
        });

        fixture = TestBed.createComponent(RegisterPage);
        component = fixture.componentInstance;
    });

    it('creates an account without logging the email to the console', async () => {
        const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        component.nombre = 'Ana';
        component.apellido = 'Pérez';
        component.cedula = '123456';
        component.email = ' ANA@EXAMPLE.COM ';
        component.password = 'Password1';
        component.confirmPassword = 'Password1';

        await component.register();

        expect(storageService.saveUserProfile).toHaveBeenCalledWith(expect.objectContaining({
            email: 'ana@example.com',
            passwordHash: 'hash',
            salt: 'salt'
        }));
        expect(component.mensaje).toContain('Cuenta creada correctamente');
        expect(consoleLog).not.toHaveBeenCalled();
    });

    it('shows a safe error message and logs no registration details on failure', async () => {
        storageService.loadUserProfile.mockRejectedValue(new Error('internal storage detail'));
        component.nombre = 'Ana';
        component.apellido = 'Pérez';
        component.cedula = '123456';
        component.email = 'ana@example.com';
        component.password = 'Password1';
        component.confirmPassword = 'Password1';

        await component.register();

        expect(component.mensaje).toBe('❌ No se pudo crear la cuenta. Inténtalo de nuevo.');
        expect(loggingService.error).toHaveBeenCalledWith('register', 'No se pudo crear la cuenta');
    });
});
