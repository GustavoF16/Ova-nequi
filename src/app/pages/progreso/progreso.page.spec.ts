import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ProgresoPage } from './progreso.page';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

describe('ProgresoPage', () => {
  let component: ProgresoPage;
  let fixture: ComponentFixture<ProgresoPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadAllModuleProgressForCurrentUser' | 'loadOverallProgressForCurrentUser'>>;

  beforeEach(async () => {
    storageService = {
      loadAllModuleProgressForCurrentUser: vi.fn().mockName("StorageService.loadAllModuleProgressForCurrentUser"),
      loadOverallProgressForCurrentUser: vi.fn().mockName("StorageService.loadOverallProgressForCurrentUser")
    };
    storageService.loadAllModuleProgressForCurrentUser.mockResolvedValue({});
    storageService.loadOverallProgressForCurrentUser.mockResolvedValue(0);

    await TestBed.configureTestingModule({
      imports: [ProgresoPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: of(true), isOnline: true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ProgresoPage);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();

    expect(component).toBeTruthy();
  });

  it('avisa cuando el curso está a medias', async () => {
    storageService.loadOverallProgressForCurrentUser.mockResolvedValue(0.6);

    fixture.detectChanges();
    await vi.waitFor(() => expect(component.progreso()).toBeCloseTo(0.6, 5));

    expect(component.mensaje()).toBe('👍 Vas muy bien, sigue así.');
  });

  it('limita el progreso al 100% y felicita al completar el curso', async () => {
    storageService.loadOverallProgressForCurrentUser.mockResolvedValue(1.5);

    fixture.detectChanges();
    await vi.waitFor(() => expect(component.progreso()).toBe(1));

    expect(component.mensaje()).toBe('🎉 Has completado todo el curso.');
  });

  it('muestra el mensaje inicial cuando no hay avance', async () => {
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.mensaje()).toBe('🚀 Comienza a aprender con los módulos.'));
  });

  it('muestra cargando hasta leer el progreso guardado', async () => {
    let resolveProgress!: (value: number) => void;
    storageService.loadOverallProgressForCurrentUser.mockReturnValue(new Promise(resolve => {
      resolveProgress = resolve;
    }));

    fixture.detectChanges();

    expect(component.cargando()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Cargando tu progreso…');

    resolveProgress(0.83);
    await vi.waitFor(() => expect(component.cargando()).toBe(false));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('83%');
    expect(fixture.nativeElement.textContent).not.toContain('Cargando tu progreso…');
  });

  it('devuelve 0 para un módulo sin progreso', () => {
    expect(component.getModuleProgress('survey')).toBe(0);

    component.moduleProgress.set({ survey: 0.5 });

    expect(component.getModuleProgress('survey')).toBe(0.5);
  });
});
