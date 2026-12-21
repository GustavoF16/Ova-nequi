import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { HomePage } from './home.page';
import { StorageService } from '../services/storage.service';
import { NetworkService } from '../services/network.service';

describe('HomePage', () => {
  let component: HomePage;
  let fixture: ComponentFixture<HomePage>;
  let storageService: MockedObject<Pick<StorageService, 'loadLogin' | 'loadSettingsForUser' | 'logout'>>;
  let router: Router;

  beforeEach(async () => {
    storageService = {
      loadLogin: vi.fn().mockName("StorageService.loadLogin"),
      loadSettingsForUser: vi.fn().mockName("StorageService.loadSettingsForUser"),
      logout: vi.fn().mockName("StorageService.logout")
    };
    storageService.loadLogin.mockResolvedValue(null);
    storageService.loadSettingsForUser.mockResolvedValue(null);
    storageService.logout.mockResolvedValue();

    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: NetworkService, useValue: { online$: of(true), isOnline: true } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    document.body.removeAttribute('style');
  });

  function createPage(): void {
    fixture = TestBed.createComponent(HomePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('should create', () => {
    createPage();

    expect(component).toBeTruthy();
  });

  it('muestra la bienvenida y aplica la configuración del usuario con sesión', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    storageService.loadSettingsForUser.mockResolvedValue({ modoOscuro: true, tamanoTexto: 'grande' });

    createPage();

    await vi.waitFor(() => expect(component.bienvenida()).toContain('Bienvenido de nuevo, ana@example.com'));
    expect(document.body.style.fontSize).toBe('20px');
  });

  it('muestra la bienvenida por defecto sin sesión', async () => {
    createPage();

    await vi.waitFor(() => expect(component.bienvenida()).toBe('Bienvenido a OVA NEQUI'));
  });

  it('aplica los tamaños de texto pequeño y mediano', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    storageService.loadSettingsForUser.mockResolvedValue({ modoOscuro: false, tamanoTexto: 'pequeno' });

    createPage();
    await vi.waitFor(() => expect(document.body.style.fontSize).toBe('14px'));

    storageService.loadSettingsForUser.mockResolvedValue({ modoOscuro: false, tamanoTexto: 'medio' });
    await component.cargarBienvenida();

    expect(document.body.style.fontSize).toBe('16px');
  });

  it('registra un error si falla la carga de la bienvenida', async () => {
    storageService.loadLogin.mockRejectedValue(new Error('fallo'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    createPage();

    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    error.mockRestore();
  });

  it('cierra la sesión y navega al login', async () => {
    createPage();

    await component.logout();

    expect(storageService.logout).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });
});
