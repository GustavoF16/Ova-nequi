import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { ModulosPage } from './modulos.page';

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

  it('rechaza archivos que no son VTT', () => {
    const file = new File(['texto'], 'nota.txt', { type: 'text/plain' });

    component.onSubtitleFileSelected({ target: { files: [file] } } as unknown as Event);

    expect(component.captionNotice).toBe('Solo se admite un archivo VTT para subtítulos.');
  });

  it('ignora un input sin archivos', () => {
    component.captionNotice = 'sin cambios';

    component.onSubtitleFileSelected({ target: { files: [] } } as unknown as Event);

    expect(component.captionNotice).toBe('sin cambios');
  });

  it('carga un archivo VTT y lo anuncia', () => {
    const file = new File(['WEBVTT'], 'subtitulos.vtt', { type: 'text/vtt' });
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:subtitulos');

    component.onSubtitleFileSelected({ target: { files: [file] } } as unknown as Event);

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(component.captionNotice).toContain('subtitulos.vtt');
    createObjectURL.mockRestore();
  });
});
