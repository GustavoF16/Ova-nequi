import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { LoginPage } from './login.page';
import { StorageService } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';
import { AuthRemoteService, VinculacionEstado } from '../../services/auth-remote.service';

describe('LoginPage', () => {
    let component: LoginPage;
    let fixture: ComponentFixture<LoginPage>;
    let storageService: MockedObject<Pick<StorageService,
        'loadLogin' | 'loadUserProfile' | 'verifyPassword' | 'saveLogin' | 'hashPassword' | 'saveUserProfile'
        | 'flushPendingSyncQueue'>>;
    let loggingService: MockedObject<Pick<LoggingService, 'trace'>>;
    let authRemote: MockedObject<Pick<AuthRemoteService, 'vincular' | 'solicitarRecuperacionPassword'>>;
    let router: Router;

    beforeEach(() => {
        storageService = {
            loadLogin: vi.fn().mockName("StorageService.loadLogin"),
            loadUserProfile: vi.fn().mockName("StorageService.loadUserProfile"),
            verifyPassword: vi.fn().mockName("StorageService.verifyPassword"),
            saveLogin: vi.fn().mockName("StorageService.saveLogin"),
            hashPassword: vi.fn().mockName("StorageService.hashPassword"),
            saveUserProfile: vi.fn().mockName("StorageService.saveUserProfile"),
            flushPendingSyncQueue: vi.fn().mockName("StorageService.flushPendingSyncQueue")
                .mockResolvedValue(0)
        };
        storageService.loadLogin.mockResolvedValue(null);
        storageService.loadUserProfile.mockResolvedValue(null);
        storageService.verifyPassword.mockResolvedValue(false);
        storageService.saveLogin.mockResolvedValue();
        storageService.hashPassword.mockResolvedValue({
            salt: 'new-salt',
            hash: 'new-hash'
        });
        storageService.saveUserProfile.mockResolvedValue();

        loggingService = {
            trace: vi.fn().mockName("LoggingService.trace")
        };
        authRemote = {
            vincular: vi.fn().mockName("AuthRemoteService.vincular")
                .mockResolvedValue('VINCULADA' as VinculacionEstado),
            solicitarRecuperacionPassword: vi.fn().mockName("AuthRemoteService.solicitarRecuperacionPassword")
                .mockResolvedValue(true)
        };

        TestBed.configureTestingModule({
            imports: [LoginPage],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                { provide: StorageService, useValue: storageService },
                { provide: LoggingService, useValue: loggingService },
                { provide: AuthRemoteService, useValue: authRemote }
            ]
        });

        fixture = TestBed.createComponent(LoginPage);
        component = fixture.componentInstance;
        fixture.detectChanges();

        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('rejects missing credentials without looking up a user', async () => {
        component.email.set('ana@example.com');

        await component.login();

        expect(component.mensaje()).toBe('⚠️ Ingresa correo y contraseña');
        expect(storageService.loadUserProfile).not.toHaveBeenCalled();
    });

    it('rejects an invalid email before looking up a user', async () => {
        component.email.set('not-an-email');
        component.password.set('Password1');

        await component.login();

        expect(component.mensaje()).toBe('⚠️ Ingresa un correo electrónico válido');
        expect(storageService.loadUserProfile).not.toHaveBeenCalled();
    });

    it('reports an unknown account without creating a session', async () => {
        component.email.set('ana@example.com');
        component.password.set('Password1');

        await component.login();

        expect(component.mensaje()).toBe('⚠️ Usuario no encontrado. Regístrate primero.');
        expect(storageService.saveLogin).not.toHaveBeenCalled();
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('normalizes credentials and opens a session after password verification', async () => {
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            passwordHash: 'stored-hash',
            salt: 'stored-salt'
        });
        storageService.verifyPassword.mockResolvedValue(true);
        component.email.set(' ANA@EXAMPLE.COM ');
        component.password.set(' Password1 ');

        await component.login();

        expect(storageService.loadUserProfile).toHaveBeenCalledWith('ana@example.com');
        expect(storageService.verifyPassword).toHaveBeenCalledWith('Password1', 'stored-salt', 'stored-hash');
        expect(storageService.saveLogin).toHaveBeenCalledWith({
            email: 'ana@example.com'
        });
        expect(router.navigate).toHaveBeenCalledWith(['/home']);
    });

    it('reports a wrong password without creating a session', async () => {
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            passwordHash: 'stored-hash',
            salt: 'stored-salt'
        });
        storageService.verifyPassword.mockResolvedValue(false);
        component.email.set('ana@example.com');
        component.password.set('incorrecta');

        await component.login();

        expect(component.mensaje()).toContain('Contraseña incorrecta');
        expect(storageService.saveLogin).not.toHaveBeenCalled();
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('precarga el correo de la sesión guardada', async () => {
        storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });

        await component.cargarLogin();

        expect(component.email()).toBe('ana@example.com');
    });

    it('no rompe la app si falla la carga del login guardado', async () => {
        storageService.loadLogin.mockRejectedValue(new Error('fallo'));
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        component.ngOnInit();

        await vi.waitFor(() => expect(error).toHaveBeenCalled());
        error.mockRestore();
    });

    it('migrates a legacy password to a hash after successful login', async () => {
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            password: 'legacy-password'
        });
        component.email.set('ana@example.com');
        component.password.set('legacy-password');

        await component.login();

        expect(storageService.hashPassword).toHaveBeenCalledWith('legacy-password');
        expect(storageService.saveUserProfile).toHaveBeenCalledWith(expect.objectContaining({
            email: 'ana@example.com',
            passwordHash: 'new-hash',
            salt: 'new-salt',
            password: undefined
        }));
        expect(storageService.saveLogin).toHaveBeenCalledWith({
            email: 'ana@example.com'
        });
    });

    // ------------------------------------------------------------------
    // A1 (5.1) — vinculación remota en el login
    // ------------------------------------------------------------------
    function prepararLoginCorrecto(): void {
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            passwordHash: 'stored-hash',
            salt: 'stored-salt'
        });
        storageService.verifyPassword.mockResolvedValue(true);
        component.email.set('ana@example.com');
        component.password.set('Password1');
    }

    it('A1: tras validar localmente intenta vincular la cuenta remota', async () => {
        prepararLoginCorrecto();

        await component.login();
        await component.ultimaVinculacion;

        expect(authRemote.vincular).toHaveBeenCalledWith('ana@example.com', 'Password1');
        expect(loggingService.trace).toHaveBeenCalledWith(
            'login', 'Vinculación remota intentada',
            expect.objectContaining({ estado: 'VINCULADA' })
        );
    });

    it('R2: al llegar a VINCULADA se dispara el flush de la cola pendiente', async () => {
        prepararLoginCorrecto();

        await component.login();
        await component.ultimaVinculacion;

        expect(storageService.flushPendingSyncQueue).toHaveBeenCalledTimes(1);
    });

    it('R2: sin vincular (PENDIENTE) NO se dispara el flush', async () => {
        prepararLoginCorrecto();
        authRemote.vincular.mockResolvedValue('PENDIENTE');

        await component.login();
        await component.ultimaVinculacion;

        expect(storageService.flushPendingSyncQueue).not.toHaveBeenCalled();
    });

    it('A1: la contraseña viaja a Supabase SOLO después de validarla localmente', async () => {
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            passwordHash: 'stored-hash',
            salt: 'stored-salt'
        });
        storageService.verifyPassword.mockResolvedValue(false); // local falla
        component.email.set('ana@example.com');
        component.password.set('Password1');

        await component.login();

        expect(authRemote.vincular).not.toHaveBeenCalled();
        expect(component.mensaje()).toContain('Contraseña incorrecta');
    });

    it('A1: sin red el login local abre sesión y la vinculación queda PENDIENTE', async () => {
        prepararLoginCorrecto();
        authRemote.vincular.mockResolvedValue('PENDIENTE');

        await component.login();

        // La navegación NO espera a Supabase (D6).
        expect(router.navigate).toHaveBeenCalledWith(['/home']);
        expect(storageService.saveLogin).toHaveBeenCalledWith({ email: 'ana@example.com' });

        await component.ultimaVinculacion;
        expect(loggingService.trace).toHaveBeenCalledWith(
            'login', 'Vinculación remota intentada',
            expect.objectContaining({ estado: 'PENDIENTE' })
        );
    });

    it('A1: «ya existe» en el registro remoto deja RESTRINGIDO con aviso no bloqueante', async () => {
        prepararLoginCorrecto();
        authRemote.vincular.mockResolvedValue('RESTRINGIDO');

        await component.login();
        await component.ultimaVinculacion;

        expect(router.navigate).toHaveBeenCalledWith(['/home']);
        expect(component.mensaje()).toContain('requiere registrarse de nuevo');
    });

    it('A1: un fallo inesperado del servicio remoto no revierte la sesión local', async () => {
        prepararLoginCorrecto();
        authRemote.vincular.mockRejectedValue(new Error('boom remoto'));

        await component.login();
        const estado = await component.ultimaVinculacion;

        expect(estado).toBeNull();
        expect(storageService.saveLogin).toHaveBeenCalled();
        expect(router.navigate).toHaveBeenCalledWith(['/home']);
        expect(loggingService.trace).toHaveBeenCalledWith(
            'login', 'Vinculación remota omitida',
            expect.objectContaining({ motivo: 'boom remoto' })
        );
    });

    it('A1: el estado de la vinculación se registra sin contraseña en el log', async () => {
        prepararLoginCorrecto();

        await component.login();
        await component.ultimaVinculacion;

        const trazas = loggingService.trace.mock.calls.flat().join(' ');
        expect(trazas).not.toContain('Password1');
    });

    it('A1: no se intenta vincular si el usuario no existe localmente', async () => {
        component.email.set('ana@example.com');
        component.password.set('Password1');

        await component.login();

        expect(authRemote.vincular).not.toHaveBeenCalled();
        await expect(component.ultimaVinculacion).resolves.toBeNull();
    });

    // ------------------------------------------------------------------
    // A4 — Recuperación de contraseña (reset por email)
    // ------------------------------------------------------------------
    it('A4: sin correo válido no solicita recuperación', async () => {
        component.email.set('correo-invalido');

        await component.recuperarContrasena();

        expect(authRemote.solicitarRecuperacionPassword).not.toHaveBeenCalled();
        expect(component.mensaje()).toContain('Ingresa tu correo electrónico');
    });

    it('A4: solicita la recuperación y muestra un mensaje neutro', async () => {
        component.email.set(' ANA@EXAMPLE.COM ');

        await component.recuperarContrasena();

        expect(authRemote.solicitarRecuperacionPassword).toHaveBeenCalledWith('ana@example.com');
        expect(component.mensaje()).toBe('✅ Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.');
        expect(component.recuperando()).toBe(false);
    });

    it('A4: informa si no se pudo enviar el correo de recuperación', async () => {
        authRemote.solicitarRecuperacionPassword.mockResolvedValue(false);
        component.email.set('ana@example.com');

        await component.recuperarContrasena();

        expect(component.mensaje()).toContain('No se pudo enviar el correo de recuperación');
    });

    it('A4: un fallo inesperado del servicio no rompe la página', async () => {
        authRemote.solicitarRecuperacionPassword.mockRejectedValue(new Error('boom'));
        component.email.set('ana@example.com');

        await component.recuperarContrasena();

        expect(component.mensaje()).toContain('No se pudo enviar el correo de recuperación');
        expect(component.recuperando()).toBe(false);
    });
});
