import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap } from 'rxjs';
import { ApiService } from './api.service';

/**
 * ENABLE_DEFAULT_SELECTION (Configuration: journey.enable-default-selection), loaded once for the whole journey.
 * true: the usual choices are pre-selected, as before. false: nothing is pre-selected and the customer makes every
 * choice. If it cannot be read, nothing is pre-selected (the safe side for consents and declarations); the server
 * applies the same setting and never fills a choice the customer has not made.
 */
@Injectable({ providedIn: 'root' })
export class JourneyConfigService {
  private readonly api = inject(ApiService);
  /** null until loaded. */
  readonly defaultSelection = signal<boolean | null>(null);
  private request?: Observable<boolean>;

  load(): Observable<boolean> {
    this.request ??= this.api.get<{ defaultSelection?: boolean }>('/public/journey-config').pipe(
      map(c => c.defaultSelection !== false),
      catchError(() => of(false)),
      tap(v => this.defaultSelection.set(v)),
      shareReplay(1),
    );
    return this.request;
  }
}
