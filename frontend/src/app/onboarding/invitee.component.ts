import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { APP_URL } from '../core/app-base';
import { EsignInit, InviteInfo, InviteeView, KycCheck, OtpChallenge, SessionResponse } from '../core/models';
import { signWithDigio } from '../shared/digio-sdk';
import { SessionService } from '../core/session.service';
import { IconComponent } from '../shared/icon.component';
import { JourneyHeaderComponent } from '../shared/journey-header.component';
import { OtpPanelComponent } from '../shared/otp-panel.component';
import { SelfieStepComponent } from './steps/doc-steps.component';
import { sameOriginNavigate } from './steps/kyc-steps.component';

/** /invite/:token — the invited person verifies their mobile by OTP. */
@Component({
    selector: 'ao-invite-landing',
    imports: [JourneyHeaderComponent, OtpPanelComponent],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="ao-focus-page"><div class="ao-container ao-stack">
      @if (info(); as i) {
        @if (i.expired) {
          <h1>This link has expired</h1><p class="muted">Ask {{ i.inviterName }} to send you a new link.</p>
        } @else if (!challenge()) {
          <h1>Complete your KYC</h1>
          <p class="muted">{{ i.inviterName }} added you as <strong>{{ i.role }}</strong> on application {{ i.appNo }}
            @if (i.entityName) { for <strong>{{ i.entityName }}</strong> }. It takes about 5 minutes: PAN, KYC and a selfie.</p>
          <div class="ao-card soft"><dl class="ao-dl"><dt>Name</dt><dd>{{ i.personName }}</dd><dt>Mobile</dt><dd>{{ i.mobileMasked }}</dd></dl></div>
          <button class="ao-btn block" (click)="send()" [disabled]="busy()">Send OTP to my mobile</button>
        } @else {
          <h1>Verify your mobile</h1>
          <ao-otp-panel [challenge]="challenge()!" [error]="error()" [busy]="busy()" (verify)="verify($event)" (resend)="send()" (editDestination)="challenge.set(null)" />
        }
      }
      @if (error() && !challenge()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
    </div></main>`
})
export class InviteLandingComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  @Input() token = '';
  readonly info = signal<InviteInfo | null>(null);
  readonly challenge = signal<OtpChallenge | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.get<InviteInfo>(`/invites/${encodeURIComponent(this.token)}`).subscribe({
      next: i => this.info.set(i), error: e => this.error.set(apiError(e).message),
    });
  }

  send(): void {
    this.busy.set(true);
    this.api.post<OtpChallenge>(`/invites/${encodeURIComponent(this.token)}/otp`).subscribe({
      next: c => { this.challenge.set(c); this.busy.set(false); }, error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  verify(otp: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<SessionResponse>('/invites/otp/verify', { challengeId: this.challenge()!.challengeId, otp }).subscribe({
      next: s => { this.session.setApplicant(s); this.router.navigate(['/invitee']); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

/** /invitee — PAN, KYC (KRA or DigiLocker), selfie, declaration, then e-Sign when the form is ready. */
@Component({
    selector: 'ao-invitee',
    imports: [IconComponent, JourneyHeaderComponent, ReactiveFormsModule, FormsModule, SelfieStepComponent],
    template: `
    <ao-journey-header [showHelp]="false" [mock]="!!me()?.mock" />
    <main id="main" class="ao-focus-page"><div class="ao-container ao-stack" style="max-width:760px">
      @if (me(); as m) {
        <p class="small muted mb-0">Application {{ m.appNo }} · {{ m.role }} @if (m.entityName) { · {{ m.entityName }} }</p>
        @if (!m.panMasked) {
          <h1>Verify your PAN</h1>
          <form [formGroup]="pan" class="ao-stack" (ngSubmit)="verifyPan()">
            <div class="ao-field"><label for="ipan">PAN</label><input id="ipan" class="ao-input upper mono" formControlName="pan" maxlength="10" (input)="upper()" autocomplete="off" /></div>
            <div class="ao-field"><label for="idob">Date of birth</label><input id="idob" type="date" class="ao-input" formControlName="dob" [max]="today" /></div>
            <button class="ao-btn block" type="submit" [disabled]="busy() || pan.invalid">Verify PAN</button>
          </form>
        } @else if (m.kycStatus !== 'VERIFIED' && m.kycStatus !== 'FOUND') {
          <h1>Your KYC</h1>
          @if (kyc(); as k) {
            @if (k.status === 'FOUND') { <div class="ao-alert success"><span class="icon">✓</span>KYC found at KRA ({{ k.agency }})</div> }
            @else {
              <p class="muted">No usable KYC record. Fetch your Aadhaar details from DigiLocker.</p>
              <label class="ao-check"><input type="checkbox" [(ngModel)]="dlConsent" name="dlc" /><span>I consent to sharing my Aadhaar details from DigiLocker for KYC</span></label>
              <button class="ao-btn block" (click)="digilocker()" [disabled]="!dlConsent">Continue with DigiLocker ↗</button>
            }
          } @else { <button class="ao-btn block" (click)="checkKyc()" [disabled]="busy()">Check my KYC</button> }
        } @else if (!m.selfieStatus) {
          <ao-selfie-step apiPrefix="/invitee" [onDone]="reloadFn" />
        } @else if (m.inviteStatus !== 'COMPLETED') {
          <h1>Confirm and finish</h1>
          <div class="ao-card"><dl class="ao-dl"><dt>Name as per PAN</dt><dd>{{ m.nameAsPerPan }}</dd><dt>PAN</dt><dd class="mono">{{ m.panMasked }}</dd>
            <dt>KYC</dt><dd>{{ m.kycStatus }}</dd><dt>Selfie</dt><dd>{{ m.selfieStatus }}</dd></dl></div>
          <label class="ao-check"><input type="checkbox" [(ngModel)]="declare" name="decl" /><span>I confirm these details are mine and correct</span></label>
          <button class="ao-btn block" (click)="complete()" [disabled]="!declare || busy()">Finish my KYC</button>
        } @else if (m.signingOpen && (m.esignStatus !== 'SIGNED' || (m.kycEsignStatus && m.kycEsignStatus !== 'SIGNED'))) {
          @if (m.esignStatus !== 'SIGNED') {
            <h1>Sign the account opening form</h1>
            <button class="ao-btn secondary" (click)="preview(m.aofDocumentId!)"><ao-icon name="pdf" [size]="18" /> Preview form (PDF)</button>
            <label class="ao-check"><input type="checkbox" [(ngModel)]="esignConsent" name="ec" /><span>I consent to Aadhaar authentication for e-Signing this form</span></label>
            <button class="ao-btn block" (click)="sign('AOF')" [disabled]="!esignConsent || busy()"><ao-icon name="sign" [size]="18" /> Sign with Aadhaar</button>
          } @else { <p class="small"><span class="chip success">✓ Account opening form signed</span></p> }
          @if (m.kycEsignStatus && m.kycEsignStatus !== 'SIGNED') {
            <h2 style="font-size:1rem">Sign your KRA KYC form</h2>
            <p class="small muted">Your own KYC form for the KYC Registration Agency, signed separately.</p>
            @if (m.kycDocumentId) { <button class="ao-btn secondary" (click)="preview(m.kycDocumentId)"><ao-icon name="pdf" [size]="18" /> Preview KYC form (PDF)</button> }
            <label class="ao-check"><input type="checkbox" [(ngModel)]="kycConsent" name="kc" /><span>I consent to Aadhaar authentication for e-Signing my KRA KYC form</span></label>
            <button class="ao-btn block" (click)="sign('KRA_KYC')" [disabled]="!kycConsent || busy()"><ao-icon name="sign" [size]="18" /> Sign KYC form with Aadhaar</button>
          }
        } @else {
          <div class="ao-hero-ic ok" aria-hidden="true"><ao-icon name="check" [size]="32" /></div>
          <h1 class="center">{{ m.esignStatus === 'SIGNED' ? 'You have signed' : 'Your KYC is complete' }}</h1>
          <p class="center muted">{{ m.esignStatus === 'SIGNED' ? 'Thank you. The applicant will be updated.' : 'If you are a signatory, you will get a message when the form is ready to sign. You can close this page.' }}</p>
          <button class="ao-btn secondary block" (click)="load()">Refresh</button>
        }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
      } @else { <div class="skeleton" style="height:200px"></div> }
    </div></main>`
})
export class InviteeComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly today = new Date().toISOString().slice(0, 10);
  readonly me = signal<InviteeView | null>(null);
  readonly kyc = signal<KycCheck | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly reloadFn = () => this.load();
  dlConsent = false;
  declare = false;
  esignConsent = false;
  kycConsent = false;
  readonly pan = inject(FormBuilder).nonNullable.group({
    pan: ['', [Validators.required, Validators.pattern(/^[A-Z]{5}[0-9]{4}[A-Z]$/)]], dob: ['', Validators.required],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<InviteeView>('/invitee/me').subscribe({ next: m => this.me.set(m), error: e => this.error.set(apiError(e).message) });
  }

  upper(): void {
    const c = this.pan.controls.pan;
    c.setValue(c.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), { emitEvent: false });
  }

  private run<T>(obs: import('rxjs').Observable<T>, after: (v: T) => void): void {
    this.busy.set(true);
    this.error.set(null);
    obs.subscribe({ next: v => { this.busy.set(false); after(v); }, error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
  }

  verifyPan(): void {
    this.run(this.api.post('/invitee/pan/verify', this.pan.getRawValue()), () => this.load());
  }

  checkKyc(): void {
    this.run(this.api.post<KycCheck>('/invitee/kyc/check'), k => { this.kyc.set(k); this.load(); });
  }

  digilocker(): void {
    this.run(this.api.post<{ authorizationUrl: string }>('/invitee/digilocker/initiate', { consent: this.dlConsent, redirectUri: `${APP_URL}/digilocker/callback` }),
      r => sameOriginNavigate(this.router, r.authorizationUrl));
  }

  complete(): void {
    this.run(this.api.post<InviteeView>('/invitee/complete', { consent: this.declare }), m => this.me.set(m));
  }

  preview(id: string): void {
    this.api.blob(`/invitee/documents/${id}/content`).subscribe(b => openBlob(b, 'account-opening-form.pdf'));
  }

  sign(document: 'AOF' | 'KRA_KYC'): void {
    this.run(this.api.post<EsignInit>('/invitee/esign/initiate', { consent: document === 'AOF' ? this.esignConsent : this.kycConsent,
      returnUrl: `${APP_URL}/esign/return`, document }),
      r => {
        sessionStorage.setItem('ao.esign.txn', r.transactionId);
        if (r.sdk) signWithDigio(r.sdk, () => this.router.navigate(['/esign/return']), m => this.error.set(m));
        else sameOriginNavigate(this.router, r.redirectUrl!);
      });
  }
}
