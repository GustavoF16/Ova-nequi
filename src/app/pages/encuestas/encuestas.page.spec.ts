import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { EncuestasPage } from './encuestas.page';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

describe('EncuestasPage', () => {
  let component: EncuestasPage;
  let fixture: ComponentFixture<EncuestasPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadSurvey' | 'saveSurvey' | 'saveModuleProgressForCurrentUser'>>;
  let online: BehaviorSubject<boolean>;

  beforeEach(async () => {
    online = new BehaviorSubject(true);
    storageService = {
      loadSurvey: vi.fn().mockName("StorageService.loadSurvey"),
      saveSurvey: vi.fn().mockName("StorageService.saveSurvey"),
      saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
    };
    storageService.loadSurvey.mockResolvedValue(null);
    storageService.saveSurvey.mockResolvedValue();
    storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [EncuestasPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: online.asObservable(), isOnline: true } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EncuestasPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('actualiza la respuesta desde el formulario', () => {
    const radio: HTMLInputElement =
      fixture.nativeElement.querySelector('input[name="pregunta1"][value="si"]');

    radio.checked = true;
    radio.dispatchEvent(new Event('change'));

    expect(component.respuesta1()).toBe('si');
  });

  it('carga las respuestas guardadas al iniciar', async () => {
    storageService.loadSurvey.mockResolvedValue({ respuesta1: 'si', respuesta2: 'no' });

    await component.cargarEncuesta();

    expect(component.respuesta1()).toBe('si');
    expect(component.respuesta2()).toBe('no');
  });

  it('pide responder todas las preguntas', async () => {
    await component.enviarEncuesta();

    expect(component.mensaje()).toContain('Debes responder todas las preguntas');
    expect(storageService.saveSurvey).not.toHaveBeenCalled();
  });

  it('envía la encuesta y guarda el progreso estando en línea', async () => {
    component.respuesta1.set('si');
    component.respuesta2.set('no');

    await component.enviarEncuesta();

    expect(storageService.saveSurvey).toHaveBeenCalledWith({ respuesta1: 'si', respuesta2: 'no' });
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('survey', 1);
    expect(component.mensaje()).toContain('enviada correctamente');
  });

  it('avisa que la encuesta se enviará al recuperar la conexión', async () => {
    online.next(false);
    component.respuesta1.set('si');
    component.respuesta2.set('si');

    await component.enviarEncuesta();

    expect(component.mensaje()).toContain('guardada localmente');
  });
});
