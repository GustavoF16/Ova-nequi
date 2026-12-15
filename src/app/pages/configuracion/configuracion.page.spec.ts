import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { ConfiguracionPage } from './configuracion.page';

describe('ConfiguracionPage', () => {
  it('creates the configuration page', () => {
    TestBed.configureTestingModule({
      imports: [ConfiguracionPage],
      providers: [provideHttpClient(withXhr()), provideRouter([])]
    });

    const fixture = TestBed.createComponent(ConfiguracionPage);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
  });
});
