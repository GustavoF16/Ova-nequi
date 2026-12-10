import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { CertificadosPage } from './certificados.page';
import { NetworkService } from '../../services/network.service';
import { StorageService } from '../../services/storage.service';
import { of } from 'rxjs';

describe('CertificadosPage', () => {
    let component: CertificadosPage;
    let fixture: ComponentFixture<CertificadosPage>;
    let storageService: MockedObject<Pick<StorageService,
        'loadLogin' | 'loadUserProfile' | 'loadCertificate' | 'loadAllModuleProgressForCurrentUser' |
        'saveCertificate' | 'saveModuleProgressForCurrentUser'>>;

    beforeEach(() => {
        storageService = {
            loadLogin: vi.fn().mockName("StorageService.loadLogin"),
            loadUserProfile: vi.fn().mockName("StorageService.loadUserProfile"),
            loadCertificate: vi.fn().mockName("StorageService.loadCertificate"),
            loadAllModuleProgressForCurrentUser: vi.fn().mockName("StorageService.loadAllModuleProgressForCurrentUser"),
            saveCertificate: vi.fn().mockName("StorageService.saveCertificate"),
            saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
        };
        storageService.loadLogin.mockResolvedValue(null);
        storageService.loadUserProfile.mockResolvedValue(null);
        storageService.loadCertificate.mockResolvedValue(null);
        storageService.loadAllModuleProgressForCurrentUser.mockResolvedValue({});
        storageService.saveCertificate.mockResolvedValue();
        storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

        TestBed.configureTestingModule({
            imports: [CertificadosPage],
            providers: [
                provideHttpClient(),
                provideRouter([]),
                {
                    provide: NetworkService,
                    useValue: { online$: of(true), isOnline: true }
                },
                { provide: StorageService, useValue: storageService }
            ]
        });

        fixture = TestBed.createComponent(CertificadosPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('loads the logged-in learner and saved certificate date', async () => {
        storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
        storageService.loadUserProfile.mockResolvedValue({
            email: 'ana@example.com',
            nombre: 'Ana',
            apellido: 'Pérez',
            cedula: '123456'
        });
        storageService.loadCertificate.mockResolvedValue({
            nombre: 'Ana Pérez',
            fecha: '08/12/2026'
        });

        await component.cargarCertificado();

        expect(component.nombre).toBe('Ana Pérez');
        expect(component.cedula).toBe('123456');
        expect(component.fecha).toBe('08/12/2026');
    });

    it('blocks certificate generation until all required activities are complete', async () => {
        await component.generarCertificado();

        expect(component.mensaje).toContain('Debes completar todos los módulos');
        expect(storageService.saveCertificate).not.toHaveBeenCalled();
        expect(storageService.saveModuleProgressForCurrentUser).not.toHaveBeenCalled();
    });

    it('saves the certificate and certificate progress after course completion', async () => {
        storageService.loadAllModuleProgressForCurrentUser.mockResolvedValue({
            sendMoney: 1,
            receivePayments: 1,
            payServices: 1,
            simulation: 1,
            survey: 1
        });
        component.nombre = 'Ana Pérez';
        component.fecha = '08/12/2026';

        await component.generarCertificado();

        expect(storageService.saveCertificate).toHaveBeenCalledWith({
            nombre: 'Ana Pérez',
            fecha: '08/12/2026'
        });
        expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('certificate', 1);
        expect(component.mensaje).toBe('✅ Certificado generado correctamente');
        expect(component.generando).toBe(false);
    });
});
