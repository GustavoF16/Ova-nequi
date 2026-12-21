import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { EnviarDineroPage } from './enviar-dinero.page';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

describe('EnviarDineroPage', () => {
  let component: EnviarDineroPage;
  let fixture: ComponentFixture<EnviarDineroPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadSendMoneyLesson' | 'saveSendMoneyLesson' | 'saveModuleProgressForCurrentUser'>>;

  beforeEach(async () => {
    storageService = {
      loadSendMoneyLesson: vi.fn().mockName("StorageService.loadSendMoneyLesson"),
      saveSendMoneyLesson: vi.fn().mockName("StorageService.saveSendMoneyLesson"),
      saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
    };
    storageService.loadSendMoneyLesson.mockResolvedValue(null);
    storageService.saveSendMoneyLesson.mockResolvedValue();
    storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [EnviarDineroPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: of(true), isOnline: true } }
      ]
    }).compileComponents();
  });

  function createPage(): void {
    fixture = TestBed.createComponent(EnviarDineroPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('carga la última lección guardada al iniciar', async () => {
    storageService.loadSendMoneyLesson.mockResolvedValue({
      pregunta1: 'revisar-numero',
      pregunta2: 'confirmar-monto',
      pregunta3: 'guardar-comprobante',
      score: 100,
      completed: true,
      savedAt: '2026-12-17T10:00:00.000Z'
    });

    createPage();

    await vi.waitFor(() => expect(component.puntaje()).toBe(100));
    expect(component.respuesta1()).toBe('revisar-numero');
    expect(component.mensaje()).toContain('Ya completaste este módulo');
  });

  it('pide responder las 3 preguntas antes de calificar', async () => {
    createPage();

    await component.calificarRespuestas();

    expect(component.mensaje()).toContain('Responde las 3 preguntas');
    expect(storageService.saveSendMoneyLesson).not.toHaveBeenCalled();
  });

  it('califica las respuestas correctas y guarda el progreso completo', async () => {
    createPage();
    component.respuesta1.set('revisar-numero');
    component.respuesta2.set('confirmar-monto');
    component.respuesta3.set('guardar-comprobante');

    await component.calificarRespuestas();

    expect(component.puntaje()).toBe(100);
    expect(storageService.saveSendMoneyLesson).toHaveBeenCalledWith(expect.objectContaining({
      score: 100,
      completed: true
    }));
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('sendMoney', 1);
    expect(component.mensaje()).toContain('Respuestas correctas');
  });

  it('califica parcialmente cuando solo una respuesta es correcta', async () => {
    createPage();
    component.respuesta1.set('revisar-numero');
    component.respuesta2.set('otra');
    component.respuesta3.set('otra');

    await component.calificarRespuestas();

    expect(component.puntaje()).toBe(33);
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('sendMoney', 0.33);
    expect(component.mensaje()).toContain('Buen intento');
  });
});
