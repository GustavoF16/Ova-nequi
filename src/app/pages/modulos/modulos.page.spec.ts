import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { ModulosPage } from './modulos.page';
import { StorageService } from '../../services/storage.service';

describe('ModulosPage', () => {
  let component: ModulosPage;
  let fixture: ComponentFixture<ModulosPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ModulosPage],
      providers: [provideHttpClient(withXhr()), provideRouter([])]
    });

    fixture = TestBed.createComponent(ModulosPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('recalcula el progreso de módulos cada vez que la página vuelve a estar activa', async () => {
    const storageService = TestBed.inject(StorageService);
    vi.spyOn(storageService, 'loadModuleProgressForCurrentUser')
      .mockImplementation(async (moduleId: string) => {
        if (moduleId === 'sendMoney') return 1;
        if (moduleId === 'receivePayments') return 0.5;
        return 0;
      });
    const save = vi.spyOn(storageService, 'saveModuleProgressForCurrentUser')
      .mockResolvedValue(undefined);

    component.ionViewWillEnter();

    await vi.waitFor(() => expect(save).toHaveBeenCalledWith('modulos', 0.5));
  });

  it('rechaza archivos que no son VTT', () => {
    const file = new File(['texto'], 'nota.txt', { type: 'text/plain' });

    component.onSubtitleFileSelected({ target: { files: [file] } } as unknown as Event);

    expect(component.captionNotice()).toBe('Solo se admite un archivo VTT para subtítulos.');
  });

  it('ignora un input sin archivos', () => {
    component.captionNotice.set('sin cambios');

    component.onSubtitleFileSelected({ target: { files: [] } } as unknown as Event);

    expect(component.captionNotice()).toBe('sin cambios');
  });

  it('carga un archivo VTT y lo anuncia', () => {
    const file = new File(['WEBVTT'], 'subtitulos.vtt', { type: 'text/vtt' });
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:subtitulos');

    component.onSubtitleFileSelected({ target: { files: [file] } } as unknown as Event);

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(component.captionNotice()).toContain('subtitulos.vtt');
    createObjectURL.mockRestore();
  });
});
