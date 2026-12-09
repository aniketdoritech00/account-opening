import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap } from 'rxjs';
import { API_ROOT } from './app-base';
import { AdminProfile, AdminSession, SessionResponse } from './models';

type Audience = 'applicant' | 'staff';

interface Held { token: string; expiresAt: number; }

/**
 * Access tokens live only in memory (never localStorage). The refresh token is an HttpOnly cookie; after a page
 * reload the session is restored by calling /auth/refresh. Applicant and staff sessions are kept separately.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http: HttpClient;
  private readonly applicant = signal<Held | null>(null);
  private readonly staff = signal<Held | null>(null);
  readonly applicationId = signal<string | null>(null);
  readonly subjectType = signal<string | null>(null);
  readonly admin = signal<AdminProfile | null>(null);
  readonly isApplicant = computed(() => this.applicant() !== null);
  readonly isStaff = computed(() => this.staff() !== null);
  private refreshing: Partial<Record<Audience, Observable<boolean>>> = {};

  constructor(backend: HttpBackend) {
    // Bypass interceptors to avoid refresh loops
    this.http = new HttpClient(backend);
  }

  setApplicant(r: SessionResponse): void {
    this.applicant.set({ token: r.accessToken, expiresAt: Date.now() + r.expiresInSeconds * 1000 });
    this.applicationId.set(r.applicationId);
    this.subjectType.set(r.subjectType);
  }

  /** Assisted mode: an RM opens the journey with a consent-bound, short-lived applicant token. */
  setAssisted(token: string, applicationId: string, seconds: number): void {
    this.applicant.set({ token, expiresAt: Date.now() + seconds * 1000 });
    this.applicationId.set(applicationId);
    this.subjectType.set('APPLICANT');
  }

  setStaff(r: AdminSession): void {
    this.staff.set({ token: r.accessToken, expiresAt: Date.now() + r.expiresInSeconds * 1000 });
    this.admin.set(r.user);
  }

  tokenFor(url: string): string | null {
    const held = url.includes('/api/v1/admin/') || url.includes('/api/v1/auth/admin/') ? this.staff() : this.applicant();
    return held?.token ?? null;
  }

  hasPermission(p: string): boolean {
    return this.admin()?.permissions.includes(p) ?? false;
  }

  refresh(audience: Audience): Observable<boolean> {
    const existing = this.refreshing[audience];
    if (existing) return existing;
    const obs = this.http.post<SessionResponse | AdminSession>(`${API_ROOT}/api/v1/auth/refresh?audience=${audience}`, null, {
      withCredentials: true,
      headers: new HttpHeaders({ 'X-AO-Refresh': '1' }),
    }).pipe(
      tap(r => {
        if (audience === 'staff') this.setStaff(r as AdminSession);
        else this.setApplicant(r as SessionResponse);
      }),
      map(() => true),
      catchError(() => {
        if (audience === 'staff') { this.staff.set(null); this.admin.set(null); }
        else { this.applicant.set(null); this.applicationId.set(null); }
        return of(false);
      }),
      finalize(() => delete this.refreshing[audience]),
      shareReplay(1),
    );
    this.refreshing[audience] = obs;
    return obs;
  }

  logout(audience: Audience): Observable<void> {
    if (audience === 'staff') { this.staff.set(null); this.admin.set(null); }
    else { this.applicant.set(null); this.applicationId.set(null); this.subjectType.set(null); }
    return this.http.post<void>(`${API_ROOT}/api/v1/auth/logout?audience=${audience}`, null, { withCredentials: true })
      .pipe(catchError(() => of(undefined)));
  }
}
