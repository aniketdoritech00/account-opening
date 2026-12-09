import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { ApiService } from '../core/api.service';
import { Journey } from '../core/models';
import { SessionService } from '../core/session.service';

/** Journey state shared by the step screens; the backend's /journey response is the source of truth. */
@Injectable({ providedIn: 'root' })
export class JourneyStore {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  readonly journey = signal<Journey | null>(null);
  readonly savedAt = signal<string | null>(null);

  readonly id = computed(() => this.session.applicationId());
  readonly userSteps = computed(() => (this.journey()?.steps ?? []).filter(s => s.userFacing && s.status !== 'SKIPPED'));

  base(): string {
    return `/applications/${this.id()}`;
  }

  load(): Observable<Journey> {
    return this.api.get<Journey>(`${this.base()}/journey`).pipe(tap(j => this.set(j)));
  }

  set(j: Journey): void {
    this.journey.set(j);
    this.savedAt.set(new Date().toISOString());
  }

  markSaved(): void {
    this.savedAt.set(new Date().toISOString());
  }

  /** After a step completes: refresh state and route to the server's current step. */
  advance(j?: Journey): void {
    const go = (x: Journey) => {
      this.set(x);
      this.router.navigate(['/application', x.currentStep.toLowerCase()]);
    };
    if (j) go(j);
    else this.load().subscribe(go);
  }

  /**
   * Continue from a screen that shows a result already on file (verified PAN, email, bank). Normally the step is
   * done and this just moves on; when a reviewer returned the application to this step, the applicant keeps the
   * result and the server completes the step.
   */
  continueHere(): void {
    const j = this.journey();
    const code = this.viewing();
    const open = j?.steps.find(s => s.code === code)?.status === 'IN_PROGRESS';
    if (j?.returnedStep && j.returnedStep === code && open) {
      this.api.post<Journey>(`${this.base()}/steps/${code}/confirm`).subscribe({ next: x => this.advance(x), error: () => this.advance() });
    } else {
      this.advance();
    }
  }

  goTo(step: string): void {
    this.router.navigate(['/application', step.toLowerCase()]);
  }

  /** The step on screen (may be an earlier, already started step opened with Back or Edit). */
  readonly viewing = signal<string>('');

  /** Steps shown in the step rail: DigiLocker opens inside "KYC check", the mobile OTP has no journey screen. */
  readonly railSteps = computed(() => this.userSteps().filter(s => s.code !== 'AADHAAR_DIGILOCKER'));

  /** Previous started step that has a journey screen, for the Back button; null on the first screen. */
  readonly previous = computed(() => {
    const code = this.viewing() === 'AADHAAR_DIGILOCKER' ? 'KRA_CKYC_FETCH' : this.viewing();
    const steps = this.railSteps().filter(s => s.code !== 'MOBILE_OTP');
    const i = steps.findIndex(s => s.code === code);
    for (let k = i - 1; k >= 0; k--) {
      if (steps[k].status !== 'NOT_STARTED') return steps[k].code;
    }
    return null;
  });
}
