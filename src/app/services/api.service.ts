import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { defer, Observable, switchMap, throwError, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import { CertificateData, SimulationData, SurveyAnswers } from './storage.service';
import { AUTH_GATEWAY, AuthGateway } from './auth-remote.service';

/** Las peticiones no pueden quedarse colgadas cuando no hay internet. */
const HTTP_TIMEOUT_MS = 10_000;

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;
  private apiKey = environment.apiKey;
  private remoteSyncEnabled = environment.remoteSyncEnabled;
  /**
   * Sesión remota para firmar las escrituras (5.3). Opcional para que las
   * pruebas aisladas sin gateway sigan funcionando; sin él no hay JWT.
   */
  private gateway: AuthGateway | null = inject(AUTH_GATEWAY, { optional: true });

  saveSurvey(answers: SurveyAnswers, userEmail?: string): Observable<void> {
    return this.post('surveys', {
      user_email: userEmail,
      respuesta1: answers.respuesta1,
      respuesta2: answers.respuesta2
    });
  }

  saveSimulation(data: SimulationData, userEmail?: string): Observable<void> {
    return this.post('simulations', {
      user_email: userEmail,
      numero: data.numero,
      monto: data.monto
    });
  }

  saveCertificate(data: CertificateData, userEmail?: string): Observable<void> {
    return this.post('certificates', {
      user_email: userEmail,
      nombre: data.nombre,
      fecha: data.fecha
    });
  }

  /**
   * Escritura firmada (5.3): `Authorization: Bearer <JWT>` de la sesión
   * vigente (antes: Bearer <anon>) y `user_id` = `auth.uid()` en el payload.
   *
   *  - Sin sesión remota → NO se intenta el POST: error controlado y el ítem
   *    queda en la cola local (R1/R2 esperan al próximo login con red).
   *  - El 401 no descarta nada (R5): el error se propaga y la cola reintenta
   *    con el token que supabase-js refresca solo.
   */
  private post(resource: string, payload: Record<string, unknown>): Observable<void> {
    if (!this.remoteSyncEnabled || !this.apiUrl || !this.apiKey) {
      return throwError(() => new Error(
        'La sincronización remota no está configurada; el dato permanecerá en la cola local.'
      ));
    }

    // defer: la firma se resuelve al suscribir (la sesión puede cambiar entre
    // guardar y enviar), nunca en el momento de crear la llamada.
    return defer(() => this.firmarPeticion()).pipe(
      switchMap(firma => {
        if (!firma) {
          return throwError(() => new Error(
            'Sin sesión remota no se intenta el POST; el dato permanecerá en la cola local.'
          ));
        }

        return this.http.post<void>(
          `${this.apiUrl.replace(/\/$/, '')}/${resource}`,
          { ...payload, user_id: firma.userId },
          { headers: firma.headers }
        ).pipe(
          timeout({
            first: HTTP_TIMEOUT_MS,
            with: () => throwError(() => new Error(
              `La petición a ${resource} no respondió en ${HTTP_TIMEOUT_MS / 1000} s; el dato permanecerá en la cola local.`
            ))
          })
        );
      })
    );
  }

  /** JWT + `auth.uid()` de la sesión vigente; null sin sesión usable (5.3). */
  private async firmarPeticion(): Promise<{ headers: HttpHeaders; userId: string } | null> {
    if (!this.gateway) {
      return null;
    }

    try {
      const sesion = await this.gateway.getSession();
      if (!sesion) {
        return null;
      }

      return {
        headers: new HttpHeaders({
          // apikey sigue siendo obligatoria para PostgREST; el Bearer pasa a
          // ser el JWT de la sesión (rol authenticated).
          apikey: this.apiKey,
          Authorization: `Bearer ${sesion.accessToken}`,
          Prefer: 'return=minimal'
        }),
        userId: sesion.userId
      };
    } catch {
      // Sin sesión verificable (red o sesión ilegible) no se firma nada.
      return null;
    }
  }
}
