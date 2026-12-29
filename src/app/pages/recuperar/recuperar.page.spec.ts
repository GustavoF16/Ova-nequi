import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { RecuperarPage } from './recuperar.page';
import { AuthRemoteService, AuthSession } from '../../services/auth-remote.service';
import { StorageService } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';

const SESION: AuthSession = {
    userId: '6f576503-32bd-4f56-ac3f-0a1d3bce2127',
    accessToken: 'jwt-de-recuperacion',
    email: 'ovanequi.integration.e2e@gmail.com'
};

describe('RecuperarPage', () => {
    let component: RecuperarPage;
    let fixture: ComponentFixture<RecuperarPage>;
    let router: Router;
    let authRemote: MockedObject<Pick<AuthRemoteService, 'sesionRemota' | 'cambiarPasswordRemoto' | 'cerrarSesionRemota'>>;
    let storageService: MockedObject<Pick<StorageService, 'actualizarPasswordLocalTrasRecuperacion'>>;
    let loggingService: MockedObject<Pick<LoggingService, 'trace' | 'error'>>;

    beforeEach(async () => {
        authRemote = {
            sesionRemota: vi.fn().mockName("AuthRemoteService.sesionRemota").mockResolvedValue(SESION),
            cambiarPasswordRemoto: vi.fn().mockName("AuthRemoteService.cambiarPasswordRemoto")
                .mockResolvedValue('LOCAL_PENDIENTE'),
            cerrarSesionRemota: vi.fn().mockName("AuthRemoteService.cerrarSesionRemota").mockResolvedValue(undefined)
        };
        storageService = {
            actualizarPasswordLocalTrasRecuperacion: vi.fn().mockName("StorageService.actualizarPasswordLocalTrasRecuperacion")
                .mockResolvedValue(true)
        };
        loggingService = {
            trace: vi.fn().mockName("LoggingService.trace"),
            error: vi.fn().mockName("LoggingService.error")
        };

        TestBed.configureTestingModule({
            imports: [RecuperarPage],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                { provide: AuthRemoteService, useValue: authRemote },
                { provide: StorageService, useValue: storageService },
                { provide: LoggingService, useValue: loggingService }
            ]
        });

        fixture = TestBed.createComponent(RecuperarPage);
        component = fixture.componentInstance;
        router = TestBed.inject(Router);
        vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    it('should create', async () => {
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component).toBeTruthy();
    });

    it('con sesión de recuperación válida habilita el formulario', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.sesionValida()).toBe(true);
        expect(component.mensaje()).toBe('');
    });

    it('sin sesión de recuperación muestra aviso y no habilita el formulario', async () => {
        authRemote.sesionRemota.mockResolvedValue(null);

        fixture.detectChanges();
        await fixture.whenStable();

        expect(component.sesionValida()).toBe(false);
        expect(component.mensaje()).toContain('no es válido o expiró');
    });

    it('valida campos, contraseña fuerte y coincidencia antes de llamar al servicio', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        await component.restablecer();
        expect(component.mensaje()).toContain('Ingresa la nueva contraseña y su confirmación');

        component.password.set('debil');
        component.confirmPassword.set('debil');
        await component.restablecer();
        expect(component.mensaje()).toContain('mínimo 8 caracteres');

        component.password.set('NuevaClave9');
        component.confirmPassword.set('OtraClave9');
        await component.restablecer();
        expect(component.mensaje()).toContain('no coinciden');

        expect(authRemote.cambiarPasswordRemoto).not.toHaveBeenCalled();
    });

    it('éxito: actualiza Supabase, alinea el hash local, cierra sesión y vuelve al login', async () => {
        fixture.detectChanges();
        await fixture.whenStable();
        component.password.set('NuevaClave9');
        component.confirmPassword.set('NuevaClave9');

        vi.useFakeTimers();
        try {
            await component.restablecer();
            vi.advanceTimersByTime(1500);
        } finally {
            vi.useRealTimers();
        }

        expect(authRemote.cambiarPasswordRemoto).toHaveBeenCalledWith('NuevaClave9');
        expect(storageService.actualizarPasswordLocalTrasRecuperacion)
            .toHaveBeenCalledWith('ovanequi.integration.e2e@gmail.com', 'NuevaClave9');
        expect(authRemote.cerrarSesionRemota).toHaveBeenCalled();
        expect(component.mensaje()).toContain('Contraseña restablecida correctamente');
        expect(router.navigate).toHaveBeenCalledWith(['/login']);
    });

    it('DESCONOCIDO: informa que no se pudo confirmar con la nube', async () => {
        authRemote.cambiarPasswordRemoto.mockResolvedValue('DESCONOCIDO');
        fixture.detectChanges();
        await fixture.whenStable();
        component.password.set('NuevaClave9');
        component.confirmPassword.set('NuevaClave9');

        await component.restablecer();

        expect(component.mensaje()).toContain('No se pudo confirmar el cambio con la nube');
        expect(storageService.actualizarPasswordLocalTrasRecuperacion).not.toHaveBeenCalled();
        expect(authRemote.cerrarSesionRemota).not.toHaveBeenCalled();
    });

    it('error explícito de Supabase (IDLE): pide solicitar un nuevo enlace', async () => {
        authRemote.cambiarPasswordRemoto.mockResolvedValue('IDLE');
        fixture.detectChanges();
        await fixture.whenStable();
        component.password.set('NuevaClave9');
        component.confirmPassword.set('NuevaClave9');

        await component.restablecer();

        expect(component.mensaje()).toContain('Solicita un nuevo enlace');
    });

    it('un fallo inesperado no rompe la página', async () => {
        authRemote.cambiarPasswordRemoto.mockRejectedValue(new Error('boom'));
        fixture.detectChanges();
        await fixture.whenStable();
        component.password.set('NuevaClave9');
        component.confirmPassword.set('NuevaClave9');

        await component.restablecer();

        expect(component.mensaje()).toContain('No se pudo restablecer la contraseña');
        expect(loggingService.error).toHaveBeenCalledWith('recuperar', 'Error al restablecer la contraseña', 'boom');
        expect(component.procesando()).toBe(false);
    });

    it('irALogin navega a /login', () => {
        component.irALogin();
        expect(router.navigate).toHaveBeenCalledWith(['/login']);
    });
});
