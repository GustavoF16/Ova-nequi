import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { CertificateDocument, CertificadosPage } from './certificados.page';
import { Capacitor } from '@capacitor/core';
import { NetworkService } from '../../services/network.service';
import { StorageService } from '../../services/storage.service';
import { Subject } from 'rxjs';

describe('CertificadosPage', () => {
    let component: CertificadosPage;
    let fixture: ComponentFixture<CertificadosPage>;
    let storageService: MockedObject<Pick<StorageService,
        'loadLogin' | 'loadUserProfile' | 'loadCertificate' | 'loadAllModuleProgressForCurrentUser' |
        'saveCertificate' | 'saveModuleProgressForCurrentUser'>>;
    let onlineStatus: Subject<boolean>;

    beforeEach(() => {
        onlineStatus = new Subject<boolean>();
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
                provideHttpClient(withXhr()),
                provideRouter([]),
                {
                    provide: NetworkService,
                    useValue: { online$: onlineStatus.asObservable(), isOnline: true }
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

    it('refresca la vista cuando cambia la conectividad', () => {
        onlineStatus.next(false);
        fixture.detectChanges();

        expect(component.isOnline()).toBe(false);
        expect(fixture.nativeElement.textContent).toContain('No hay conexión');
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

        expect(component.nombre()).toBe('Ana Pérez');
        expect(component.cedula()).toBe('123456');
        expect(component.fecha()).toBe('08/12/2026');
    });

    it('blocks certificate generation until all required activities are complete', async () => {
        await component.generarCertificado();

        expect(component.mensaje()).toContain('Debes completar todos los módulos');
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
        component.nombre.set('Ana Pérez');
        component.fecha.set('08/12/2026');

        await component.generarCertificado();

        expect(storageService.saveCertificate).toHaveBeenCalledWith({
            nombre: 'Ana Pérez',
            fecha: '08/12/2026'
        });
        expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('certificate', 1);
        expect(component.mensaje()).toBe('✅ Certificado generado correctamente');
        expect(component.generando()).toBe(false);
    });

    it('prevents a second save while course completion is being checked', async () => {
        let completeCheck!: (progress: Record<string, number>) => void;
        storageService.loadAllModuleProgressForCurrentUser.mockReturnValue(new Promise(resolve => {
            completeCheck = resolve;
        }));

        const firstSave = component.generarCertificado();
        await component.generarCertificado();
        completeCheck({ sendMoney: 1, receivePayments: 1, payServices: 1, simulation: 1, survey: 1 });
        await firstSave;

        expect(storageService.loadAllModuleProgressForCurrentUser).toHaveBeenCalledTimes(1);
        expect(storageService.saveCertificate).toHaveBeenCalledTimes(1);
    });

    it.each([
        [true, '📄 PDF guardado correctamente'],
        [false, 'Guardado del PDF cancelado']
    ])('reports the Android document picker result', async (saved, message) => {
        storageService.loadAllModuleProgressForCurrentUser.mockResolvedValue({
            sendMoney: 1, receivePayments: 1, payServices: 1, simulation: 1, survey: 1
        });
        const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const save = vi.spyOn(CertificateDocument, 'save').mockResolvedValue({ saved });

        try {
            await component.descargarPDF();
            expect(save).toHaveBeenCalledWith({
                fileName: 'certificado-nequi.pdf',
                data: expect.stringMatching(/^JVBER/)
            });
            expect(component.mensaje()).toBe(message);
        } finally {
            save.mockRestore();
            platform.mockRestore();
        }
    });

    it('blocks the PDF download until all required activities are complete', async () => {
        await component.descargarPDF();

        expect(component.mensaje()).toContain('antes de descargar');
    });

    it('reports an Android document save failure', async () => {
        storageService.loadAllModuleProgressForCurrentUser.mockResolvedValue({
            sendMoney: 1, receivePayments: 1, payServices: 1, simulation: 1, survey: 1
        });
        const platform = vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
        const save = vi.spyOn(CertificateDocument, 'save').mockRejectedValue(new Error('save failed'));
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            await component.descargarPDF();
            expect(component.mensaje()).toBe('❌ Error guardando PDF');
            expect(log).toHaveBeenCalled();
        } finally {
            log.mockRestore();
            save.mockRestore();
            platform.mockRestore();
        }
    });

});
