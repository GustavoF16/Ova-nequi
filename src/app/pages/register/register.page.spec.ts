import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RegisterPage } from './register.page';
import { LoggingService } from '../../services/logging.service';
import { StorageService } from '../../services/storage.service';
import { AuthRemoteService, VinculacionEstado } from '../../services/auth-remote.service';

describe('RegisterPage', () => {
    let component: RegisterPage;
    let fixture: ComponentFixture<RegisterPage>;
    let router: Router;
    let storageService: MockedObject<Pick<StorageService,
        'loadUserProfile' | 'hashPassword' | 'saveUserProfile' | 'saveSettingsForUser'>>;
    let loggingService: MockedObject<Pick<LoggingService, 'error' | 'trace'>>;
    let authRemote: MockedObject<Pick<AuthRemoteService, 'altaCuenta'>>;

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
        authRemote = {
            altaCuenta: vi.fn().mockName("AuthRemoteService.altaCuenta")
                .mockResolvedValue('VINCULADA' as VinculacionEstado)
        };

        TestBed.configureTestingModule({
            imports: [RegisterPage],
            providers: [
                provideRouter([]),
                { provide: StorageService, useValue: storageService },
                { provide: LoggingService, useValue: loggingService },
                { provide: AuthRemoteService, useValue: authRemote }
            ]
        });

        fixture = TestBed.createComponent(RegisterPage);
        component = fixture.componentInstance;
        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    function fillValidFields(): void {
        component.nombre.set('Ana');
        component.apellido.set('Pérez');
        component.cedula.set('123456');
        component.email.set('ana@example.com');
        component.password.set('Password1');
        component.confirmPassword.set('Password1');
    }

    it('creates an account without logging the email to the console', async () => {
        const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        component.nombre.set('Ana');
        component.apellido.set('Pérez');
        component.cedula.set('123456');
        component.email.set(' ANA@EXAMPLE.COM ');
        component.password.set('Password1');
        component.confirmPassword.set('Password1');

        await component.register();

        expect(storageService.saveUserProfile).toHaveBeenCalledWith(expect.objectContaining({
            email: 'ana@example.com',
            passwordHash: 'hash',
            salt: 'salt'
        }));
        expect(component.mensaje()).toContain('Cuenta creada correctamente');
        expect(consoleLog).not.toHaveBeenCalled();
    });

    it('shows a safe error message and logs no registration details on failure', async () => {
        storageService.loadUserProfile.mockRejectedValue(new Error('internal storage detail'));
        component.nombre.set('Ana');
        component.apellido.set('Pérez');
        component.cedula.set('123456');
        component.email.set('ana@example.com');
        component.password.set('Password1');
        component.confirmPassword.set('Password1');

        await component.register();

        expect(component.mensaje()).toBe('❌ No se pudo crear la cuenta. Inténtalo de nuevo.');
        expect(loggingService.error).toHaveBeenCalledWith('register', 'No se pudo crear la cuenta', 'internal storage detail');
        expect(loggingService.error).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.stringContaining('ana@example.com'));
    });

    it('rejects an invalid email', async () => {
        fillValidFields();
        component.email.set('no-es-correo');

        await component.register();

        expect(component.mensaje()).toContain('correo electrónico válido');
        expect(storageService.loadUserProfile).not.toHaveBeenCalled();
    });

    it('rejects a cedula outside the allowed length', async () => {
        fillValidFields();
        component.cedula.set('123');

        await component.register();

        expect(component.mensaje()).toContain('cédula debe tener entre 6 y 10 dígitos');
    });

    it('rejects a weak password', async () => {
        fillValidFields();
        component.password.set('corta');
        component.confirmPassword.set('corta');

        await component.register();

        expect(component.mensaje()).toContain('mínimo 8 caracteres');
    });

    it('rejects mismatched passwords', async () => {
        fillValidFields();
        component.confirmPassword.set('OtraPassword1');

        await component.register();

        expect(component.mensaje()).toContain('Las contraseñas no coinciden');
    });

    it('rejects an email that is already registered', async () => {
        fillValidFields();
        storageService.loadUserProfile.mockResolvedValue({ email: 'ana@example.com' });

        await component.register();

        expect(component.mensaje()).toContain('ya existe');
        expect(storageService.saveUserProfile).not.toHaveBeenCalled();
    });

    it('navigates to login from the link', () => {
        component.goToLogin();

        expect(router.navigate).toHaveBeenCalledWith(['/login']);
    });

    it('requires name, last name and cedula', async () => {
        fillValidFields();
        component.nombre.set(' ');

        await component.register();

        expect(component.mensaje()).toContain('nombre, apellido y cédula');
    });

    it('requires email and password', async () => {
        fillValidFields();
        component.email.set('');

        await component.register();

        expect(component.mensaje()).toContain('Ingresa correo y contraseña');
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

    // ------------------------------------------------------------------
    // A1 (5.1) — signUp remoto best-effort en el registro
    // ------------------------------------------------------------------
    it('A1: intenta el signUp remoto después de guardar el perfil local', async () => {
        fillValidFields();

        await component.register();

        expect(authRemote.altaCuenta).toHaveBeenCalledWith('ana@example.com', 'Password1');
        expect(component.mensaje()).toContain('Cuenta creada correctamente');
    });

    it('A1: si Supabase responde «ya existe» el registro local sigue intacto (RESTRINGIDO)', async () => {
        authRemote.altaCuenta.mockResolvedValue('RESTRINGIDO');
        fillValidFields();

        await component.register();

        expect(storageService.saveUserProfile).toHaveBeenCalled();
        expect(component.mensaje()).toContain('Cuenta creada correctamente');
        expect(loggingService.trace).toHaveBeenCalledWith(
            'register', 'Vinculación remota intentada',
            expect.objectContaining({ estado: 'RESTRINGIDO' })
        );
    });

    it('A1: sin red el registro local completa con estado PENDIENTE (no bloquea)', async () => {
        authRemote.altaCuenta.mockResolvedValue('PENDIENTE');
        fillValidFields();

        await component.register();

        expect(component.mensaje()).toContain('Cuenta creada correctamente');
        expect(loggingService.trace).toHaveBeenCalledWith(
            'register', 'Vinculación remota intentada',
            expect.objectContaining({ estado: 'PENDIENTE' })
        );
    });

    it('A1: un fallo inesperado del servicio remoto jamás revierte ni tapa el registro local', async () => {
        authRemote.altaCuenta.mockRejectedValue(new Error('boom remoto'));
        fillValidFields();

        await component.register();

        expect(storageService.saveUserProfile).toHaveBeenCalled();
        expect(component.mensaje()).toContain('Cuenta creada correctamente');
        expect(loggingService.error).not.toHaveBeenCalled();
    });

    it('A1: el estado remoto se registra sin contraseña en el log', async () => {
        fillValidFields();

        await component.register();

        const trazas = loggingService.trace.mock.calls.flat().join(' ');
        expect(trazas).not.toContain('Password1');
    });
});
