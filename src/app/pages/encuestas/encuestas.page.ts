import { Component, inject, OnDestroy, OnInit, ChangeDetectorRef } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { StorageService, SurveyAnswers } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

@Component({
  selector: 'app-encuestas',
  templateUrl: 'encuestas.page.html',
  styleUrls: ['encuestas.page.scss'],
  standalone: true,
  imports: [
    IONIC_COMPONENTS,
    FormsModule,
    RouterModule
  ]
})
export class EncuestasPage implements OnInit, OnDestroy {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private changeDetector = inject(ChangeDetectorRef);
  isOnline = true;
  private networkSubscription!: Subscription;

  respuesta1: string = '';
  respuesta2: string = '';
  mensaje: string = '';
  enviando = false;

  ngOnInit() {
    void this.cargarEncuesta().catch(error =>
      console.error('No se pudo cargar la encuesta guardada', error)
    );

    this.networkSubscription = this.networkService.online$.subscribe(
      status => this.isOnline = status
    );
  }

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
  }

  async cargarEncuesta() {
    const survey = await this.storageService.loadSurvey();

    if (survey) {
      this.respuesta1 = survey.respuesta1;
      this.respuesta2 = survey.respuesta2;
    }
    this.changeDetector.markForCheck();
  }

  async enviarEncuesta() {
    if (this.enviando) {
      return;
    }

    if (!this.respuesta1 || !this.respuesta2) {
      this.mensaje =
        '⚠️ Debes responder todas las preguntas';
      return;
    }

    this.enviando = true;

    try {
      await this.storageService.saveSurvey({
        respuesta1: this.respuesta1,
        respuesta2: this.respuesta2
      });
      await this.storageService.saveModuleProgressForCurrentUser('survey', 1);

      this.mensaje = this.isOnline
        ? '✅ Encuesta enviada correctamente'
        : '✅ Encuesta guardada localmente. Se enviará al recuperar la conexión.';
    } finally {
      this.enviando = false;
      this.changeDetector.markForCheck();
    }
  }

}