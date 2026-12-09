import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, finalize, shareReplay } from 'rxjs';
import { ApiService, apiError } from '../../core/api.service';
import { AssistService } from '../../core/assist.service';
import { I18n, TranslatePipe } from '../../core/i18n';
import { DigiLockerData, DigioKycResult, HostedIpvStart, Journey, KycCheck, PanVerify } from '../../core/models';
import { runDigio } from '../../shared/digio-sdk';
import { IndianDatePipe, LabelPipe } from '../../core/ui';
import { API_ROOT, APP_URL } from '../../core/app-base';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';

export function sameOriginNavigate(router: Router, url: string): void {
  // Mock providers live in this SPA: keep the in-memory session. Real providers are external: full redirect.
  if (url.startsWith(APP_URL)) router.navigateByUrl(url.substring(APP_URL.length));
  else location.assign(url);
}

@Component({
    selector: 'ao-pan-step',
    imports: [ReactiveFormsModule, TranslatePipe, IndianDatePipe, IconComponent, BackButtonComponent],
    template: `
    <section class="ao-stack">
      @if (!result()) {
        <div class="ao-page-head"><h1>{{ 'pan.title' | t }}</h1><p>{{ 'pan.subtitle' | t }}</p></div>
        <form [formGroup]="form" class="ao-stack" (ngSubmit)="verify()" novalidate>
          <div class="ao-card ao-stack"><div class="ao-grid-2">
          <div class="ao-field">
            <label for="pan">{{ 'pan.label' | t }}</label>
            <input id="pan" class="ao-input upper mono" formControlName="pan" maxlength="10" autocomplete="off" autocapitalize="characters"
                   spellcheck="false" (input)="upper()" [attr.aria-invalid]="bad('pan')" aria-describedby="pan-hint pan-err" />
            <p id="pan-hint" class="ao-hint">{{ 'pan.hint' | t }}</p>
            @if (bad('pan')) { <p id="pan-err" class="ao-error-text">PAN has 10 characters: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)</p> }
          </div>
          <div class="ao-field">
            <label for="dob">{{ 'pan.dob' | t }}</label>
            <input id="dob" type="date" class="ao-input" formControlName="dob" [max]="today" autocomplete="bday"
                   [attr.aria-invalid]="bad('dob')" aria-describedby="dob-hint dob-err" />
            <p id="dob-hint" class="ao-hint">{{ 'pan.dobHint' | t }} (DD-MM-YYYY)</p>
            @if (bad('dob')) { <p id="dob-err" class="ao-error-text">Enter your date of birth</p> }
          </div></div>
          <div class="ao-alert info"><span class="icon">i</span>{{ 'pan.aadhaarNote' | t }}</div>
          @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
          </div>
          <div class="ao-sticky-actions"><ao-back />
            <button class="ao-btn" type="submit" [disabled]="busy()">
              @if (busy()) { <span class="spinner" aria-hidden="true"></span> } {{ 'common.verify' | t }} PAN
            </button></div>
        </form>
      } @else {
        <div class="ao-page-head"><h1>{{ 'pan.title' | t }}</h1><p>{{ 'pan.subtitle' | t }}</p></div>
        <div class="ao-card" role="status">
          <div class="ao-result"><span class="big"><ao-icon name="check" [size]="26" /></span><div><h2>{{ 'pan.verified' | t }}</h2>
            <span class="small muted">Fetched from Income Tax Department @if (result()!.mock) { <span class="chip warning">MOCK</span> }</span></div></div>
          <dl class="ao-dl mt-8">
            <dt>{{ 'pan.nameAsPer' | t }}</dt><dd>{{ result()!.nameAsPerPan }}</dd>
            <dt>PAN</dt><dd class="mono">{{ result()!.panMasked }}</dd>
            <dt>{{ 'pan.dob' | t }}</dt><dd>{{ result()!.dob | inDate }}</dd>
            <dt>Status</dt><dd>Valid · Individual · Aadhaar linked</dd>
          </dl>
        </div>
        <p class="small muted">This name will appear on your account and contract notes.</p>
        <div class="ao-sticky-actions"><ao-back />
          @if (store.journey()?.returnedStep === 'PAN_VERIFY') { <button type="button" class="ao-btn ghost" (click)="result.set(null)">Verify PAN again</button> }
          <button class="ao-btn" (click)="store.continueHere()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      }
    </section>`
})
export class PanStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);

  /** Coming back to this step shows the PAN already verified (204 until then). */
  ngOnInit(): void {
    this.api.get<PanVerify | null>(`${this.store.base()}/pan`).subscribe(r => { if (r) this.result.set(r); });
  }
  readonly today = new Date().toISOString().slice(0, 10);
  readonly form = inject(FormBuilder).nonNullable.group({
    pan: ['', [Validators.required, Validators.pattern(/^[A-Z]{5}[0-9]{4}[A-Z]$/)]],
    dob: ['', Validators.required],
  });
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly result = signal<PanVerify | null>(null);
  private submitted = false;

  upper(): void {
    const c = this.form.controls.pan;
    c.setValue(c.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), { emitEvent: false });
  }

  bad(n: 'pan' | 'dob'): boolean {
    const c = this.form.controls[n];
    return c.invalid && (c.touched || this.submitted);
  }

  verify(): void {
    this.submitted = true;
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.post<PanVerify>(`${this.store.base()}/pan/verify`, this.form.getRawValue()).subscribe({
      next: r => { this.result.set(r); this.busy.set(false); this.store.markSaved(); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

/**
 * One KRA check at a time per application: when the step opens twice at once (the journey reloading while it opens),
 * both share the same request instead of two KRA calls that collide on the same record.
 */
const kycChecks = new Map<string, Observable<KycCheck>>();
function sharedKycCheck(api: ApiService, url: string): Observable<KycCheck> {
  let r = kycChecks.get(url);
  if (!r) {
    r = api.post<KycCheck>(url).pipe(finalize(() => kycChecks.delete(url)), shareReplay({ bufferSize: 1, refCount: false }));
    kycChecks.set(url, r);
  }
  return r;
}

@Component({
    selector: 'ao-kyc-step',
    imports: [TranslatePipe, IndianDatePipe, LabelPipe, BackButtonComponent],
    template: `
    <section class="ao-stack" aria-live="polite">
      @if (loading()) {
        <div class="center" style="padding:24px 0"><span class="spinner" style="width:40px;height:40px" aria-hidden="true"></span></div>
        <h1 class="center">{{ 'kyc.checking' | t }}</h1>
        <p class="center muted">{{ 'kyc.checkingSub' | t }}</p>
        <ul class="timeline">
          <li class="done">PAN validated · Done</li>
          <li class="active">KRA records · Searching CVL, NDML, CAMS, KFin, DotEx…</li>
          <li>CKYC registry · Waiting</li>
        </ul>
      } @else { @if (kyc(); as k) {
        @switch (k.status) {
          @case ('FOUND') {
            <span class="chip success" style="align-self:flex-start">✓ KYC validated · KRA ({{ k.agency }})</span>
            <div class="ao-page-head"><h1>{{ 'kyc.found' | t }}</h1><p>{{ 'kyc.foundSub' | t }}</p></div>
            <div class="ao-card"><dl class="ao-dl">
              <dt>Full name</dt><dd>{{ k.fullName }} <span class="chip brand source-badge">From KRA</span></dd>
              <dt>Father's name</dt><dd>{{ k.fatherName }} <span class="chip brand source-badge">From KRA</span></dd>
              <dt>Date of birth</dt><dd>{{ k.dob | inDate }}</dd>
              <dt>Gender</dt><dd>{{ k.gender === 'F' ? 'Female' : k.gender === 'M' ? 'Male' : (k.gender | label) }}</dd>
              @if (k.address) { <dt>Address</dt><dd>{{ k.address.line1 }}, {{ k.address.line2 }}, {{ k.address.city }} – {{ k.address.pincode }}</dd> }
            </dl></div>
            <div class="ao-sticky-actions"><ao-back />
              <button class="ao-btn ghost" (click)="digilocker()" [disabled]="busy()">Details are wrong – update via DigiLocker</button>
              <button class="ao-btn" (click)="confirm()" [disabled]="busy()">{{ 'kyc.confirm' | t }}</button></div>
          }
          @case ('NOT_FOUND') {
            <div class="ao-page-head"><h1>{{ 'kyc.notFound' | t }}</h1><p>{{ 'kyc.notFoundSub' | t }}</p></div>
            <div class="ao-card"><ol class="ao-stack tight" style="padding-left:20px;margin:0"><li>Sign in to DigiLocker with Aadhaar and OTP</li><li>Allow access to your Aadhaar and PAN</li><li>Come back here automatically</li></ol></div>
            <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="digilocker()" [disabled]="busy()">{{ 'kyc.useDigilocker' | t }}</button></div>
          }
          @case ('ON_HOLD') {
            <div class="ao-alert warning" role="alert"><span class="icon">!</span><span><strong>{{ 'kyc.hold' | t }}</strong></span></div>
            <p class="muted">{{ 'kyc.holdSub' | t }}</p>
            <div class="ao-card"><dl class="ao-dl"><dt>KRA status</dt><dd><span class="chip warning">On hold</span></dd>
              <dt>Reason</dt><dd>{{ k.holdReason }}</dd><dt>Application ID</dt><dd>{{ store.journey()?.appNo }}</dd></dl></div>
            <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="digilocker()" [disabled]="busy()">Fix it now with DigiLocker</button></div>
          }
          @default {
            <div class="ao-alert error" role="alert"><span class="icon">!</span><span><strong>{{ 'kyc.unavailable' | t }}</strong></span></div>
            <p class="muted">{{ 'kyc.unavailableSub' | t }}</p>
            <p class="small muted">Error ref: {{ k.errorRef }}</p>
            <div class="ao-sticky-actions"><ao-back />
              <button class="ao-btn ghost" (click)="digilocker()">{{ 'kyc.useDigilocker' | t }}</button>
              <button class="ao-btn" (click)="check()">{{ 'common.retry' | t }}</button></div>
          }
        }
      } }
      @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
    </section>`
})
export class KycStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly kyc = signal<KycCheck | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.check();
  }

  check(): void {
    this.loading.set(true);
    this.error.set(null);
    sharedKycCheck(this.api, `${this.store.base()}/kyc/check`).subscribe({
      next: k => { this.kyc.set(k); this.loading.set(false); },
      // never a dead end: whatever went wrong, the customer can try again or continue with DigiLocker
      error: e => {
        const err = apiError(e);
        // a step-specific reason (e.g. PAN not verified, too many tries) is worth showing; a clash or an internal error is not
        if (!['CONCURRENT_UPDATE', 'INTERNAL_ERROR', 'UNKNOWN'].includes(err.code)) this.error.set(err.message);
        this.kyc.set({ status: 'PROVIDER_UNAVAILABLE', errorRef: err.correlationId ?? err.code ?? 'KRA' } as KycCheck);
        this.loading.set(false);
      },
    });
  }

  confirm(): void {
    this.busy.set(true);
    this.api.post<Journey>(`${this.store.base()}/kyc/confirm`).subscribe({
      next: j => this.store.advance(j), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  digilocker(): void {
    this.busy.set(true);
    this.api.post<Journey>(`${this.store.base()}/kyc/continue-digilocker`).subscribe({
      next: j => this.store.advance(j), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

/** Used both by the applicant journey and by invitees (apiPrefix differs). */
@Component({
    selector: 'ao-digilocker-step',
    imports: [FormsModule, TranslatePipe, IndianDatePipe, IconComponent, BackButtonComponent],
    template: `
    <section class="ao-stack">
      @if (!data() && mode() === 'DIGIO') {
        <span class="chip brand" style="align-self:flex-start">Aadhaar KYC · Digio</span>
        <div class="ao-page-head"><h1>Verify your Aadhaar</h1><p>We couldn't find your KYC at the KRA. Complete a quick Aadhaar KYC in the secure Digio window.</p></div>
        <div class="ao-card">
          <h2 style="font-size:.9375rem">In the Digio window you will</h2>
          <ol class="ao-stack tight" style="padding-left:20px;margin:0">
            <li>Sign in to DigiLocker with your Aadhaar and OTP, and share Aadhaar and PAN</li>
            <li>Take a live selfie</li>
            <li>Record a short video reading out the code shown on screen</li>
          </ol>
          <p class="small muted mb-0 ao-row" style="gap:6px;margin-top:8px"><ao-icon name="lock" [size]="16" /> Allow camera, microphone and location when asked. Your Aadhaar number is stored masked.</p>
        </div>
        <div class="ao-consent"><label class="ao-check"><input type="checkbox" [(ngModel)]="consent" name="consent" /><span>{{ 'dl.consent' | t }}</span></label></div>
        @if (pending()) {
          <div class="ao-alert info" role="status"><span class="icon">i</span>The verification isn't finished yet. If you completed it, check again in a few seconds; otherwise start again.
            <button class="ao-btn ghost" (click)="checkDigio()" [disabled]="busy()">Check again</button></div>
        }
        @if (busy() && busyText()) { <p class="small muted">{{ busyText() }}</p> }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-card ao-stack tight phone-card">
          @if (handoff(); as h) {
            <h2 style="font-size:.9375rem">Scan with your phone</h2>
            @if (phoneState() === 'CREATED') {
              <img [src]="h.qr" width="200" height="200" alt="QR code to continue the Aadhaar verification on your phone" style="align-self:center" />
              <p class="small mb-0">Open your phone's camera and scan the code, then tap <strong>Start</strong> there. The link works once, for
                {{ minutesLeft() }} more minute(s). This page moves on by itself when you finish on the phone.</p>
            } @else if (phoneState() === 'OPENED') {
              <p class="small mb-0" role="status"><span class="spinner" aria-hidden="true"></span> Verification in progress on your phone… keep this page open.</p>
            } @else if (phoneState() === 'DONE') {
              <p class="small mb-0" role="status">Finished on your phone. Fetching the result…</p>
            } @else {
              <p class="small mb-0">This QR code is no longer valid. Make a new one, or verify on this device.</p>
            }
            <div class="ao-row wrap">
              @if (phoneState() !== 'CREATED' && phoneState() !== 'OPENED') { <button class="ao-btn ghost sm" type="button" (click)="usePhone()" [disabled]="!consent || busy()">New QR code</button> }
              <button class="ao-btn ghost sm" type="button" (click)="cancelPhone()">Use this device instead</button>
            </div>
          } @else {
            <p class="small mb-0"><strong>Camera not working on this device?</strong> Do this step on your phone and continue here afterwards.</p>
            <button class="ao-btn secondary sm" type="button" style="align-self:flex-start" (click)="usePhone()" [disabled]="!consent || busy()">Continue on my phone (QR code)</button>
            @if (!consent) { <p class="small muted mb-0">Tick the consent above first.</p> }
          }
        </div>
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="startDigio()" [disabled]="!consent || busy() || phoneState() === 'OPENED'">Start Aadhaar verification</button></div>
      } @else if (!data()) {
        <span class="chip brand" style="align-self:flex-start">DigiLocker</span>
        <div class="ao-page-head"><h1>{{ 'dl.title' | t }}</h1><p>{{ 'dl.subtitle' | t }}</p></div>
        <div class="ao-card">
          <h2 style="font-size:.9375rem">{{ 'dl.access' | t }}</h2>
          <ul><li>{{ 'dl.accessList' | t }}</li><li>PAN card (for name match)</li></ul>
          <p class="small muted mb-0 ao-row" style="gap:6px"><ao-icon name="lock" [size]="16" /> {{ 'dl.never' | t }}</p>
        </div>
        <div class="ao-consent"><label class="ao-check"><input type="checkbox" [(ngModel)]="consent" name="consent" /><span>{{ 'dl.consent' | t }}</span></label></div>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="start()" [disabled]="!consent || busy()">{{ 'dl.go' | t }} ↗</button></div>
      } @else {
        <span class="chip success" style="align-self:flex-start">✓ Details fetched from {{ mode() === 'DIGIO' ? 'Aadhaar (DigiLocker via Digio)' : 'DigiLocker' }}</span>
        <h1>{{ 'dl.confirmTitle' | t }}</h1>
        <div class="ao-card">
          <dl class="ao-dl">
            <dt>Name</dt><dd>{{ data()!.fullName }}</dd>
            <dt>Aadhaar</dt><dd class="mono">{{ data()!.aadhaarMasked }}</dd>
            <dt>Date of birth</dt><dd>{{ data()!.dob | inDate }}</dd>
            <dt>Gender</dt><dd>{{ data()!.gender === 'F' ? 'Female' : data()!.gender === 'M' ? 'Male' : data()!.gender }}</dd>
            @if (data()!.address; as a) { <dt>Address</dt><dd>{{ a.line1 }}, {{ a.line2 }}, {{ a.city }}, {{ a.state }} – {{ a.pincode }}</dd> }
            <dt>Name match with PAN</dt><dd>
              @if (data()!.nameMatches) { <span class="chip success">✓ {{ data()!.nameMatchScore }}%</span> }
              @else { <span class="chip warning">⚠ {{ data()!.nameMatchScore }}% · will be reviewed</span> }
            </dd>
          </dl>
        </div>
        @if (mode() === 'DIGIO') {
          @if (ipvCovered()) { <div class="ao-alert success" role="status"><span class="icon">✓</span>Your selfie and video were verified in this session, so you won't need to repeat them.</div> }
          @else { <div class="ao-alert info" role="status"><span class="icon">i</span>You'll complete a short selfie and video verification in a later step.</div> }
        }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="confirm()" [disabled]="busy()">{{ 'kyc.confirm' | t }}</button></div>
      }
    </section>`
})
export class DigiLockerStepComponent implements OnInit, OnDestroy {
  private readonly assistSvc = inject(AssistService);
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  consent = false;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly data = signal<DigiLockerData | null>(null);
  /** DIGIO: Aadhaar KYC in the Digio window (KRA had no record); DIGILOCKER: DigiLocker redirect. */
  readonly mode = signal<'DIGIO' | 'DIGILOCKER' | null>(null);
  readonly pending = signal(false);
  readonly busyText = signal<string | null>(null);
  readonly ipvCovered = signal(false);
  /** "Continue on my phone": the QR shown here and where the phone is (CREATED, OPENED, DONE, EXPIRED, CANCELLED). */
  readonly handoff = signal<{ id: string; url: string; qr: string; expiresAt: string } | null>(null);
  readonly phoneState = signal<string>('NONE');
  private poll: ReturnType<typeof setInterval> | null = null;

  ngOnDestroy(): void { this.stopPoll(); }

  minutesLeft(): number {
    const h = this.handoff();
    return h ? Math.max(0, Math.ceil((new Date(h.expiresAt).getTime() - Date.now()) / 60000)) : 0;
  }

  /** Shows a one-time QR; the phone runs the Digio session, this page watches and then reads the result. */
  usePhone(): void {
    this.error.set(null);
    this.busy.set(true);
    this.api.post<{ id: string; url: string; qr: string; expiresAt: string }>(`${this.store.base()}/kyc/digio/handoff`, { consent: this.consent }).subscribe({
      next: h => { this.busy.set(false); this.handoff.set(h); this.phoneState.set('CREATED'); this.startPoll(); },
      error: e => { this.busy.set(false); this.error.set(apiError(e).message); },
    });
  }

  cancelPhone(): void {
    this.stopPoll();
    this.handoff.set(null);
    this.phoneState.set('NONE');
    this.api.delete(`${this.store.base()}/kyc/digio/handoff`).subscribe({ error: () => undefined });
  }

  private startPoll(): void {
    this.stopPoll();
    this.poll = setInterval(() => {
      this.api.get<{ status: string; outcome?: string }>(`${this.store.base()}/kyc/digio/handoff`).subscribe({
        next: s => {
          this.phoneState.set(s.status);
          if (s.status === 'DONE') { this.stopPoll(); this.checkDigio(); }
          else if (s.status === 'EXPIRED' || s.status === 'CANCELLED' || s.status === 'NONE') this.stopPoll();
        },
        error: () => undefined,
      });
    }, 3000);
  }

  private stopPoll(): void {
    if (this.poll) { clearInterval(this.poll); this.poll = null; }
  }

  ngOnInit(): void {
    // The fetched details are shown on the callback page itself; nothing personal is kept in browser storage.
    this.api.get<{ mode: 'DIGIO' | 'DIGILOCKER' }>(`${this.store.base()}/kyc/aadhaar-mode`).subscribe({
      next: m => {
        this.mode.set(m.mode);
        // Coming back to this step: show the details of a session already finished instead of an empty page.
        if (m.mode === 'DIGIO') {
          this.api.post<DigioKycResult>(`${this.store.base()}/kyc/digio/complete`).subscribe({
            next: r => this.showDigio(r, true), error: () => undefined,
          });
        }
      },
      error: () => this.mode.set('DIGILOCKER'),
    });
  }

  /** Creates the Digio KYC request, runs it in the Digio window, then asks the server for the verified result. */
  startDigio(): void {
    this.busy.set(true);
    this.busyText.set('Opening secure verification window…');
    this.error.set(null);
    this.pending.set(false);
    this.api.post<HostedIpvStart>(`${this.store.base()}/kyc/digio/start`, { consent: this.consent }).subscribe({
      next: async s => {
        let closedEarly: string | undefined;
        try {
          this.busyText.set('Complete the steps in the Digio window…');
          const r = await runDigio(s);
          if (!r.ok) closedEarly = r.message || 'Verification was not completed';
        } catch (e) {
          this.error.set((e as Error).message);
          this.busy.set(false);
          return;
        }
        // Always read back: the customer may have finished the steps before the window reported an error.
        this.checkDigio(closedEarly);
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); this.busyText.set(null); },
    });
  }

  checkDigio(closedEarly?: string): void {
    this.busy.set(true);
    this.busyText.set('Checking the verification result…');
    this.api.post<DigioKycResult>(`${this.store.base()}/kyc/digio/complete`).subscribe({
      next: r => {
        this.busy.set(false);
        this.busyText.set(null);
        if (r.outcome === 'PENDING' && closedEarly) { this.error.set(closedEarly); this.pending.set(false); return; }
        this.showDigio(r, false);
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); this.busyText.set(null); },
    });
  }

  private showDigio(r: DigioKycResult, quiet: boolean): void {
    if (r.outcome === 'COMPLETED' && r.data) {
      this.pending.set(false);
      this.error.set(null);
      this.data.set(r.data);
      this.ipvCovered.set(r.ipvCovered);
    } else if (!quiet && r.outcome === 'PENDING') {
      this.pending.set(true);
    } else if (!quiet) {
      this.pending.set(false);
      this.error.set(r.message || 'Aadhaar verification was not completed. Please try again.');
      this.assistSvc.report('DIGIO_KYC_FAILED');
    }
  }

  start(): void {
    this.busy.set(true);
    this.api.post<{ authorizationUrl: string }>(`${this.store.base()}/digilocker/initiate`,
      { consent: this.consent, redirectUri: `${APP_URL}/digilocker/callback` }).subscribe({
      next: r => sameOriginNavigate(this.router, r.authorizationUrl),
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  confirm(): void {
    this.busy.set(true);
    const url = this.mode() === 'DIGIO' ? `${this.store.base()}/kyc/digio/confirm` : `${this.store.base()}/digilocker/confirm`;
    this.api.post<Journey>(url).subscribe({
      next: j => this.store.advance(j), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

export const API_BASE = API_ROOT;
