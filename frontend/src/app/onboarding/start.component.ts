import { Component, DestroyRef, Input, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { AssistComponent } from '../shared/assist.component';
import { I18n, TranslatePipe } from '../core/i18n';
import { OtpChallenge, SessionResponse } from '../core/models';
import { SessionService } from '../core/session.service';
import { uuid } from '../core/uuid';
import { JourneyConfigService } from '../core/journey-config.service';
import { JourneyHeaderComponent } from '../shared/journey-header.component';
import { OtpPanelComponent } from '../shared/otp-panel.component';

const ENTITY_TYPES = [
  { v: 'PVT_LTD', l: 'Private Limited Company' }, { v: 'PUBLIC_LTD', l: 'Public Limited Company' }, { v: 'LLP', l: 'LLP' },
  { v: 'PARTNERSHIP', l: 'Partnership firm' }, { v: 'HUF', l: 'HUF' }, { v: 'TRUST', l: 'Trust' }, { v: 'SOCIETY', l: 'Society / AOP' },
];

/** The server's message, plus when to try again for rate limits and OTP lock-outs. */
function waitMessage(e: unknown): string {
  const err = apiError(e);
  const ref = (err.details as { reference?: string } | undefined)?.reference;
  if (err.code === 'GEO_RESTRICTED' && ref) return `${err.message} If you are in India, please contact support with reference ${ref}.`;
  const secs = Number((err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds ?? 0);
  if (!secs || !['RATE_LIMITED', 'OTP_LOCKED'].includes(err.code)) return err.message;
  const mins = Math.ceil(secs / 60);
  return `${err.message} You can try again in ${mins} minute${mins === 1 ? '' : 's'}.`;
}

/** Step 1: mobile + consents → OTP. Also used for resume (mode=resume). */
@Component({
    selector: 'ao-start',
    imports: [ReactiveFormsModule, TranslatePipe, JourneyHeaderComponent, OtpPanelComponent, AssistComponent],
    styles: [`
    .consent-more { border-top: 1px solid var(--ao-line-soft); margin-top: 6px; padding: 8px 0 4px; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
    .linkish { background: none; border: 0; padding: 4px 0; min-height: 32px; color: var(--ao-brand); font: inherit; font-size: .875rem; font-weight: 600; text-decoration: underline; cursor: pointer; }
    .consent-text { max-height: 260px; overflow-y: auto; font-size: .8125rem; line-height: 1.55; color: var(--ao-ink-2); padding-right: 6px; }
    .consent-text p { margin: 0 0 8px; }
    `],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="ao-focus-page"><div class="ao-container ao-stack">
      @if (!challenge()) {
        <div class="ao-page-head">
          <h1>{{ resume ? 'Resume your application' : ('mobile.title' | t) }}</h1>
          <p>{{ resume ? 'Enter the mobile number you used. We will send an OTP.' : ('mobile.subtitle' | t) }}</p>
        </div>
        @if (resume && returned) {
          <div class="ao-alert warning" role="status"><span class="icon">!</span><span><strong>Our verification team needs you to redo one step.</strong>
            Sign in with your registered mobile number and we'll take you straight to it.</span></div>
        }
        <form [formGroup]="form" (ngSubmit)="send()" class="ao-card ao-stack" novalidate>
          @if (!resume && type === 'NON_IND') {
            <div class="ao-field">
              <label for="entityType">Entity type</label>
              <select id="entityType" class="ao-select" formControlName="entityType" [attr.aria-invalid]="invalid('entityType')" aria-describedby="entityType-err">
                <option value="">Choose…</option>
                @for (e of entityTypes; track e.v) { <option [value]="e.v">{{ e.l }}</option> }
              </select>
              @if (invalid('entityType')) { <p id="entityType-err" class="ao-error-text">Choose the type of entity</p> }
              <p class="ao-hint">You are the contact person. Directors, partners or trustees will complete their own KYC from a link.</p>
            </div>
          }
          <div class="ao-field">
            <label for="mobile">{{ 'mobile.label' | t }}</label>
            <div class="ao-row" style="flex-wrap:nowrap;gap:8px">
              <span class="ao-input" style="width:auto;flex:none;display:flex;align-items:center" aria-hidden="true">+91</span>
              <input id="mobile" class="ao-input" formControlName="mobile" inputmode="numeric" autocomplete="tel-national" maxlength="10"
                     [attr.aria-invalid]="invalid('mobile')" aria-describedby="mobile-hint mobile-err" />
            </div>
            <p id="mobile-hint" class="ao-hint">{{ 'mobile.hint' | t }}</p>
            @if (invalid('mobile')) { <p id="mobile-err" class="ao-error-text">Enter a valid 10-digit Indian mobile number</p> }
          </div>
          @if (!resume) {
            <div class="ao-consent" role="group" aria-label="Consents">
              <label class="ao-check"><input type="checkbox" formControlName="acceptTerms" [attr.aria-invalid]="invalid('acceptTerms')" />
                <span>{{ 'consent.terms' | t }}</span></label>
              <label class="ao-check"><input type="checkbox" formControlName="acceptKycFetch" [attr.aria-invalid]="invalid('acceptKycFetch')" />
                <span>{{ 'consent.kyc' | t }}</span></label>
              <label class="ao-check"><input type="checkbox" formControlName="acceptCommunication" /><span>{{ 'consent.comm' | t }}</span></label>
              @if (invalid('acceptTerms') || invalid('acceptKycFetch')) { <p class="ao-error-text">Please accept the required consents to continue</p> }
              @if (consent(); as c) {
                <div class="consent-more">
                  @if (c.text) {
                    <button type="button" class="linkish" [attr.aria-expanded]="moreOpen()" aria-controls="consent-text" (click)="moreOpen.set(!moreOpen())">
                      {{ moreOpen() ? 'Read less' : 'Read more' }}</button>
                    @if (moreOpen()) {
                      <div id="consent-text" class="consent-text">@for (para of paragraphs(c.text); track $index) { <p>{{ para }}</p> }</div>
                    }
                  }
                  @if (c.termsUrl) {
                    <p class="small mb-0"><a [href]="c.termsUrl" target="_blank" rel="noopener noreferrer">Read complete Terms &amp; Conditions</a></p>
                  }
                </div>
              }
            </div>
          }
          @if (existing(); as x) {
            <div class="ao-alert warning" role="alert">
              <span class="icon">!</span>
              <div class="ao-stack" style="gap:10px">
                <div><strong>{{ x.replaceable ? 'You already have an application in progress' : 'You already have a submitted application' }}</strong>
                  <p class="small mb-0">{{ x.label }} account · Application {{ x.appNo }} is on this mobile number.
                    @if (x.replaceable && x.clientType !== type) { You started a {{ newLabel() }} account now. }
                    Only one application per mobile number is allowed.</p></div>
                <div class="ao-row" style="gap:8px">
                  <button type="button" class="ao-btn sm" (click)="continueExisting()" [disabled]="busy()">{{ x.replaceable ? 'Continue ' + x.appNo : 'Check its status' }}</button>
                  @if (x.replaceable) {
                    <button type="button" class="ao-btn secondary sm" (click)="send(true)" [disabled]="busy()">Close it and start a new {{ newLabel() }} application</button>
                  }
                </div>
                @if (x.replaceable) { <p class="small muted mb-0">Starting new closes {{ x.appNo }} once you verify the OTP. Its details are not copied.</p> }
              </div>
            </div>
            <!-- e.g. the hourly OTP limit when choosing Continue; without this the click looked like it did nothing -->
            @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span><span>{{ error() }}</span></div> }
          } @else if (error()) {
            <div class="ao-alert error" role="alert"><span class="icon">!</span><span>{{ error() }}</span></div>
          }
          @if (!existing()) {
            <button type="submit" class="ao-btn block" [disabled]="busy()">
              @if (busy()) { <span class="spinner" aria-hidden="true"></span> } {{ 'mobile.send' | t }}
            </button>
          }
        </form>
      } @else {
        <div class="ao-page-head">
          <h1>{{ 'mobile.title' | t }}</h1>
          @if (challenge()?.appNo) { <p class="small">Application {{ challenge()?.appNo }}</p> }
        </div>
        <div class="ao-card"><ao-otp-panel [challenge]="challenge()!" [error]="error()" [busy]="busy()" (verify)="verify($event)" (resend)="resendOtp()"
                      (editDestination)="challenge.set(null); error.set(null)" /></div>
      }
      <ao-assist step="MOBILE_OTP" />
    </div></main>`
})
export class StartComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly journeyConfig = inject(JourneyConfigService);
  readonly i18n = inject(I18n);
  @Input() type: 'IND' | 'NON_IND' = 'IND';
  @Input() resume = false;
  /** ?returned=<step> from the reviewer's email link; the server already opens that step after sign-in. */
  @Input() returned?: string;
  readonly entityTypes = ENTITY_TYPES;
  readonly challenge = signal<OtpChallenge | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** The open application already on this mobile (APPLICATION_EXISTS), offered to continue or replace. */
  /** Consent text under "Read more" and the Terms & Conditions link, both set by the broker in Configuration. */
  readonly consent = signal<{ text: string | null; termsUrl: string | null } | null>(null);
  readonly moreOpen = signal(false);
  readonly existing = signal<{ appNo: string; clientType: string; label: string; replaceable: boolean } | null>(null);
  /** OTP sign-in goes to the existing application (purpose RESUME) after "Continue". */
  private resuming = false;
  private submitted = false;
  private readonly idempotencyKey = uuid();
  readonly form = inject(FormBuilder).nonNullable.group({
    entityType: [''],
    mobile: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    acceptTerms: [false],
    acceptKycFetch: [false],
    // ticked only when the broker keeps default selections (ENABLE_DEFAULT_SELECTION), never before that is known
    acceptCommunication: [false],
  });

  paragraphs(text: string): string[] {
    return text.split(/\n+/).map(t => t.trim()).filter(Boolean);
  }

  ngOnInit(): void {
    if (!this.resume) {
      this.form.controls.acceptTerms.addValidators(Validators.requiredTrue);
      this.form.controls.acceptKycFetch.addValidators(Validators.requiredTrue);
      if (this.type === 'NON_IND') this.form.controls.entityType.addValidators(Validators.required);
      this.form.updateValueAndValidity();
      this.journeyConfig.load().subscribe(preselect => {
        const c = this.form.controls.acceptCommunication;
        if (preselect && !c.dirty) c.setValue(true);
      });
      // optional: without it the three consents above still stand on their own
      this.api.get<{ text: string | null; termsUrl: string | null }>('/public/consent/onboarding').subscribe({
        next: c => this.consent.set(c.text || (c.termsUrl && /^https:\/\//.test(c.termsUrl)) ? c : null),
        error: () => this.consent.set(null),
      });
    }
    // A different number or entity type makes the "already exists" choice stale.
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.existing.set(null));
  }

  invalid(name: string): boolean {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  newLabel(): string {
    return this.type === 'IND' ? 'Individual' : (ENTITY_TYPES.find(e => e.v === this.form.getRawValue().entityType)?.l ?? 'company');
  }

  send(replaceExisting = false): void {
    this.submitted = true;
    this.error.set(null);
    this.existing.set(null);
    this.resuming = this.resume;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      setTimeout(() => (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    const call = this.resume
      ? this.api.post<OtpChallenge>('/auth/applicant/resume', { mobile: v.mobile, lang: this.i18n.lang() })
      : this.api.post<OtpChallenge>('/applications', {
          clientType: this.type, entityType: this.type === 'NON_IND' ? v.entityType : null, mobile: v.mobile,
          lang: this.i18n.lang(), source: 'WEB', acceptTerms: v.acceptTerms, acceptKycFetch: v.acceptKycFetch,
          acceptCommunication: v.acceptCommunication, idempotencyKey: this.idempotencyKey, replaceExisting,
        });
    call.subscribe({
      next: c => { this.challenge.set(c); this.busy.set(false); },
      error: e => {
        const err = apiError(e);
        const d = err.details as { appNo?: string; clientType?: string; subType?: string; replaceable?: boolean } | undefined;
        if (err.code === 'APPLICATION_EXISTS' && d?.appNo) {
          const label = d.clientType === 'IND' ? 'Individual' : (ENTITY_TYPES.find(t => t.v === d.subType)?.l ?? 'Company');
          this.existing.set({ appNo: d.appNo, clientType: d.clientType ?? '', label, replaceable: !!d.replaceable });
        } else {
          this.error.set(waitMessage(e));
        }
        this.busy.set(false);
      },
    });
  }

  /** Signs in to the application already on this mobile (same OTP flow as Resume). */
  continueExisting(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<OtpChallenge>('/auth/applicant/resume', { mobile: this.form.getRawValue().mobile, lang: this.i18n.lang(), clientType: this.existing()?.clientType || this.type }).subscribe({
      next: c => { this.resuming = true; this.existing.set(null); this.challenge.set(c); this.busy.set(false); },
      error: e => { this.error.set(waitMessage(e)); this.busy.set(false); },
    });
  }

  verify(otp: string): void {
    const c = this.challenge();
    if (!c) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.post<SessionResponse>('/auth/applicant/otp/verify', { challengeId: c.challengeId, otp, purpose: this.resuming ? 'RESUME' : 'START' })
      .subscribe({
        next: s => {
          this.session.setApplicant(s);
          this.router.navigate(['/application']);
        },
        error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
      });
  }

  resendOtp(): void {
    const c = this.challenge();
    if (!c) return;
    this.api.post<OtpChallenge>('/auth/applicant/otp/resend', { challengeId: c.challengeId, mobile: this.form.getRawValue().mobile })
      .subscribe({ next: n => this.challenge.set(n), error: e => this.error.set(apiError(e).message) });
  }
}
