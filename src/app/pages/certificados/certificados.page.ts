import { Component, OnDestroy, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { IONIC_COMPONENTS } from '../../ionic.imports';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { jsPDF } from 'jspdf';
import { Subscription } from 'rxjs';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { StorageService } from '../../services/storage.service';
import { NetworkService } from '../../services/network.service';

const nativeCertificateDocument = registerPlugin<{
  save(options: { fileName: string; data: string }): Promise<{ saved: boolean }>;
}>('CertificateDocument');

export const CertificateDocument = {
  save: (options: { fileName: string; data: string }) => nativeCertificateDocument.save(options)
};

@Component({
  selector: 'app-certificados',
  templateUrl: 'certificados.page.html',
  styleUrls: ['certificados.page.scss'],
  standalone: true,
  imports: [
    IONIC_COMPONENTS,
    FormsModule,
    RouterModule
  ]
})
export class CertificadosPage implements OnInit, OnDestroy {

  private networkService = inject(NetworkService);
  private storageService = inject(StorageService);
  private changeDetector = inject(ChangeDetectorRef);

  isOnline = true;
  private networkSubscription!: Subscription;

  nombre: string = '';
  cedula: string = '';
  fecha: string = new Date().toLocaleDateString();

  mensaje: string = '';
  generando = false;

  constructor() {}

  ngOnInit() {
    this.networkSubscription =
      this.networkService.online$.subscribe(
        status => {
          this.isOnline = status;
          this.changeDetector.markForCheck();
        }
      );
  }

  ionViewWillEnter(): void {
    void this.cargarCertificado().catch(error =>
      console.error('No se pudo cargar el certificado', error)
    );
  }

  ngOnDestroy() {
    this.networkSubscription?.unsubscribe();
  }

  async cargarCertificado() {

    this.nombre = '';
    this.cedula = '';

    const login =
      await this.storageService.loadLogin();

    if (login?.email) {

      const user =
        await this.storageService.loadUserProfile(
          login.email
        );

      if (user) {
        this.nombre =
          `${user.nombre ?? ''} ${user.apellido ?? ''}`.trim();

        this.cedula =
          user.cedula ?? '';
      }
    }

    const saved =
      await this.storageService.loadCertificate();

    if (saved) {
      this.fecha = saved.fecha;
    }
    this.changeDetector.markForCheck();
  }

  /**
   * Verifica que el estudiante haya completado
   * todas las actividades obligatorias.
   */
  private async cursoCompletado(): Promise<boolean> {

    const progress =
      await this.storageService
        .loadAllModuleProgressForCurrentUser();

    return (
      (progress['sendMoney'] ?? 0) >= 1 &&
      (progress['receivePayments'] ?? 0) >= 1 &&
      (progress['payServices'] ?? 0) >= 1 &&
      (progress['simulation'] ?? 0) >= 1 &&
      (progress['survey'] ?? 0) >= 1
    );
  }

  async generarCertificado() {
    if (this.generando) {
      return;
    }

    this.generando = true;

    try {
      const completed =
        await this.cursoCompletado();

      if (!completed) {

        this.mensaje =
          '⚠️ Debes completar todos los módulos, la simulación y la encuesta antes de generar el certificado.';

        return;
      }

      await this.storageService.saveCertificate({
        nombre: this.nombre,
        fecha: this.fecha
      });

      await this.storageService
        .saveModuleProgressForCurrentUser(
          'certificate',
          1
        );

      this.mensaje =
        '✅ Certificado generado correctamente';
    } finally {
      this.generando = false;
      this.changeDetector.markForCheck();
    }
  }

  async descargarPDF() {

    const completed =
      await this.cursoCompletado();

    if (!completed) {

      this.mensaje =
        '⚠️ Debes completar todos los módulos, la simulación y la encuesta antes de descargar el certificado.';
      this.changeDetector.markForCheck();
      return;
    }

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: 'a4'
    });

    const pageWidth =
      doc.internal.pageSize.getWidth();

    const pageHeight =
      doc.internal.pageSize.getHeight();

    const margin = 40;
    const frameInset = 20;

    const title =
      'Certificado de finalización';

    const recipient =
      this.nombre || 'Participante';

    const documentNumber =
      this.cedula
        ? `C.C. ${this.cedula}`
        : '';

    const course =
      'Uso básico de Nequi';

    const issued =
      `Emitido el ${this.fecha}`;

    const body = [
      'Este certificado acredita que el participante ha completado',
      `el curso ${course} con éxito.`
    ];

    doc.setLineWidth(2);
    doc.setDrawColor('#0d6efd');

    doc.rect(
      frameInset,
      frameInset,
      pageWidth - frameInset * 2,
      pageHeight - frameInset * 2,
      'S'
    );

    doc.setFillColor('#0d6efd');

    doc.rect(
      margin,
      margin,
      pageWidth - margin * 2,
      70,
      'F'
    );

    doc.setFontSize(16);
    doc.setTextColor('#ffffff');

    doc.text(
      'OVA NEQUI',
      margin + 12,
      margin + 42
    );

    doc.setFontSize(10);

    doc.text(
      'Aprendizaje financiero accesible',
      margin + 12,
      margin + 58
    );

    doc.setFontSize(24);
    doc.setTextColor('#111827');

    doc.text(
      title,
      pageWidth / 2,
      150,
      { align: 'center' }
    );

    doc.setFontSize(10);
    doc.setTextColor('#64748b');

    doc.text(
      'Documento oficial de finalización',
      pageWidth / 2,
      170,
      { align: 'center' }
    );

    doc.setLineWidth(0.5);
    doc.setDrawColor('#0d6efd');

    doc.line(
      margin,
      190,
      pageWidth - margin,
      190
    );

    doc.setFontSize(14);
    doc.setTextColor('#212529');

    doc.text(
      'Otorgado a:',
      margin + 10,
      230
    );

    doc.setFontSize(28);
    doc.setTextColor('#0d6efd');

    doc.text(
      recipient,
      margin + 10,
      270
    );

    if (documentNumber) {

      doc.setFontSize(14);
      doc.setTextColor('#475569');

      doc.text(
        documentNumber,
        margin + 10,
        295
      );
    }

    doc.setFontSize(16);
    doc.setTextColor('#111827');

    const splitText =
      doc.splitTextToSize(
        body.join(' '),
        pageWidth - margin * 2 - 20
      );

    doc.text(
      splitText,
      margin + 10,
      330
    );

    doc.setFontSize(18);
    doc.setTextColor('#0d6efd');

    doc.text(
      course,
      margin + 10,
      390
    );

    doc.setFontSize(12);
    doc.setTextColor('#475569');

    doc.text(
      issued,
      margin + 10,
      430
    );

    doc.setFontSize(10);
    doc.setTextColor('#64748b');

    doc.text(
      'Certificado generado desde OVA NEQUI',
      margin + 10,
      pageHeight - 40
    );

    doc.text(
      'www.ova-nequi.example',
      pageWidth - margin - 10,
      pageHeight - 40,
      { align: 'right' }
    );

    const fileName = 'certificado-nequi.pdf';

    if (Capacitor.getPlatform() === 'android') {

      try {
        const base64 = doc.output('datauristring').split(',')[1];
        const result = await CertificateDocument.save({ fileName, data: base64 });
        this.mensaje = result.saved
          ? '📄 PDF guardado correctamente'
          : 'Guardado del PDF cancelado';
      } catch (error) {
        console.error('ERROR PDF:', error);
        this.mensaje = '❌ Error guardando PDF';
      }

    } else if (Capacitor.isNativePlatform()) {

      try {

        const base64 =
          doc.output('datauristring').split(',')[1];

        const result = await Filesystem.writeFile({
          path: fileName,
          data: base64,
          directory: Directory.Documents
        });

        console.log('PDF RESULT:', result);

        this.mensaje =
          '📄 PDF guardado correctamente en Documentos';

      } catch (error) {

        console.error('ERROR PDF:', error);

        this.mensaje =
          '❌ Error guardando PDF';
      }

    } else {

      doc.save(fileName);

      this.mensaje =
        '📄 PDF descargado correctamente';
    }

    this.changeDetector.markForCheck();
  }

}