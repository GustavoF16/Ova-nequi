import type { MockedObject } from "vitest";
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ConfiguracionPage } from './configuracion.page';
import { StorageService, ChangePasswordResult } from '../../services/storage.service';
import { LoggingService } from '../../services/logging.service';

describe('ConfiguracionPage', () => {
  let component: ConfiguracionPage;
  let fixture: ComponentFixture<ConfiguracionPage>;
  let storageService: MockedObject<Pick<StorageService,
    'loadLogin' | 'loadSettingsForUser' | 'loadSettings' | 'saveSettingsForUser' | 'saveSettings' | 'changePassword'>>;
  let loggingService: MockedObject<Pick<LoggingService, 'export' | 'error' | 'trace' | 'clear' | 'isDevEchoEnabled' | 'setDevEcho'>>;

  beforeEach(async () => {
    storageService = {
      loadLogin: vi.fn().mockName("StorageService.loadLogin"),
      loadSettingsForUser: vi.fn().mockName("StorageService.loadSettingsForUser"),
      loadSettings: vi.fn().mockName("StorageService.loadSettings"),
      saveSettingsForUser: vi.fn().mockName("StorageService.saveSettingsForUser"),
      saveSettings: vi.fn().mockName("StorageService.saveSettings"),
      changePassword: vi.fn().mockName("StorageService.changePassword")
    };
    storageService.loadLogin.mockResolvedValue(null);
    storageService.loadSettingsForUser.mockResolvedValue(null);
    storageService.loadSettings.mockResolvedValue(null);
    storageService.saveSettingsForUser.mockResolvedValue();
    storageService.saveSettings.mockResolvedValue();
    storageService.changePassword.mockResolvedValue('ok');

    loggingService = {
      export: vi.fn().mockName("LoggingService.export"),
      error: vi.fn().mockName("LoggingService.error"),
      trace: vi.fn().mockName("LoggingService.trace"),
      clear: vi.fn().mockName("LoggingService.clear"),
      isDevEchoEnabled: vi.fn().mockName("LoggingService.isDevEchoEnabled"),
      setDevEcho: vi.fn().mockName("LoggingService.setDevEcho")
    };
    loggingService.export.mockResolvedValue({ fileName: 'log.txt', destination: 'descarga del navegador' });
    loggingService.isDevEchoEnabled.mockReturnValue(false);

    await TestBed.configureTestingModule({
      imports: [ConfiguracionPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: LoggingService, useValue: loggingService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ConfiguracionPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    document.body.classList.remove('dark', 'text-small', 'text-medium', 'text-large');
  });

  it('creates the configuration page', () => {
    expect(component).toBeTruthy();
  });

  it('carga la configuración guardada del usuario', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    storageService.loadSettingsForUser.mockResolvedValue({ modoOscuro: true, tamanoTexto: 'grande' });

    await component.cargarConfiguracion();

    expect(component.modoOscuro()).toBe(true);
    expect(component.tamanoTexto()).toBe('grande');
    expect(document.body.classList.contains('dark')).toBe(true);
    expect(document.body.classList.contains('text-large')).toBe(true);
  });

  it('usa la configuración global cuando el usuario no tiene una', async () => {
    storageService.loadSettings.mockResolvedValue({ modoOscuro: false, tamanoTexto: 'pequeno' });

    await component.cargarConfiguracion();

    expect(component.tamanoTexto()).toBe('pequeno');
    expect(document.body.classList.contains('text-small')).toBe(true);
  });

  it('reemplaza la clase de tamaño anterior al cambiar el tamaño de texto', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.tamanoTexto.set('grande');

    await component.cambiarTexto();

    expect(document.body.classList.contains('text-large')).toBe(true);

    component.tamanoTexto.set('pequeno');

    await component.cambiarTexto();

    expect(document.body.classList.contains('text-small')).toBe(true);
    expect(document.body.classList.contains('text-large')).toBe(false);
    expect(document.body.classList.contains('text-medium')).toBe(false);
  });

  it('guarda el modo oscuro del usuario y lo aplica', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.modoOscuro.set(true);

    await component.cambiarModo();

    expect(storageService.saveSettingsForUser).toHaveBeenCalledWith('ana@example.com', {
      modoOscuro: true,
      tamanoTexto: 'medio'
    });
    expect(document.body.classList.contains('dark')).toBe(true);
    expect(component.mensaje()).toContain('Modo oscuro activado');
  });

  it('guarda el tamaño de texto global sin sesión', async () => {
    component.tamanoTexto.set('grande');

    await component.cambiarTexto();

    expect(storageService.saveSettings).toHaveBeenCalledWith({
      modoOscuro: false,
      tamanoTexto: 'grande'
    });
    expect(component.mensaje()).toContain('Tamaño de texto cambiado');
  });

  it('exporta los registros en el formato pedido', async () => {
    await component.exportarLogs('csv');

    expect(loggingService.export).toHaveBeenCalledWith('csv');
    expect(component.mensaje()).toContain('CSV');
    expect(component.mensaje()).toContain('descarga del navegador');
  });

  it('informa cuando la exportación falla', async () => {
    loggingService.export.mockRejectedValue(new Error('sin espacio'));

    await component.exportarLogs('json');

    expect(component.mensaje()).toContain('No se pudieron exportar');
    expect(loggingService.error).toHaveBeenCalled();
  });

  it('limpia los registros de diagnóstico', () => {
    component.limpiarLogs();

    expect(loggingService.clear).toHaveBeenCalledTimes(1);
    expect(component.mensaje()).toContain('eliminados');
  });

  it('activa el eco de depuración en consola', () => {
    component.ecoDepuracion.set(true);

    component.cambiarEcoDepuracion();

    expect(loggingService.setDevEcho).toHaveBeenCalledWith(true);
    expect(component.mensaje()).toContain('Eco de depuración activado');
  });

  it('guarda el modo oscuro global sin sesión', async () => {
    component.modoOscuro.set(true);

    await component.cambiarModo();

    expect(storageService.saveSettings).toHaveBeenCalledWith({
      modoOscuro: true,
      tamanoTexto: 'medio'
    });
  });

  it('guarda el tamaño de texto del usuario con sesión', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.tamanoTexto.set('grande');

    await component.cambiarTexto();

    expect(storageService.saveSettingsForUser).toHaveBeenCalledWith('ana@example.com', {
      modoOscuro: false,
      tamanoTexto: 'grande'
    });
  });

  it('registra un error si falla la carga de la configuración', async () => {
    storageService.loadLogin.mockRejectedValue(new Error('fallo'));
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    component.ngOnInit();

    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    error.mockRestore();
  });

  it('cambia la contraseña del usuario verificado por la sesión activa', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('NuevaClave2');

    await component.cambiarContrasena();

    expect(storageService.changePassword).toHaveBeenCalledWith('ana@example.com', 'Password1', 'NuevaClave2');
    expect(component.mensajeContrasena()).toContain('actualizada correctamente');
    expect(component.contrasenaActual()).toBe('');
    expect(component.nuevaContrasena()).toBe('');
    expect(component.confirmarNuevaContrasena()).toBe('');
  });

  it('rechaza contraseñas nuevas débiles o que no coinciden sin llamar al servicio', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('debil');
    component.confirmarNuevaContrasena.set('debil');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('mínimo 8 caracteres');
    expect(storageService.changePassword).not.toHaveBeenCalled();

    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('OtraClave3');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('no coinciden');
    expect(storageService.changePassword).not.toHaveBeenCalled();
  });

  it('informa cuando la contraseña actual no es correcta', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    storageService.changePassword.mockResolvedValue('contrasena-actual-incorrecta');
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('NuevaClave2');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('actual no es correcta');
    expect(component.nuevaContrasena()).toBe('NuevaClave2');
  });

  it('explica cada resultado remoto del cambio de contraseña (5.5)', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('NuevaClave2');

    const casos: Array<[ChangePasswordResult, string]> = [
      ['sin-sesion-remota', 'conexión y sesión activa'],
      ['verificacion-pendiente', 'se reintentará'],
      ['reconciliacion-requerida', 'introduce en «contraseña actual»'],
      ['material-perdido', 'ya cambió en la nube'],
      ['reconciliacion-verificada', 'repite el cambio'],
      ['cambio-nube-confirmar', 'repite para confirmarla'],
      ['cuenta-no-esperada', 'cuenta correcta'],
      ['remoto-desc-conocido', 'No se pudo confirmar el cambio'],
      ['remoto-rechazado', 'La nube rechazó el cambio'],
      ['local-pendiente', 'el guardado local falló']
    ];

    for (const [resultado, fragmento] of casos) {
      storageService.changePassword.mockResolvedValue(resultado);
      await component.cambiarContrasena();
      expect(component.mensajeContrasena()).toContain(fragmento);
      // Solo 'ok' limpia los campos: en el resto el usuario puede reintentar.
      expect(component.contrasenaActual()).toBe('Password1');
    }
  });

  it('pide los campos completos y una sesión activa para cambiar la contraseña', async () => {
    component.contrasenaActual.set('Password1');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('Ingresa la contraseña actual y la nueva');

    storageService.loadLogin.mockResolvedValue(null);
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('NuevaClave2');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('iniciar sesión');
    expect(storageService.changePassword).not.toHaveBeenCalled();
  });

  it('registra un error si falla el cambio de contraseña', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });
    storageService.changePassword.mockRejectedValue(new Error('fallo'));
    component.contrasenaActual.set('Password1');
    component.nuevaContrasena.set('NuevaClave2');
    component.confirmarNuevaContrasena.set('NuevaClave2');

    await component.cambiarContrasena();

    expect(component.mensajeContrasena()).toContain('No se pudo cambiar');
    expect(loggingService.error).toHaveBeenCalledWith('password', 'No se pudo cambiar la contraseña', 'fallo');
  });
});
