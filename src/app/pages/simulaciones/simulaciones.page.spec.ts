import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SimulacionesPage } from './simulaciones.page';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

describe('SimulacionesPage', () => {
  let component: SimulacionesPage;
  let fixture: ComponentFixture<SimulacionesPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadSimulation' | 'saveSimulation' | 'saveModuleProgressForCurrentUser'>>;

  beforeEach(async () => {
    storageService = {
      loadSimulation: vi.fn().mockName("StorageService.loadSimulation"),
      saveSimulation: vi.fn().mockName("StorageService.saveSimulation"),
      saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
    };
    storageService.loadSimulation.mockResolvedValue(null);
    storageService.saveSimulation.mockResolvedValue();
    storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [SimulacionesPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: of(true), isOnline: true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SimulacionesPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('actualiza el número desde el formulario', () => {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#numero');

    input.value = '3001112233';
    input.dispatchEvent(new Event('input'));

    expect(component.numero()).toBe('3001112233');
  });

  it('recupera la simulación guardada al iniciar', async () => {
    storageService.loadSimulation.mockResolvedValue({ numero: '3001234567', monto: 50 });

    await component.cargarSimulacion();

    expect(component.numero()).toBe('3001234567');
    expect(component.monto()).toBe(50);
  });

  it('exige número y monto antes de enviar', async () => {
    component.numero.set('');
    component.monto.set(0);

    await component.enviar();

    expect(component.mensaje()).toContain('Complete todos los campos');
    expect(storageService.saveSimulation).not.toHaveBeenCalled();
  });

  it('guarda la simulación y el progreso del módulo', async () => {
    component.numero.set('3001234567');
    component.monto.set(100);

    await component.enviar();

    expect(storageService.saveSimulation).toHaveBeenCalledWith({ numero: '3001234567', monto: 100 });
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('simulation', 1);
    expect(component.mensaje()).toContain('Dinero enviado correctamente');
    expect(component.enviando()).toBe(false);
  });

  it('ignora un segundo envío mientras el primero está en curso', async () => {
    component.numero.set('3001234567');
    component.monto.set(100);
    component.enviando.set(true);

    await component.enviar();

    expect(storageService.saveSimulation).not.toHaveBeenCalled();
  });
});
