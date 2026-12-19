import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  ViewChild
} from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { NetworkService } from '../../services/network.service';
import { StorageService } from '../../services/storage.service';

@Component({
  selector: 'app-modulos',
  templateUrl: 'modulos.page.html',
  styleUrls: ['modulos.page.scss'],
  standalone: true,
  imports: [IONIC_COMPONENTS, RouterModule]
})
export class ModulosPage implements OnInit, AfterViewInit, OnDestroy {

  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private changeDetector = inject(ChangeDetectorRef);

  isOnline = true;
  private networkSubscription!: Subscription;

  @ViewChild('videoPlayer', { static: false })
  videoPlayer!: ElementRef<HTMLVideoElement>;

  @ViewChild('subtitleTrack', { static: false })
  subtitleTrack!: ElementRef<HTMLTrackElement>;

  captionNotice =
    'Subtítulos en español cargados automáticamente.';

  ngOnInit(): void {
    this.networkSubscription =
      this.networkService.online$.subscribe(
        (status: boolean) => {
          this.isOnline = status;
          this.changeDetector.markForCheck();
        }
      );

  }

  /**
   * Se ejecuta cada vez que la página vuelve a estar activa (también al
   * regresar de un submódulo). Ionic cachea las páginas, así que ngOnInit
   * solo corre la primera vez y el progreso se quedaría congelado.
   */
  ionViewWillEnter(): void {
    void this.updateModulesProgress().catch(error =>
      console.error('No se pudo actualizar el progreso de módulos', error)
    );
  }

  /**
   * Calcula automáticamente el avance del módulo principal
   * usando los tres submódulos educativos.
   */
  private async updateModulesProgress() {

    const sendMoney =
      await this.storageService.loadModuleProgressForCurrentUser(
        'sendMoney'
      );

    const receivePayments =
      await this.storageService.loadModuleProgressForCurrentUser(
        'receivePayments'
      );

    const payServices =
      await this.storageService.loadModuleProgressForCurrentUser(
        'payServices'
      );

    const progress =
      (sendMoney + receivePayments + payServices) / 3;

    await this.storageService.saveModuleProgressForCurrentUser(
      'modulos',
      progress
    );
  }

  ngAfterViewInit() {
    this.setSubtitleTrack(
      'assets/spanish-subtitles.vtt'
    );
  }

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
  }

  onSubtitleFileSelected(event: Event) {

    const input =
      event.target as HTMLInputElement;

    if (!input.files || input.files.length === 0) {
      return;
    }

    const file = input.files[0];

    if (!file.name.toLowerCase().endsWith('.vtt')) {
      this.captionNotice =
        'Solo se admite un archivo VTT para subtítulos.';
      return;
    }

    const url =
      URL.createObjectURL(file);

    this.setSubtitleTrack(url);

    this.captionNotice =
      `Subtítulos cargados: ${file.name}`;
  }

  private setSubtitleTrack(src: string) {

    if (!this.subtitleTrack) {
      return;
    }

    const track =
      this.subtitleTrack.nativeElement as any;

    track.src = src;
    track.mode = 'showing';

    const video =
      this.videoPlayer?.nativeElement;

    if (video && video.textTracks.length) {
      (video.textTracks[0] as any).mode = 'showing';
    }
  }
}