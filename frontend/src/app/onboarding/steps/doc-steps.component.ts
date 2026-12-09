import { Component, Input, OnInit, ViewChild, inject, signal } from '@angular/core';
import { ApiService, apiError } from '../../core/api.service';
import { AssistService } from '../../core/assist.service';
import { TranslatePipe } from '../../core/i18n';
import { DocumentsView, HostedIpvStart, Journey, SelfieChallenge, SelfieResult } from '../../core/models';
import { CameraCaptureComponent } from '../../shared/camera-capture.component';
import { runDigio } from '../../shared/digio-sdk';
import { DocPreviewComponent } from '../../shared/doc-preview.component';
import { SignaturePadComponent } from '../../shared/signature-pad.component';
import { UploadTileComponent } from '../../shared/upload-tile.component';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';

@Component({
    selector: 'ao-documents-step',
    imports: [IconComponent, BackButtonComponent, TranslatePipe, UploadTileComponent, SignaturePadComponent, DocPreviewComponent],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head">
        <h1>{{ entity() ? 'Entity documents' : ('docs.title' | t) }}</h1>
        <p>{{ entity() ? 'This list is based on your entity type. Upload a clear PDF or photo of each.' : ('docs.subtitle' | t) }}</p>
      </div>
      @if (view(); as v) {
        <div class="ao-card ao-row between small" style="padding:14px 20px"><span><strong>{{ v.ready }} of {{ v.total }}</strong> ready</span>
          <div class="progress" style="flex:1;max-width:200px" role="progressbar" [attr.aria-valuenow]="v.ready" aria-valuemin="0" [attr.aria-valuemax]="v.total"
               aria-label="Documents ready"><span [style.width.%]="v.total ? v.ready / v.total * 100 : 0"></span></div></div>
        @for (d of v.items; track d.docType; let i = $index) {
          <div class="ao-card ao-stack tight">
            <div class="ao-row between">
              <h2 style="font-size:1rem;margin:0" class="ao-row"><span class="doc-n" [class.ok]="d.status !== 'MISSING'">@if (d.status !== 'MISSING') { <ao-icon name="check" [size]="16" /> } @else { {{ i + 1 }} }</span>{{ d.label }} @if (!d.mandatory) { <span class="muted small">(optional)</span> }</h2>
              @if (d.status === 'MISSING') { <span class="chip outline">Needed</span> } @else { <span class="chip success"><ao-icon name="check" [size]="16" /> Ready</span> }
            </div>
            @if (d.hint) { <p class="ao-hint">{{ d.hint }}</p> }
            @if (d.docType === 'SIGNATURE') {
              <div class="ao-segmented" role="group" aria-label="How to add your signature">
                <button type="button" class="seg" [class.on]="sigMode() === 'DRAW'" [attr.aria-pressed]="sigMode() === 'DRAW'" (click)="sigMode.set('DRAW')">Draw</button>
                <button type="button" class="seg" [class.on]="sigMode() === 'PHOTO'" [attr.aria-pressed]="sigMode() === 'PHOTO'" (click)="sigMode.set('PHOTO')">Photo of signature</button>
              </div>
              @if (sigMode() === 'DRAW') {
                <ao-signature-pad (signed)="sigTile.send($event, 'signature.png')" />
              }
              <div [hidden]="sigMode() === 'DRAW'">
                <ao-upload-tile #sigTile [url]="base() + '/documents'" docType="SIGNATURE" label="signature" accept=".jpg,.jpeg,.png"
                  hint="JPG or PNG · sign on white paper · max 5 MB" capture="environment" (uploaded)="reload()" />
              </div>
            } @else {
              <ao-upload-tile [url]="base() + '/documents'" [docType]="d.docType" [label]="d.label" capture="environment" (uploaded)="reload()" />
            }
            @if (d.latest && d.documentId) { <ao-doc-preview [contentUrl]="base() + '/documents/' + d.documentId + '/content'" [file]="d.latest" /> }
          </div>
        }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn primary-action" (click)="complete()" [disabled]="busy()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else { <div class="skeleton" style="height:240px"></div> }
    </section>`,
    styles: [`.doc-n { width: 28px; height: 28px; border-radius: 50%; display: inline-grid; place-items: center; font-size: .8rem; font-weight: 700; background: var(--ao-surface-2); border: 1px solid var(--ao-line); flex: none; }
            .doc-n.ok { background: var(--ao-secondary); border-color: var(--ao-secondary); color: #fff; }`]
})
export class DocumentsStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly view = signal<DocumentsView | null>(null);
  readonly sigMode = signal<'DRAW' | 'PHOTO'>('DRAW');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly entity = () => this.store.journey()?.clientType === 'NON_IND';
  readonly base = () => this.store.base();

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.api.get<DocumentsView>(`${this.store.base()}/documents`).subscribe(v => { this.view.set(v); this.store.markSaved(); });
  }

  complete(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<Journey>(`${this.store.base()}/documents/complete`).subscribe({
      next: j => this.store.advance(j), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

/** Selfie with read-out code; reused by invitees through apiPrefix. */
@Component({
    selector: 'ao-selfie-step',
    imports: [IconComponent, BackButtonComponent, TranslatePipe, CameraCaptureComponent],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'selfie.title' | t }}</h1>
        <p>@if (challenge()?.mode === 'HOSTED') { Complete a short selfie and video check in the secure Digio window. } @else { Take a live selfie. }
          We match it with your KYC photo. Face a light, remove cap, mask or dark glasses.</p></div>
      @if (alreadyDone()) {
        <div class="ao-alert success" role="status"><span class="icon"><ao-icon name="check" [size]="14" /></span><span>Selfie verified</span></div>
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="done()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else if (result(); as r) {
        @if (r.outcome === 'PASSED') {
          <div class="ao-alert success" role="status"><span class="icon"><ao-icon name="check" [size]="14" /></span><span>Selfie verified
            @if (r.faceMatchScore) { · {{ r.faceMatchScore }}% face match } @if (r.mock) { <span class="chip warning">MOCK</span> }</span></div>
          <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="done()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
        } @else if (r.manualReview) {
          <div class="ao-alert warning" role="alert"><span class="icon">!</span><span>We couldn't verify your selfie automatically. Our team will complete
            this with you on a short video call; you can continue meanwhile.</span></div>
          <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="done()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
        } @else {
          <div class="ao-alert error" role="alert"><span class="icon">!</span><span><strong>{{ r.failureReason }}</strong> · Attempt {{ r.attemptNo }} of {{ challenge()?.maxAttempts }}</span></div>
          <ul class="small"><li>Face a window or light</li><li>Remove cap, mask or dark glasses</li><li>Hold the phone at eye level</li></ul>
          <button class="ao-btn block" (click)="retry()">{{ 'common.retry' | t }} ({{ r.attemptsLeft }} left)</button>
        }
      } @else if (pending()) {
        <div class="ao-alert info" role="status"><span class="icon">i</span><span>Your verification is still being processed. This usually takes under a minute.</span></div>
        <button class="ao-btn block" (click)="checkHosted()" [disabled]="busy()">Check status</button>
        <button class="ao-btn secondary block" (click)="startHosted()" [disabled]="busy()">Start again</button>
      } @else { @if (challenge(); as c) { @if (c.mode === 'HOSTED') {
        <div class="ao-card soft">
          <p class="mb-0"><strong>What happens next</strong></p>
          <ul class="small mb-0"><li>A secure Digio window opens on this page</li><li>Allow camera, microphone and location when asked</li>
            <li>Take a selfie and read the code shown on screen</li></ul>
          <p class="small muted mb-0">Attempt {{ c.attemptNo }} of {{ c.maxAttempts }}</p>
        </div>
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="startHosted()" [disabled]="busy()"><ao-icon name="camera" [size]="18" /> Start video verification</button></div>
        @if (busy()) { <p role="status" class="center"><span class="spinner" aria-hidden="true"></span> {{ busyText() }}</p> }
      } @else {
        <div class="ao-card soft center">
          <p class="small muted mb-0">Read this code aloud while recording</p>
          <p class="code mono" [attr.aria-label]="'Read-out code ' + c.readCode.split('').join(' ')">{{ c.readCode }}</p>
          <p class="small muted mb-0">Attempt {{ c.attemptNo }} of {{ c.maxAttempts }}</p>
        </div>
        <ao-camera-capture (captured)="submit($event)" />
        @if (busy()) { <p role="status" class="center"><span class="spinner" aria-hidden="true"></span> Checking liveness and face match…</p> }
      } } @else { <div class="skeleton" style="height:240px"></div> } }
      @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
    </section>`,
    styles: [`.code { font-size: 2.25rem; font-weight: 700; letter-spacing: .3em; margin: 4px 0; color: var(--ao-brand); }`]
})
export class SelfieStepComponent implements OnInit {
  private reportOutcome(outcome: string): void {
    if (outcome === 'LIVENESS_FAILED' || outcome === 'FACE_MISMATCH') this.assistSvc.report(outcome);
  }

  private readonly assistSvc = inject(AssistService);
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  /** '/invitee' for invitees; defaults to the applicant's application base. */
  @Input() apiPrefix?: string;
  @Input() onDone?: () => void;
  @ViewChild(CameraCaptureComponent) camera?: CameraCaptureComponent;
  readonly challenge = signal<SelfieChallenge | null>(null);
  readonly result = signal<SelfieResult | null>(null);
  readonly busy = signal(false);
  readonly busyText = signal('');
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);

  private prefix(): string {
    return this.apiPrefix ?? this.store.base();
  }

  /** Back on a completed selfie step: show it as done instead of starting a new attempt. */
  readonly alreadyDone = signal(false);

  ngOnInit(): void {
    if (!this.apiPrefix && this.store.journey()?.steps.some(s => s.code === 'SELFIE_IPV' && s.status === 'COMPLETED')) {
      this.alreadyDone.set(true);
      return;
    }
    this.newChallenge();
  }

  newChallenge(): void {
    this.api.post<SelfieChallenge>(`${this.prefix()}/selfie/challenge`).subscribe({
      next: c => this.challenge.set(c), error: e => this.error.set(apiError(e).message),
    });
  }

  submit(blob: Blob): void {
    const form = new FormData();
    form.append('image', blob, 'selfie.jpg');
    this.busy.set(true);
    this.error.set(null);
    this.api.upload<SelfieResult>(`${this.prefix()}/selfie`, form).subscribe({
      next: ev => { if ('body' in ev && ev.body) { this.result.set(ev.body); this.reportOutcome(ev.body.outcome); this.busy.set(false); } },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  /** Hosted IPV: create the Digio request, run it in the Digio window, then ask the server for the verified result. */
  startHosted(): void {
    this.busy.set(true);
    this.busyText.set('Opening secure verification window…');
    this.error.set(null);
    this.pending.set(false);
    this.api.post<HostedIpvStart>(`${this.prefix()}/selfie/hosted/start`).subscribe({
      next: async s => {
        try {
          this.busyText.set('Complete the steps in the Digio window…');
          const r = await runDigio(s);
          if (!r.ok) {
            // Closed or failed in the Digio window: nothing to read back yet, offer to start again.
            this.error.set(r.message || 'Verification was not completed');
            this.busy.set(false);
            return;
          }
        } catch (e) {
          this.error.set((e as Error).message);
          this.busy.set(false);
          return;
        }
        this.checkHosted();
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  checkHosted(): void {
    this.busy.set(true);
    this.busyText.set('Checking the verification result…');
    this.api.post<SelfieResult>(`${this.prefix()}/selfie/hosted/complete`).subscribe({
      next: r => {
        this.busy.set(false);
        if (r.outcome === 'PENDING') { this.pending.set(true); return; }
        this.pending.set(false);
        this.result.set(r);
        this.reportOutcome(r.outcome);
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  retry(): void {
    this.result.set(null);
    this.pending.set(false);
    this.newChallenge();
  }

  done(): void {
    if (this.onDone) this.onDone();
    else this.store.advance();
  }
}
