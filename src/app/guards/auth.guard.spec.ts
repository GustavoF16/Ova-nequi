import type { MockedObject } from "vitest";
import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import { authGuard } from './auth.guard';
import { StorageService } from '../services/storage.service';

describe('authGuard', () => {
  let storageService: MockedObject<Pick<StorageService, 'loadLogin'>>;

  beforeEach(() => {
    storageService = {
      loadLogin: vi.fn().mockName("StorageService.loadLogin")
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: StorageService, useValue: storageService }
      ]
    });
  });

  function runGuard(): Promise<boolean | UrlTree> {
    return TestBed.runInInjectionContext(() => authGuard({} as never, {} as never)) as Promise<boolean | UrlTree>;
  }

  it('permite el acceso cuando hay una sesión activa', async () => {
    storageService.loadLogin.mockResolvedValue({ email: 'ana@example.com' });

    expect(await runGuard()).toBe(true);
  });

  it('redirige a login cuando no hay sesión', async () => {
    storageService.loadLogin.mockResolvedValue(null);

    const result = await runGuard();

    expect(result instanceof UrlTree).toBe(true);
    expect(String(result)).toBe('/login');
  });
});
