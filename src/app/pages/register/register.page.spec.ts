import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RegisterPage } from './register.page';
import { LoggingService } from '../../services/logging.service';
import { StorageService } from '../../services/storage.service';

describe('RegisterPage', () => {
    let component: RegisterPage;
    let fixture: ComponentFixture<RegisterPage>;
    let router: Router;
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
        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    function fillValidFields(): void {
        component.nombre = 'Ana';
        component.apellido = 'Pérez';
        component.cedula = '123456';
        component.email = 'ana@example.com';
        component.password = 'Password1';
        component.confirmPassword = 'Password1';
    }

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
        expect(loggingService.error).toHaveBeenCalledWith('register', 'No se pudo crear la cuenta', 'internal storage detail');
        expect(loggingService.error).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.stringContaining('ana@example.com'));
    });

    it('rejects an invalid email', async () => {
        fillValidFields();
        component.email = 'no-es-correo';

        await component.register();

        expect(component.mensaje).toContain('correo electrónico válido');
        expect(storageService.loadUserProfile).not.toHaveBeenCalled();
    });

    it('rejects a cedula outside the allowed length', async () => {
        fillValidFields();
        component.cedula = '123';

        await component.register();

        expect(component.mensaje).toContain('cédula debe tener entre 6 y 10 dígitos');
    });

    it('rejects a weak password', async () => {
        fillValidFields();
        component.password = 'corta';
        component.confirmPassword = 'corta';

        await component.register();

        expect(component.mensaje).toContain('mínimo 8 caracteres');
    });

    it('rejects mismatched passwords', async () => {
        fillValidFields();
        component.confirmPassword = 'OtraPassword1';

        await component.register();

        expect(component.mensaje).toContain('Las contraseñas no coinciden');
    });

    it('rejects an email that is already registered', async () => {
        fillValidFields();
        storageService.loadUserProfile.mockResolvedValue({ email: 'ana@example.com' });

        await component.register();

        expect(component.mensaje).toContain('ya existe');
        expect(storageService.saveUserProfile).not.toHaveBeenCalled();
    });

    it('navigates to login from the link', () => {
        component.goToLogin();

        expect(router.navigate).toHaveBeenCalledWith(['/login']);
    });

    it('requires name, last name and cedula', async () => {
        fillValidFields();
        component.nombre = ' ';

        await component.register();

        expect(component.mensaje).toContain('nombre, apellido y cédula');
    });

    it('requires email and password', async () => {
        fillValidFields();
        component.email = '';

        await component.register();

        expect(component.mensaje).toContain('Ingresa correo y contraseña');
    });

    it('redirects to login after creating the account', async () => {
        vi.useFakeTimers();

        try {
            fillValidFields();

            await component.register();
            vi.advanceTimersByTime(1500);

            expect(router.navigate).toHaveBeenCalledWith(['/login']);
        } finally {
            vi.useRealTimers();
        }
    });
});
