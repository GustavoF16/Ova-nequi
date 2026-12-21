import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { NetworkService } from '../../services/network.service';
import { PayServicesAttempt, StorageService } from '../../services/storage.service';

type CrosswordAnswerKey = 'factura' | 'codigo' | 'saldo' | 'pago';

interface WordSearchWord {
  word: string;
  found: boolean;
}

@Component({
  selector: 'app-pagar-servicios',
  templateUrl: 'pagar-servicios.page.html',
  styleUrls: ['pagar-servicios.page.scss'],
  standalone: true,
  imports: [IONIC_COMPONENTS, CommonModule, FormsModule, RouterModule]
})
export class PagarServiciosPage implements OnInit {
  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);

  // toSignal se suscribe a online$ y se desuscribe solo al destruir la página.
  readonly isOnline = toSignal(this.networkService.online$, {
    initialValue: this.networkService.isOnline
  });

  readonly crosswordAnswers = signal<Record<CrosswordAnswerKey, string>>({
    factura: '',
    codigo: '',
    saldo: '',
    pago: ''
  });
  readonly crosswordFeedback = signal('');
  readonly crosswordScore = signal(0);

  readonly wordSearchSelection = signal<string[]>([]);
  readonly wordSearchFeedback = signal('');
  readonly history = signal<PayServicesAttempt[]>([]);
  readonly attempts = signal(0);
  readonly correctAttempts = signal(0);

  readonly crosswordClues = [
    { key: 'factura' as const, clue: 'Documento que suele llegar por consumo de luz, agua o teléfono.' },
    { key: 'codigo' as const, clue: 'Dato que ingresas para validar un servicio o referencia.' },
    { key: 'saldo' as const, clue: 'Monto disponible en tu cuenta después de hacer el pago.' },
    { key: 'pago' as const, clue: 'Acción final para completar una transacción.' }
  ];

  readonly wordSearchWords = signal<WordSearchWord[]>([
    { word: 'SERVICIO', found: false },
    { word: 'RECARGA', found: false },
    { word: 'FACTURA', found: false },
    { word: 'SALDO', found: false }
  ]);

  readonly wordSearchGrid: string[][] = [
    ['S', 'E', 'R', 'V', 'I', 'C', 'I', 'O'],
    ['X', 'A', 'B', 'C', 'D', 'E', 'F', 'G'],
    ['R', 'E', 'C', 'A', 'R', 'G', 'A', 'J'],
    ['F', 'A', 'C', 'T', 'U', 'R', 'A', 'L'],
    ['M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'],
    ['S', 'A', 'L', 'D', 'O', 'W', 'X', 'Y'],
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
    ['I', 'J', 'K', 'L', 'M', 'N', 'O', 'P']
  ];

  readonly guideSteps = [
    'Reúne la referencia de pago y revisa que el servicio corresponda a tu nombre o contrato.',
    'Ingresa el código o número de cuenta del servicio exactamente como aparece en la factura.',
    'Confirma el valor total antes de enviar el dinero y revisa que el saldo sea suficiente.',
    'Guarda el comprobante y verifica que el pago quede registrado para futuras consultas.'
  ];

  ngOnInit() {
    void this.loadHistory();
  }

  setCrosswordAnswer(key: CrosswordAnswerKey, value: string) {
    this.crosswordAnswers.update(answers => ({ ...answers, [key]: value }));
  }

  async validateCrossword() {
    const answers = this.crosswordAnswers();
    const normalized = {
      factura: this.clean(answers.factura),
      codigo: this.clean(answers.codigo),
      saldo: this.clean(answers.saldo),
      pago: this.clean(answers.pago)
    };

    const expected = {
      factura: 'FACTURA',
      codigo: 'CODIGO',
      saldo: 'SALDO',
      pago: 'PAGO'
    } satisfies Record<CrosswordAnswerKey, string>;

    const matched = (Object.keys(expected) as CrosswordAnswerKey[]).filter(key => normalized[key] === expected[key]).length;
    this.crosswordScore.set(Math.round((matched / 4) * 100));

    this.crosswordFeedback.set(matched === 4
      ? '✅ Crucigrama completo. Reconoces los elementos clave para pagar servicios.'
      : '🧠 Sigue intentándolo. Revisa las pistas y completa las palabras pendientes.');

    await this.saveAttempt();
  }

  toggleWord(word: WordSearchWord) {
    this.wordSearchWords.update(words => words.map(item =>
      item.word === word.word ? { ...item, found: !item.found } : item
    ));
    this.wordSearchSelection.set(this.wordSearchWords().filter(item => item.found).map(item => item.word));
    this.updateWordSearchFeedback();
  }

  async finishWordSearch() {
    this.updateWordSearchFeedback();
    await this.saveAttempt();
  }

  getFoundCount(): number {
    return this.wordSearchWords().filter(item => item.found).length;
  }

  private updateWordSearchFeedback() {
    const foundCount = this.getFoundCount();
    const total = this.wordSearchWords().length;
    if (foundCount === total) {
      this.wordSearchFeedback.set('🎉 Encontraste todas las palabras clave de la sopa de letras.');
    } else {
      this.wordSearchFeedback.set(`Has encontrado ${foundCount} de ${total} palabras.`);
    }
  }

  private async saveAttempt() {
    const crosswordComplete = this.crosswordScore() === 100;
    const wordSearchComplete = this.getFoundCount() === this.wordSearchWords().length;
    const completed = crosswordComplete && wordSearchComplete;

    const attempt: PayServicesAttempt = {
      crosswordAnswers: { ...this.crosswordAnswers() },
      foundWords: [...this.wordSearchSelection()],
      score: Math.round((this.crosswordScore() + (this.getFoundCount() / this.wordSearchWords().length) * 100) / 2),
      completed,
      savedAt: new Date().toISOString()
    };

    await this.storageService.savePayServicesAttempt(attempt);
    await this.storageService.saveModuleProgressForCurrentUser('payServices', attempt.score / 100);
    this.history.set(await this.storageService.loadPayServicesHistory());
    this.attempts.set(this.history().length);
    this.correctAttempts.set(this.history().filter(item => item.completed).length);
  }

  private async loadHistory() {
    this.history.set(await this.storageService.loadPayServicesHistory());
    this.attempts.set(this.history().length);
    this.correctAttempts.set(this.history().filter(item => item.completed).length);
  }

  private clean(value: string): string {
    return value.trim().toUpperCase().replace(/\s+/g, '');
  }
}