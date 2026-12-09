import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { AssistService } from '../core/assist.service';
import { AssistComponent } from '../shared/assist.component';
import { I18n, TranslatePipe } from '../core/i18n';
import { DigiLockerData, EsignStatus } from '../core/models';
import { SessionService } from '../core/session.service';
import { IndianDatePipe } from '../core/ui';
import { IconComponent } from '../shared/icon.component';
import { JourneyHeaderComponent } from '../shared/journey-header.component';

function prefix(session: SessionService): string {
  return session.subjectType() === 'INVITEE' ? '/invitee' : `/applications/${session.applicationId()}`;
}

function home(session: SessionService): string {
  return session.subjectType() === 'INVITEE' ? '/invitee' : '/application';
}

/** DigiLocker returns here with ?state=&code= (or &error=). State is validated server-side, single use. */
@Component({
    selector: 'ao-digilocker-callback',
    imports: [JourneyHeaderComponent, IndianDatePipe, TranslatePipe],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="ao-focus-page"><div class="ao-container ao-stack">
      @if (data(); as d) {
        <span class="chip success" style="align-self:flex-start">✓ Details fetched from DigiLocker</span>
        <h1>{{ 'dl.confirmTitle' | t }}</h1>
        <div class="ao-card"><dl class="ao-dl">
          <dt>Name</dt><dd>{{ d.fullName }}</dd><dt>Aadhaar</dt><dd class="mono">{{ d.aadhaarMasked }}</dd>
          <dt>Date of birth</dt><dd>{{ d.dob | inDate }}</dd><dt>Gender</dt><dd>{{ d.gender === 'F' ? 'Female' : d.gender === 'M' ? 'Male' : d.gender }}</dd>
          @if (d.address; as a) { <dt>Address</dt><dd>{{ a.line1 }}, {{ a.line2 }}, {{ a.city }}, {{ a.state }} – {{ a.pincode }}</dd> }
          <dt>Name match with PAN</dt><dd>@if (d.nameMatches) { <span class="chip success">✓ {{ d.nameMatchScore }}%</span> } @else { <span class="chip warning">⚠ {{ d.nameMatchScore }}% · will be reviewed</span> }</dd>
        </dl></div>
        @if (d.mock) { <div class="mock-banner">MOCK DigiLocker data</div> }
        <button class="ao-btn block" (click)="confirm()" [disabled]="busy()">{{ 'kyc.confirm' | t }}</button>
      } @else if (error()) {
        <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div>
        <button class="ao-btn block" (click)="back()">{{ 'common.back' | t }}</button>
      } @else {
        <p role="status"><span class="spinner" aria-hidden="true"></span> Fetching your details from DigiLocker…</p>
      }
    </div></main>`
})
export class DigiLockerCallbackComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  @Input() state?: string;
  @Input() code?: string;
  @Input() error_?: string;
  readonly data = signal<DigiLockerData | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  ngOnInit(): void {
    const q = new URLSearchParams(location.search);
    this.api.post<DigiLockerData>(`${prefix(this.session)}/digilocker/callback`, { state: q.get('state'), code: q.get('code'), error: q.get('error') })
      .subscribe({ next: d => this.data.set(d), error: e => this.error.set(apiError(e).message) });
  }

  confirm(): void {
    this.busy.set(true);
    this.api.post(`${prefix(this.session)}/digilocker/confirm`).subscribe({
      next: () => this.router.navigate([home(this.session)]),
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  back(): void {
    this.router.navigate([home(this.session)]);
  }
}

/** The e-Sign provider returns the browser here; the server confirms the status with the provider. */
@Component({
    selector: 'ao-esign-return',
    imports: [IconComponent, JourneyHeaderComponent, AssistComponent],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="ao-focus-page" aria-live="polite"><div class="ao-container ao-stack">
      @if (status(); as s) {
        @if (s.status === 'SIGNED') {
          <div class="ao-hero-ic ok" aria-hidden="true"><ao-icon name="check" [size]="32" /></div>
          <h1 class="center">{{ s.allSigned ? 'Signed & submitted' : 'Your signature is done' }}</h1>
          <p class="center muted">{{ s.allSigned ? 'We\\'ll SMS and email you at each stage.' : 'We\\'re waiting for any form still to be signed (such as the KRA KYC form) or for the other signatories.' }}</p>
        } @else if (s.status === 'INITIATED') {
          <h1>Waiting for the e-Sign provider…</h1><p class="muted">This can take a few seconds.</p>
        } @else {
          <div class="ao-alert error" role="alert"><span class="icon">!</span><span>e-Sign was not completed: {{ s.failureReason || s.status }}. You can try again.</span></div>
          <ao-assist step="REVIEW_ESIGN" />
        }
        <button class="ao-btn block" (click)="continue()">Continue</button>
      } @else if (error()) {
        <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div>
        <button class="ao-btn block" (click)="continue()">Continue</button>
      } @else { <p role="status"><span class="spinner" aria-hidden="true"></span> Confirming your signature…</p> }
    </div></main>`
})
export class EsignReturnComponent implements OnInit {
  private readonly assistSvc = inject(AssistService);
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  readonly status = signal<EsignStatus | null>(null);
  readonly error = signal<string | null>(null);
  private tries = 0;

  ngOnInit(): void {
    this.poll();
  }

  private poll(): void {
    const txn = sessionStorage.getItem('ao.esign.txn');
    if (!txn) { this.error.set('No signing session found.'); return; }
    const path = this.session.subjectType() === 'INVITEE' ? `/invitee/esign/${txn}` : `/applications/${this.session.applicationId()}/esign/${txn}`;
    this.api.get<EsignStatus>(path).subscribe({
      next: s => {
        this.status.set(s);
        if (s.status === 'INITIATED' && this.tries++ < 10) setTimeout(() => this.poll(), 2000);
        else if (s.status !== 'SIGNED' && s.status !== 'INITIATED') this.assistSvc.report('ESIGN_FAILED');
      },
      error: e => this.error.set(apiError(e).message),
    });
  }

  continue(): void {
    sessionStorage.removeItem('ao.esign.txn');
    this.router.navigate([home(this.session)]);
  }
}

@Component({
    selector: 'ao-session-expired',
    imports: [IconComponent, RouterLink, TranslatePipe, JourneyHeaderComponent],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="ao-focus-page"><div class="ao-container ao-stack">
      <div class="ao-hero-ic warn" aria-hidden="true"><ao-icon name="clock" [size]="32" /></div>
      <h1>{{ 'expired.title' | t }}</h1>
      <p class="muted">{{ 'expired.body' | t }}</p>
      <a routerLink="/resume" class="ao-btn block">{{ 'expired.resume' | t }}</a>
      <a routerLink="/" class="ao-btn secondary block">{{ 'expired.new' | t }}</a>
    </div></main>`
})
export class SessionExpiredComponent {
  readonly i18n = inject(I18n);
}
