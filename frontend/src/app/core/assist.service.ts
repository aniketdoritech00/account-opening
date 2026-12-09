import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, of, shareReplay, tap, throwError } from 'rxjs';
import { ApiService } from './api.service';
import { API_ROOT } from './app-base';

export interface AssistConfig { enabled: boolean; languages: string[]; voiceInput: boolean; supportEmail?: string; supportPhone?: string; }
export interface AssistAnswer {
  sessionId: string; lang: string; title: string; text: string; nextSteps: string[]; escalate: boolean; matched: boolean;
  supportEmail?: string; supportPhone?: string;
}
/** The error the customer currently sees: only its code (never the message text or any personal data) goes to the assistant. */
export interface ShownError { code: string; at: number; }

/** Remembers the last onboarding error so the help assistant can explain it. */
@Injectable({ providedIn: 'root' })
export class AssistService {
  private readonly api = inject(ApiService);
  readonly lastError = signal<ShownError | null>(null);
  private config$?: Observable<AssistConfig | null>;

  /** For problems shown without an API error (bank name mismatch, selfie not passed, e-Sign cancelled...). */
  report(code: string): void {
    if (/^[A-Z0-9_]{1,40}$/.test(code)) this.lastError.set({ code, at: Date.now() });
  }

  clear(): void {
    this.lastError.set(null);
  }

  config(): Observable<AssistConfig | null> {
    this.config$ ??= this.api.get<AssistConfig>('/public/assist/config').pipe(catchError(() => of(null)), shareReplay(1));
    return this.config$;
  }

  explain(step: string, errorCode: string, lang: string): Observable<AssistAnswer> {
    return this.api.post<AssistAnswer>('/public/assist/explain', { step, errorCode, lang });
  }

  event(sessionId: string, action: string): void {
    this.api.post(`/public/assist/sessions/${sessionId}/events`, { action }).subscribe({ error: () => undefined });
  }
}

/** Customer journey calls only (applications, invitee, applicant sign-in). */
function journeyCall(url: string): boolean {
  if (!url.startsWith(API_ROOT + '/api/v1/')) return false;
  if (url.includes('/api/v1/admin/') || url.includes('/api/v1/public/') || url.includes('/heartbeat') || url.includes('/auth/refresh')) return false;
  return url.includes('/api/v1/applications') || url.includes('/api/v1/invitee/') || url.includes('/api/v1/auth/applicant/') || url.includes('/api/v1/invites/');
}

/** Records the code of a failed journey call; a later successful change clears it. */
export const assistErrorInterceptor: HttpInterceptorFn = (req, next) => {
  if (!journeyCall(req.url)) return next(req);
  const assist = inject(AssistService);
  return next(req).pipe(
    tap(ev => { if (ev instanceof HttpResponse && req.method !== 'GET') assist.clear(); }),
    catchError((err: HttpErrorResponse) => {
      if (err.status !== 401) {
        const code = err.status === 0 ? 'NETWORK' : (err.error && typeof err.error === 'object' && typeof err.error.code === 'string' ? err.error.code : 'UNKNOWN');
        assist.report(code);
      }
      return throwError(() => err);
    }),
  );
};
