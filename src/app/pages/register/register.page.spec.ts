import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RegisterPage } from './register.page';
import { LoggingService } from '../../services/logging.service';
import { StorageService } from '../../services/storage.service';

describe('RegisterPage', () => {
  let component: RegisterPage;
  let fixture: ComponentFixture<RegisterPage>;
  let storageService: jasmine.SpyObj<StorageService>;
  let loggingService: jasmine.SpyObj<LoggingService>;

  beforeEach(() => {
    storageService = jasmine.createSpyObj<StorageService>(
      'StorageService',
      ['loadUserProfile', 'hashPassword', 'saveUserProfile', 'saveSettingsForUser']
    );
    storageService.loadUserProfile.and.resolveTo(null);
    storageService.hashPassword.and.resolveTo({ salt: 'salt', hash: 'hash' });
    storageService.saveUserProfile.and.resolveTo();
    storageService.saveSettingsForUser.and.resolveTo();
    loggingService = jasmine.createSpyObj<LoggingService>('LoggingService', ['error']);

    TestBed.configureTestingModule({
      imports: [RegisterPage],
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService },
        { provide: LoggingService, useValue: loggingService }
      ]
    });

    fixture = TestBed.createComponent(RegisterPage);
    component = fixture.componentInstance;
  });

  it('creates an account without logging the email to the console', async () => {
    const consoleLog = spyOn(console, 'log');
    component.nombre = 'Ana';
    component.apellido = 'Pérez';
    component.cedula = '123456';
    component.email = ' ANA@EXAMPLE.COM ';
    component.password = 'Password1';
    component.confirmPassword = 'Password1';

    await component.register();

    expect(storageService.saveUserProfile).toHaveBeenCalledWith(jasmine.objectContaining({
      email: 'ana@example.com',
      passwordHash: 'hash',
      salt: 'salt'
    }));
    expect(component.mensaje).toContain('Cuenta creada correctamente');
    expect(consoleLog).not.toHaveBeenCalled();
  });

  it('shows a safe error message and logs no registration details on failure', async () => {
    storageService.loadUserProfile.and.rejectWith(new Error('internal storage detail'));
    component.nombre = 'Ana';
    component.apellido = 'Pérez';
    component.cedula = '123456';
    component.email = 'ana@example.com';
    component.password = 'Password1';
    component.confirmPassword = 'Password1';

    await component.register();

    expect(component.mensaje).toBe('❌ No se pudo crear la cuenta. Inténtalo de nuevo.');
    expect(loggingService.error).toHaveBeenCalledWith('register', 'No se pudo crear la cuenta');
  });
});
