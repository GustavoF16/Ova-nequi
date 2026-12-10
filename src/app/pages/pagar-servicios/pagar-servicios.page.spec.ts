import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { NetworkService } from '../../services/network.service';
import { StorageService } from '../../services/storage.service';
import { PagarServiciosPage } from './pagar-servicios.page';

describe('PagarServiciosPage', () => {
    let fixture: ComponentFixture<PagarServiciosPage>;

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [PagarServiciosPage],
            providers: [
                provideRouter([]),
                { provide: NetworkService, useValue: { online$: of(true) } },
                { provide: StorageService, useValue: { loadPayServicesHistory: async () => [] } }
            ]
        });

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
});
