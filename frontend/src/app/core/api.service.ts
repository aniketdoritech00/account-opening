import { HttpClient, HttpErrorResponse, HttpEvent, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_ROOT } from './app-base';
import { ApiError } from './models';

/** Thin typed wrapper over HttpClient for the /api/v1 routes. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  readonly base = `${API_ROOT}/api/v1`;

  get<T>(path: string, params?: Record<string, string | number | boolean | null | undefined>): Observable<T> {
    return this.http.get<T>(this.base + path, { params: toParams(params) });
  }

  post<T>(path: string, body: unknown = null, params?: Record<string, string | number | boolean | null | undefined>): Observable<T> {
    return this.http.post<T>(this.base + path, body, { params: toParams(params) });
  }

  put<T>(path: string, body: unknown, params?: Record<string, string | number | boolean | null | undefined>): Observable<T> {
    return this.http.put<T>(this.base + path, body, { params: toParams(params) });
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(this.base + path);
  }

  upload<T>(path: string, form: FormData): Observable<HttpEvent<T>> {
    return this.http.post<T>(this.base + path, form, { reportProgress: true, observe: 'events' });
  }

  /** POST that returns a file (e.g. an export built from a list of ids). */
  postBlob(path: string, body: unknown): Observable<Blob> {
    return this.http.post(this.base + path, body, { responseType: 'blob' });
  }

  blob(path: string, params?: Record<string, string | number | boolean | null | undefined>): Observable<Blob> {
    return this.http.get(this.base + path, { responseType: 'blob', params: toParams(params) });
  }
}

function toParams(p?: Record<string, string | number | boolean | null | undefined>): HttpParams | undefined {
  if (!p) return undefined;
  let params = new HttpParams();
  Object.entries(p).forEach(([k, v]) => {
    if (v !== null && v !== undefined && v !== '') params = params.set(k, String(v));
  });
  return params;
}

/** Extracts the backend's safe error body. */
export function apiError(e: unknown): ApiError {
  if (e instanceof HttpErrorResponse) {
    if (e.error && typeof e.error === 'object' && 'code' in e.error) return e.error as ApiError;
    if (e.status === 0) return { code: 'NETWORK', message: 'We could not reach the server. Check your connection and try again.' };
    if (e.status === 429) return { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' };
  }
  return { code: 'UNKNOWN', message: 'Something went wrong. Please try again.' };
}

/** Opens a downloaded blob safely (never inserted into the DOM as HTML). */
export function openBlob(blob: Blob, filename: string, download = false): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  if (download) a.download = filename; else a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
