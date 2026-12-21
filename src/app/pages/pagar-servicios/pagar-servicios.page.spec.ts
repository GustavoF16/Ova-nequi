import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { NetworkService } from '../../services/network.service';
import { StorageService } from '../../services/storage.service';
import { PagarServiciosPage } from './pagar-servicios.page';

describe('PagarServiciosPage', () => {
  let fixture: ComponentFixture<PagarServiciosPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadPayServicesHistory' | 'savePayServicesAttempt' | 'saveModuleProgressForCurrentUser'>>;
  let onlineStatus: Subject<boolean>;

  beforeEach(async () => {
    onlineStatus = new Subject<boolean>();
    storageService = {
      loadPayServicesHistory: vi.fn().mockName("StorageService.loadPayServicesHistory"),
      savePayServicesAttempt: vi.fn().mockName("StorageService.savePayServicesAttempt"),
      saveModuleProgressForCurrentUser: vi.fn().mockName("StorageService.saveModuleProgressForCurrentUser")
    };
    storageService.loadPayServicesHistory.mockResolvedValue([]);
    storageService.savePayServicesAttempt.mockResolvedValue();
    storageService.saveModuleProgressForCurrentUser.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [PagarServiciosPage],
      providers: [
        provideRouter([]),
        { provide: NetworkService, useValue: { online$: onlineStatus.asObservable(), isOnline: true } },
        { provide: StorageService, useValue: storageService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PagarServiciosPage);
  });

  it('renders repeated letters without duplicate tracking keys', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fixture.detectChanges();

    const rows = Array.from(fixture.nativeElement.querySelectorAll('.word-grid .grid-row')) as HTMLElement[];
    expect(rows.map(row => Array.from(row.querySelectorAll('.grid-cell')).map(cell => cell.textContent?.trim())))
      .toEqual(fixture.componentInstance.wordSearchGrid);
    expect(vi.mocked(warning).mock.calls.some(args => args.some(arg => String(arg).includes('NG0955')))).toBe(false);
  });

  it('carga el historial al iniciar', () => {
    fixture.detectChanges();

    expect(storageService.loadPayServicesHistory).toHaveBeenCalled();
  });

  it('refresca la vista cuando cambia la conectividad', () => {
    fixture.detectChanges();

    onlineStatus.next(false);
    fixture.detectChanges();

    expect(fixture.componentInstance.isOnline()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Sin conexión');
  });

  it('califica el crucigrama parcialmente y guarda el intento', async () => {
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.crosswordAnswers.set({ factura: 'factura', codigo: 'CODIGO', saldo: '', pago: '' });

    await page.validateCrossword();

    expect(page.crosswordScore()).toBe(50);
    expect(page.crosswordFeedback()).toContain('Sigue intentándolo');
    expect(storageService.savePayServicesAttempt).toHaveBeenCalledWith(expect.objectContaining({
      score: 25,
      completed: false
    }));
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('payServices', 0.25);
  });

  it('completa el crucigrama ignorando espacios y mayúsculas', async () => {
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.crosswordAnswers.set({ factura: ' Factura ', codigo: 'codigo', saldo: 'SALDO', pago: 'Pago' });

    await page.validateCrossword();

    expect(page.crosswordScore()).toBe(100);
    expect(page.crosswordFeedback()).toContain('Crucigrama completo');
  });

  it('marca palabras encontradas y actualiza el feedback', () => {
    fixture.detectChanges();
    const page = fixture.componentInstance;

    page.toggleWord(page.wordSearchWords()[0]);

    expect(page.wordSearchWords()[0].found).toBe(true);
    expect(page.wordSearchSelection()).toEqual(['SERVICIO']);
    expect(page.wordSearchFeedback()).toContain('1 de 4');
    expect(page.getFoundCount()).toBe(1);
  });

  it('guarda el intento al finalizar la sopa de letras', async () => {
    fixture.detectChanges();
    const page = fixture.componentInstance;
    page.wordSearchWords.set(page.wordSearchWords().map(word => ({ ...word, found: true })));

    await page.finishWordSearch();

    expect(page.wordSearchFeedback()).toContain('Encontraste todas');
    expect(storageService.savePayServicesAttempt).toHaveBeenCalled();
    expect(storageService.saveModuleProgressForCurrentUser).toHaveBeenCalledWith('payServices', 0.5);
  });
});
