import { Component, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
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
export class EncuestasPage implements OnInit {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir la página.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });

  readonly respuesta1 = signal('');
  readonly respuesta2 = signal('');
  readonly mensaje = signal('');
  readonly enviando = signal(false);

  ngOnInit() {
    void this.cargarEncuesta().catch(error =>
      console.error('No se pudo cargar la encuesta guardada', error)
    );
  }

  async cargarEncuesta() {
    const survey = await this.storageService.loadSurvey();

    if (survey) {
      this.respuesta1.set(survey.respuesta1);
      this.respuesta2.set(survey.respuesta2);
    }
  }

  async enviarEncuesta() {
    if (this.enviando()) {
      return;
    }

    if (!this.respuesta1() || !this.respuesta2()) {
      this.mensaje.set('⚠️ Debes responder todas las preguntas');
      return;
    }

    this.enviando.set(true);

    try {
      await this.storageService.saveSurvey({
        respuesta1: this.respuesta1(),
        respuesta2: this.respuesta2()
      });
      await this.storageService.saveModuleProgressForCurrentUser('survey', 1);

      this.mensaje.set(this.isOnline()
        ? '✅ Encuesta enviada correctamente'
        : '✅ Encuesta guardada localmente. Se enviará al recuperar la conexión.');
    } finally {
      this.enviando.set(false);
    }
  }

}