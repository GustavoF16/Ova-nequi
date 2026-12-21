import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { RecibirPagosPage } from './recibir-pagos.page';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

describe('RecibirPagosPage', () => {
  let component: RecibirPagosPage;
  let fixture: ComponentFixture<RecibirPagosPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadReceivePaymentsHistory' | 'saveReceivePaymentsAttempt' | 'saveModuleProgressForCurrentUser'>>;
  let onlineStatus: Subject<boolean>;

  beforeEach(async () => {
    onlineStatus = new Subject<boolean>();
    storageService = {
      loadReceivePaymentsHistory: vi.fn().mockName("StorageService.loadReceivePaymentsHistory"),
      saveReceivePaymentsAttempt: vi.fn().mockName("StorageService.saveReceivePaymentsAttempt"),
      saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
    };
    storageService.loadReceivePaymentsHistory.mockResolvedValue([]);
    storageService.saveReceivePaymentsAttempt.mockResolvedValue();
    storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [RecibirPagosPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: onlineStatus.asObservable(), isOnline: true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(RecibirPagosPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('carga el historial al iniciar', () => {
    expect(storageService.loadReceivePaymentsHistory).toHaveBeenCalled();
    expect(component.attempts()).toBe(0);
  });

  it('refresca la vista cuando cambia la conectividad', () => {
    onlineStatus.next(false);
    fixture.detectChanges();

    expect(component.isOnline()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sin conexión');
  });

  it('guarda la opción al iniciar el arrastre', () => {
    const dataTransfer = new DataTransfer();

    component.onDragStart(new DragEvent('dragstart', { dataTransfer }), 'verify-sender');

    expect(component.selectedOptionId()).toBe('verify-sender');
    expect(dataTransfer.getData('text/plain')).toBe('verify-sender');
  });

  it('prepara el destino al arrastrar encima', () => {
    const event = new DragEvent('dragover', { dataTransfer: new DataTransfer(), cancelable: true });

    component.onDragOver(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('muestra la opción soltada al soltar', () => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', 'verify-sender');

    component.onDrop(new DragEvent('drop', { dataTransfer }));

    expect(component.dropMessage()).toContain('Verificar nombre');
  });

  it('ignora un drop sin opción', () => {
    component.selectedOptionId.set(null);

    component.onDrop(new DragEvent('drop', { dataTransfer: new DataTransfer() }));

    expect(component.dropMessage()).toBe('Arrastra la opción correcta hasta aquí.');
  });

  it('pide seleccionar una opción antes de validar', async () => {
    await component.validarRespuesta();

    expect(component.feedback()).toContain('Arrastra una opción');
    expect(storageService.saveReceivePaymentsAttempt).not.toHaveBeenCalled();
  });

  it('valida la opción correcta, guarda el intento y actualiza el progreso', async () => {
    component.selectedOptionId.set('verify-sender');

    await component.validarRespuesta();

    expect(storageService.saveReceivePaymentsAttempt).toHaveBeenCalledWith(expect.objectContaining({
      selectedOption: 'verify-sender',
      isCorrect: true
    }));
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('receivePayments', 1);
    expect(component.feedback()).toContain('Correcto');
  });

  it('valida una opción incorrecta con progreso parcial', async () => {
    component.selectedOptionId.set('share-password');

    await component.validarRespuesta();

    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('receivePayments', 0.5);
    expect(component.feedback()).toContain('Intenta de nuevo');
  });
});
