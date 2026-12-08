import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { LoginPage } from './login.page';
import { StorageService } from '../../services/storage.service';

describe('LoginPage', () => {
  let component: LoginPage;
  let fixture: ComponentFixture<LoginPage>;
  let storageService: jasmine.SpyObj<StorageService>;
  let router: Router;

  beforeEach(() => {
    storageService = jasmine.createSpyObj<StorageService>(
      'StorageService',
      [
        'loadLogin',
        'loadUserProfile',
        'verifyPassword',
        'saveLogin',
        'hashPassword',
        'saveUserProfile'
      ]
    );
    storageService.loadLogin.and.resolveTo(null);
    storageService.loadUserProfile.and.resolveTo(null);
    storageService.verifyPassword.and.resolveTo(false);
    storageService.saveLogin.and.resolveTo();
    storageService.hashPassword.and.resolveTo({
      salt: 'new-salt',
      hash: 'new-hash'
    });
    storageService.saveUserProfile.and.resolveTo();

    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: StorageService, useValue: storageService }
      ]
    });

    fixture = TestBed.createComponent(LoginPage);
    component = fixture.componentInstance;
    fixture.detectChanges();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('rejects missing credentials without looking up a user', async () => {
    component.email = 'ana@example.com';

    await component.login();

    expect(component.mensaje).toBe('⚠️ Ingresa correo y contraseña');
    expect(storageService.loadUserProfile).not.toHaveBeenCalled();
  });

  it('rejects an invalid email before looking up a user', async () => {
    component.email = 'not-an-email';
    component.password = 'Password1';

    await component.login();

    expect(component.mensaje).toBe('⚠️ Ingresa un correo electrónico válido');
    expect(storageService.loadUserProfile).not.toHaveBeenCalled();
  });

  it('reports an unknown account without creating a session', async () => {
    component.email = 'ana@example.com';
    component.password = 'Password1';

    await component.login();

    expect(component.mensaje).toBe(
      '⚠️ Usuario no encontrado. Regístrate primero.'
    );
    expect(storageService.saveLogin).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('normalizes credentials and opens a session after password verification', async () => {
    storageService.loadUserProfile.and.resolveTo({
      email: 'ana@example.com',
      passwordHash: 'stored-hash',
      salt: 'stored-salt'
    });
    storageService.verifyPassword.and.resolveTo(true);
    component.email = ' ANA@EXAMPLE.COM ';
    component.password = ' Password1 ';

    await component.login();

    expect(storageService.loadUserProfile).toHaveBeenCalledWith(
      'ana@example.com'
    );
    expect(storageService.verifyPassword).toHaveBeenCalledWith(
      'Password1',
      'stored-salt',
      'stored-hash'
    );
    expect(storageService.saveLogin).toHaveBeenCalledWith({
      email: 'ana@example.com'
    });
    expect(router.navigate).toHaveBeenCalledWith(['/home']);
  });

  it('migrates a legacy password to a hash after successful login', async () => {
    storageService.loadUserProfile.and.resolveTo({
      email: 'ana@example.com',
      password: 'legacy-password'
    });
    component.email = 'ana@example.com';
    component.password = 'legacy-password';

    await component.login();

    expect(storageService.hashPassword).toHaveBeenCalledWith(
      'legacy-password'
    );
    expect(storageService.saveUserProfile).toHaveBeenCalledWith(
      jasmine.objectContaining({
        email: 'ana@example.com',
        passwordHash: 'new-hash',
        salt: 'new-salt',
        password: undefined
      })
    );
    expect(storageService.saveLogin).toHaveBeenCalledWith({
      email: 'ana@example.com'
    });
  });
});
