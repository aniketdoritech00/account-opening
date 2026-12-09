import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService, apiError, openBlob } from '../../core/api.service';
import { APP_URL } from '../../core/app-base';
import { TranslatePipe } from '../../core/i18n';
import { EsignInit, ProcessingView, ReviewView } from '../../core/models';
import { signWithDigio } from '../../shared/digio-sdk';
import { IndianDateTimePipe, LabelPipe } from '../../core/ui';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';
import { sameOriginNavigate } from './kyc-steps.component';

@Component({
    selector: 'ao-review-step',
    imports: [IconComponent, BackButtonComponent, FormsModule, TranslatePipe, LabelPipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'review.title' | t }}</h1><p>Open a section to check it. You can edit anything before signing.</p></div>
      @if (view(); as v) {
        <div class="review-grid">
        @for (s of v.sections; track s.key) {
          <details class="ao-card section">
            <summary><span class="ao-row between" style="width:100%">
              <strong>{{ s.title }}</strong>
              <span [class]="'chip ' + (s.status === 'COMPLETED' || s.status === 'SKIPPED' ? 'success' : 'warning')">@if (s.status === 'COMPLETED') { <ao-icon name="check" [size]="16" /> Verified } @else { {{ s.status | label }} }</span>
            </span></summary>
            <dl class="ao-dl mt-8">@for (f of entries(s.fields); track f[0]) { <dt>{{ fieldLabel(f[0]) }}</dt><dd>{{ f[1] }}</dd> }</dl>
            @if (s.editable) { <button type="button" class="ao-btn ghost sm mt-8" (click)="store.goTo(s.stepCode)"><ao-icon name="edit" [size]="16" /> {{ 'common.edit' | t }} {{ s.title }}</button> }
          </details>
        }
        </div>
        @if (v.blockers.length) {
          <div class="ao-alert warning" role="alert"><span class="icon">!</span><span>Complete these first: {{ v.blockers.join(', ') }}</span></div>
        }
        <div class="sign-grid">
        <div class="ao-card ao-stack tight">
          <h2 style="font-size:1rem">Account opening form</h2>
          @if (v.aofDocumentId) {
            <p class="small muted mb-0">Version {{ v.aofVersion }} · generated from the details above</p>
            <button type="button" class="ao-btn secondary" (click)="preview(v.aofDocumentId!)"><ao-icon name="pdf" [size]="18" /> Preview form (PDF)</button>
          } @else {
            <p class="small muted mb-0">We create the form from your details. Review it before signing.</p>
          }
          <button type="button" class="ao-btn" [class.secondary]="!!v.aofDocumentId" (click)="generate()" [disabled]="busy() || !v.readyToSign"
                  [attr.aria-busy]="generating()">
            @if (generating()) { <span class="spinner" aria-hidden="true"></span> {{ v.aofDocumentId ? 'Updating your form…' : 'Creating your form…' }} }
            @else { {{ v.aofDocumentId ? 'Regenerate after changes' : 'Create my form' }} }</button>
          @if (generating()) { <p class="small muted mb-0" role="status">This can take a few seconds while your documents are added to the form.</p> }
        </div>
        @if (v.aofDocumentId) {
          <div class="ao-card ao-stack tight">
            <h2 style="font-size:1rem">{{ 'esign.title' | t }}</h2>
            <p class="small muted mb-0">e-Sign is legally valid under the IT Act. No printing, no courier.</p>
            <ol class="small"><li>We open the secure page of the e-Sign service provider</li><li>Enter your Aadhaar number and the OTP sent to your Aadhaar-linked mobile</li><li>You come back here automatically</li></ol>
            @if (v.signers.length > 1) {
              <h3 style="font-size:.875rem">Signatories</h3>
              <ul class="ao-stack tight" style="list-style:none;padding:0;margin:0">
                @for (s of v.signers; track s.id) { <li class="ao-row between"><span>{{ s.name }} · {{ s.role }} @if (s.you) { (you) }</span>
                  <span><span [class]="'chip ' + (s.status === 'SIGNED' ? 'success' : s.status === 'IN_PROGRESS' ? 'info' : 'outline')">{{ s.kycStatus ? 'AOF ' : '' }}{{ s.status === 'SIGNED' ? '✓ Signed' : (s.status | label) }}</span>
                  @if (s.kycStatus) { <span [class]="'chip ' + (s.kycStatus === 'SIGNED' ? 'success' : s.kycStatus === 'IN_PROGRESS' ? 'info' : 'outline')">KYC {{ s.kycStatus === 'SIGNED' ? '✓ Signed' : (s.kycStatus | label) }}</span> }</span></li> }
              </ul>
            }
            @if (canSign()) {
              <div class="ao-consent"><label class="ao-check"><input type="checkbox" [(ngModel)]="consent" name="consent" />
                <span>I consent to authenticate with Aadhaar for e-Signing my account opening form. My Aadhaar number is not stored.</span></label></div>
              <button type="button" class="ao-btn block" (click)="sign('AOF')" [disabled]="!consent || busy()"><ao-icon name="sign" [size]="18" /> Sign with Aadhaar</button>
            } @else if (store.journey()?.clientType === 'NON_IND') {
              <div class="ao-alert info"><span class="icon">i</span>Each authorised signatory signs from their own KYC link. We submit the application as soon as everyone signs.</div>
              <button type="button" class="ao-btn secondary" (click)="load()">Refresh signature status</button>
            }
          </div>
        }
        @if (myKyc(); as k) {
          <div class="ao-card ao-stack tight">
            <h2 style="font-size:1rem">KRA KYC form</h2>
            <p class="small muted mb-0">Your KYC form for the KYC Registration Agency. It is signed separately from the account opening form.</p>
            @if (k.kycDocumentId) { <button type="button" class="ao-btn secondary" (click)="preview(k.kycDocumentId, 'kra-kyc-form.pdf')"><ao-icon name="pdf" [size]="18" /> Preview KYC form (PDF)</button> }
            @if (k.kycStatus === 'SIGNED') {
              <p class="small mb-0"><span class="chip success">✓ Signed</span></p>
            } @else {
              <div class="ao-consent"><label class="ao-check"><input type="checkbox" [(ngModel)]="kycConsent" name="kycConsent" />
                <span>I consent to authenticate with Aadhaar for e-Signing my KRA KYC form. My Aadhaar number is not stored.</span></label></div>
              <button type="button" class="ao-btn block" (click)="sign('KRA_KYC')" [disabled]="!kycConsent || busy()"><ao-icon name="sign" [size]="18" /> Sign KYC form with Aadhaar</button>
            }
          </div>
        }
        </div>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><span class="note"><ao-icon name="lock" [size]="16" /> Your progress is saved as you go</span></div>
      } @else { <div class="skeleton" style="height:240px"></div> }
    </section>`,
    styles: [`summary { cursor: pointer; list-style: none; min-height: 44px; display: flex; align-items: center; } summary::-webkit-details-marker { display: none; }
            .review-grid { display: grid; grid-template-columns: 1fr; gap: 12px; align-items: start; }
            .review-grid .ao-card { padding: 4px 16px; }
            .sign-grid { display: grid; grid-template-columns: 1fr; gap: 16px; align-items: start; }
            @media (min-width: 900px) { .review-grid, .sign-grid { grid-template-columns: 1fr 1fr; } }`]
})
export class ReviewStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly labels = new LabelPipe();
  readonly view = signal<ReviewView | null>(null);
  readonly busy = signal(false);
  /** Only the "Create my form" request (the PDF with all annexures takes a few seconds). */
  readonly generating = signal(false);
  readonly error = signal<string | null>(null);
  consent = false;
  kycConsent = false;

  /** The signed-in holder's own KRA KYC form (template forms only). */
  myKyc(): { kycStatus: string; kycDocumentId?: string | null } | null {
    const me = this.view()?.signers.find(s => s.you);
    return me?.kycStatus ? { kycStatus: me.kycStatus, kycDocumentId: me.kycDocumentId } : null;
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<ReviewView>(`${this.store.base()}/review`).subscribe(v => this.view.set(v));
  }

  /** Readable keys (with spaces) and short acronyms (PAN, DDPI) stay as sent; codes and camelCase keys get a human label. */
  fieldLabel(k: string): string {
    if (/\s/.test(k) || /^[A-Z0-9]{2,4}$/.test(k)) return k;
    const special: Record<string, string> = { ifsc: 'IFSC', micr: 'MICR', pan: 'PAN', branchAddress: 'Branch address' };
    if (special[k]) return special[k];
    return this.labels.transform(k.replace(/([a-z])([A-Z])/g, '$1_$2'));
  }

  entries(o: Record<string, string>): [string, string][] {
    return Object.entries(o);
  }

  canSign(): boolean {
    const me = this.view()?.signers.find(s => s.you);
    return !!me && me.status !== 'SIGNED';
  }

  generate(): void {
    this.busy.set(true);
    this.generating.set(true);
    this.error.set(null);
    this.api.post<ReviewView>(`${this.store.base()}/review/aof`).subscribe({
      next: v => { this.view.set(v); this.busy.set(false); this.generating.set(false); this.store.markSaved(); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); this.generating.set(false); },
    });
  }

  preview(docId: string, name = 'account-opening-form.pdf'): void {
    this.api.blob(`${this.store.base()}/documents/${docId}/content`).subscribe(b => openBlob(b, name));
  }

  sign(document: 'AOF' | 'KRA_KYC'): void {
    this.busy.set(true);
    this.error.set(null);
    const consent = document === 'AOF' ? this.consent : this.kycConsent;
    this.api.post<EsignInit>(`${this.store.base()}/esign/initiate`, { consent, returnUrl: `${APP_URL}/esign/return`, document }).subscribe({
      next: r => {
        sessionStorage.setItem('ao.esign.txn', r.transactionId);
        if (r.sdk) {
          signWithDigio(r.sdk, () => this.router.navigate(['/esign/return']), m => { this.error.set(m); this.busy.set(false); });
        } else {
          sameOriginNavigate(this.router, r.redirectUrl!);
        }
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

/** Shown once the application is submitted: processing tracker, open queries, activation and welcome kit. */
@Component({
    selector: 'ao-status-view',
    imports: [IconComponent, FormsModule, TranslatePipe, IndianDateTimePipe],
    template: `
    <section class="ao-stack" aria-live="polite">
      @if (view(); as v) {
        @if (v.status === 'ACTIVE') {
          <div class="ao-hero-ic ok" aria-hidden="true"><ao-icon name="check" [size]="32" /></div>
          <h1 class="center">{{ 'active.title' | t }}</h1>
          <p class="center muted">Your Trading + Demat account is active. You can start investing today.</p>
          @if (v.mock) { <div class="mock-banner">DEMO ACCOUNT · identifiers issued by mock providers</div> }
          <div class="ao-card"><dl class="ao-dl">
            <dt>Client code (login ID)</dt><dd class="mono" style="font-size:1.125rem">{{ v.clientCode }}</dd>
            <dt>Demat BO ID · {{ v.depository }}</dt><dd class="mono">{{ v.boId }}</dd>
            <dt>Segments</dt><dd>{{ v.segments.join(' · ') }}</dd>
            <dt>Activated</dt><dd>{{ v.activatedAt | inDateTime }}</dd></dl></div>
          <button type="button" class="ao-btn secondary block" (click)="kit()"><ao-icon name="download" [size]="18" /> Download welcome kit</button>
          <a class="ao-btn block" href="#" (click)="$event.preventDefault()">Set password & log in</a>
        } @else if (v.status === 'REJECTED' || v.status === 'CANCELLED') {
          <h1>Application {{ v.status === 'REJECTED' ? 'not approved' : 'cancelled' }}</h1>
          <p class="muted">Application {{ v.appNo }}. Contact support if you have questions.</p>
        } @else {
          <span class="chip info" style="align-self:flex-start">Under process</span>
          <h1>{{ 'status.title' | t }}</h1>
          <p class="muted">Application {{ v.appNo }} · submitted {{ v.submittedAt | inDateTime }}. Accounts usually open within 24 working hours. No action needed from you.</p>
          @for (q of v.openQueries; track q.id) {
            <div class="ao-card ao-stack tight" role="alert">
              <span class="chip warning">Action needed</span>
              <p class="mb-0"><strong>We need more information:</strong> {{ q.message }}</p>
              <label class="ao-label" [for]="'q' + q.id">Your response</label>
              <textarea [id]="'q' + q.id" class="ao-textarea" [(ngModel)]="answers[q.id]" maxlength="1000"></textarea>
              <button type="button" class="ao-btn" (click)="respond(q.id)" [disabled]="!answers[q.id]">Send response</button>
            </div>
          }
          <ol class="timeline" aria-label="Processing stages">
            @for (s of v.stages; track s.code) {
              <li [class.done]="s.status === 'DONE'" [class.active]="s.status === 'IN_PROGRESS' || s.status === 'ACTION_NEEDED'" [class.failed]="s.status === 'DELAYED'">
                <strong>{{ s.title }}</strong>
                <span [class]="'chip ' + (s.status === 'DONE' ? 'success' : s.status === 'DELAYED' ? 'warning' : s.status === 'IN_PROGRESS' ? 'info' : 'outline')">
                  {{ s.status === 'DONE' ? '✓ Done' : s.status === 'IN_PROGRESS' ? 'In progress' : s.status === 'DELAYED' ? 'Delayed' : s.status === 'ACTION_NEEDED' ? 'Action needed' : 'Pending' }}</span>
                @if (s.completedAt) { <div class="small muted">{{ s.completedAt | inDateTime }}</div> }
                @if (s.detail) { <div class="small muted">{{ s.detail }}</div> }
              </li>
            }
          </ol>
          <p class="small muted">We'll SMS and email you at each stage. This page refreshes automatically.</p>
        }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
      } @else { <div class="skeleton" style="height:240px"></div> }
    </section>`
})
export class StatusViewComponent implements OnInit, OnDestroy {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly view = signal<ProcessingView | null>(null);
  readonly error = signal<string | null>(null);
  answers: Record<string, string> = {};
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.load();
    this.timer = setInterval(() => this.load(), 20000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  load(): void {
    this.api.get<ProcessingView>(`${this.store.base()}/status`).subscribe(v => {
      this.view.set(v);
      if (v.status !== this.store.journey()?.status) this.store.load().subscribe();
    });
  }

  respond(id: string): void {
    this.api.post(`${this.store.base()}/queries/${id}/respond`, { response: this.answers[id] }).subscribe({
      next: () => { delete this.answers[id]; this.load(); }, error: e => this.error.set(apiError(e).message),
    });
  }

  kit(): void {
    this.api.blob(`${this.store.base()}/welcome-kit`).subscribe(b => openBlob(b, 'welcome-kit.pdf', true));
  }
}
