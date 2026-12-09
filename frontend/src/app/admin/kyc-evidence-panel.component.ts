import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { AdminDocument, EvidencePanel, EvidenceReviewView, KycEvidenceView } from '../core/models';
import { IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';

const RESULTS = [
  { value: 'VERIFIED', label: '✓ Verified' },
  { value: 'NOT_VERIFIED', label: '✕ Not verified' },
  { value: 'UNABLE_TO_VERIFY', label: '? Unable to verify' },
];

/**
 * Video KYC evidence of one application (maker / checker screen and Applicant 360): vendor ids and statuses,
 * per-source verification, Aadhaar data (masked), selfie, video frame, the recording played from a private
 * download, OTP issued vs spoken (reviewer verdict), geo-tag, Aadhaar XML download (sensitive permission) and the
 * history of every reviewer verdict. Files are fetched as blobs; nothing is cached.
 */
@Component({
  selector: 'ao-kyc-evidence',
  imports: [FormsModule, LabelPipe, IndianDateTimePipe],
  template: `
  @if (panel(); as p) {
    @if (p.forms.length) {
      <section class="ao-card ao-stack tight" aria-label="Signing PDF">
        <h2 class="h mb-0">Consolidated form for e-Sign</h2>
        <table class="ao-table small"><thead><tr><th scope="col">Version</th><th scope="col">Reference</th><th scope="col">Hash sent for signing</th><th scope="col">Hash after signing</th><th scope="col"></th></tr></thead>
          <tbody>@for (f of p.forms; track f.version) {
            <tr><td>v{{ f.version }}<br /><span class="muted">{{ f.pages }} pages · {{ f.createdAt | inDateTime }}</span></td>
              <td class="mono">{{ f.referenceId }}</td>
              <td class="mono hash" [title]="f.aofSha256 || ''">{{ f.aofSha256 ? f.aofSha256.substring(0, 16) + '…' : '—' }}</td>
              <td class="mono hash" [title]="f.signedSha256 || ''">@if (f.signedSha256) { {{ f.signedSha256.substring(0, 16) }}… <br /><span class="muted">{{ f.signedAt | inDateTime }}</span> } @else { <span class="muted">not signed</span> }</td>
              <td>@if ($first && f.aofDocumentId) { <button class="ao-btn ghost sm" (click)="download(f.aofDocumentId, f.referenceId + '.pdf')">Unsigned</button> }
                @for (sd of f.signedDocumentIds; track sd) { <button class="ao-btn ghost sm" (click)="download(sd, 'signed-' + f.referenceId + '.pdf')">Signed</button> }</td></tr>
          }</tbody></table>
      </section>
    }
    @for (e of p.items; track e.id) {
      <section class="ao-card ao-stack tight" [attr.aria-label]="'Video KYC evidence ' + e.requestId">
        <div class="ao-row between wrap">
          <h2 class="h mb-0">{{ e.purpose === 'KYC' ? 'Aadhaar KYC + Video KYC' : 'Video IPV' }} · {{ e.provider }}</h2>
          <span [class]="'chip ' + (e.mediaStatus === 'COMPLETE' ? 'success' : e.mediaStatus === 'FAILED' ? 'error' : 'warning')">Files {{ e.mediaStatus | label }}</span>
        </div>
        <dl class="ao-dl small">
          <dt>Request ID</dt><dd class="mono">{{ e.requestId }}</dd>
          @if (e.transactionId) { <dt>Transaction / reference</dt><dd class="mono">{{ e.transactionId }}@if (e.referenceId && e.referenceId !== e.transactionId) { · {{ e.referenceId }} }</dd> }
          <dt>Workflow</dt><dd>{{ e.workflowName || '—' }} · status <strong>{{ (e.requestStatus || '—') | label }}</strong></dd>
          @if (e.completedAt) { <dt>Completed</dt><dd>{{ e.completedAt | inDateTime }}</dd> }
        </dl>
        @if (e.mediaStatus !== 'COMPLETE') {
          <div class="ao-alert warning"><span class="icon">!</span><span>Some files are not stored yet ({{ e.mediaAttempts }} attempt(s)). {{ e.mediaError }}
            @if (canReview) { <button class="ao-btn ghost sm" (click)="refresh(e)" [disabled]="busy()">Download again</button> }</span></div>
        }

        <table class="ao-table small"><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Detail</th></tr></thead>
          <tbody>@for (s of e.sources; track s.source) {
            <tr><td>{{ s.source }}</td><td><span [class]="'chip ' + chip(s.status)">{{ s.status | label }}</span></td><td>{{ s.detail || '—' }}</td></tr>
          }</tbody></table>

        <div class="grid">
          <div>
            <h3 class="sub">Aadhaar (DigiLocker)</h3>
            <dl class="ao-dl small">
              <dt>Aadhaar</dt><dd class="mono">{{ e.aadhaarMasked || '—' }}</dd>
              <dt>Name</dt><dd>{{ e.aadhaarName || '—' }}</dd>
              <dt>Date of birth</dt><dd>{{ e.aadhaarDob || '—' }}</dd>
              <dt>Gender</dt><dd>{{ e.aadhaarGender || '—' }}</dd>
              @if (e.aadhaarAddress) { <dt>Address</dt><dd>{{ e.aadhaarAddress }}</dd> }
              <dt>PAN (DigiLocker)</dt><dd class="mono">{{ e.pan || '—' }} @if (e.panName) { · {{ e.panName }} }</dd>
            </dl>
          </div>
          <div class="thumbs">
            @if (e.files.aadhaarPhoto) { <figure><img [src]="img(e.files.aadhaarPhoto)" alt="Aadhaar photo" /><figcaption>Aadhaar photo</figcaption></figure> }
            @if (e.files.selfie) { <figure><img [src]="img(e.files.selfie)" alt="Selfie" /><figcaption>Selfie · {{ (e.faceMatchResult || '—') | label }} @if (e.faceMatchConfidence != null) { {{ e.faceMatchConfidence }}% }</figcaption></figure> }
            @if (e.files.videoFrame) { <figure><img [src]="img(e.files.videoFrame)" alt="Video frame" /><figcaption>Video frame</figcaption></figure> }
          </div>
        </div>

        <div>
          <h3 class="sub">Video recording</h3>
          @if (e.files.video) {
            @if (videoUrl()[e.id]; as v) { <video [src]="v" controls class="video" aria-label="Video KYC recording"></video> }
            @else { <button class="ao-btn ghost sm" (click)="play(e)" [disabled]="busy()">▶ Play recording</button> }
            <button class="ao-btn ghost sm" (click)="download(e.files.video, 'VKYC_VIDEO')">Download video</button>
          } @else { <p class="small muted mb-0">No recording stored{{ e.videoStatus ? ' · vendor status ' + e.videoStatus : '' }}.</p> }
          <dl class="ao-dl small mt-8">
            <dt>Method</dt><dd>{{ e.videoMethod || '—' }}</dd>
            <dt>OTP shown to customer</dt><dd class="mono otp">{{ e.videoOtp || '—' }} @if (!p.sensitive && e.videoOtp) { <span class="muted">(needs KYC sensitive view)</span> }</dd>
            <dt>Face in video</dt><dd>{{ (e.videoFaceMatch || '—') | label }}</dd>
            @if (e.geoLatitude != null) { <dt>Geo-tag</dt><dd>{{ e.geoLatitude }}, {{ e.geoLongitude }} @if (e.geoAddress) { <br />{{ e.geoAddress }} }</dd> }
          </dl>
        </div>

        @if (e.videoOtp) {
          <form class="ao-card inset ao-stack tight" (ngSubmit)="reviewOtp(e)" [attr.aria-label]="'OTP verification ' + e.requestId">
            <strong>OTP check — does the code spoken in the video match the OTP shown?</strong>
            @if (e.otpReviewResult) { <p class="small mb-0">Current: <span [class]="'chip ' + chip(e.otpReviewResult)">{{ e.otpReviewResult | label }}</span> by {{ e.otpReviewedBy }} · {{ e.otpReviewedAt | inDateTime }} @if (e.otpReviewRemarks) { · “{{ e.otpReviewRemarks }}” }</p> }
            @if (canReview) {
              <div class="ao-segmented">@for (r of results; track r.value) {
                <label><input type="radio" [name]="'otp-' + e.id" [value]="r.value" [(ngModel)]="otpResult[e.id]" /><span>{{ r.label }}</span></label> }</div>
              <textarea class="ao-textarea" [name]="'otprem-' + e.id" [(ngModel)]="otpRemarks[e.id]" maxlength="500" placeholder="Remarks (required unless Verified)" aria-label="OTP check remarks"></textarea>
              <button class="ao-btn sm" type="submit" [disabled]="!otpResult[e.id] || busy()">Save OTP check</button>
            }
            @if (p.otpCheckRequired) { <p class="small muted mb-0">The maker must mark this Verified before the application can be marked verified.</p> }
          </form>
        }

        <div class="ao-row wrap" style="gap:8px">
          @if (e.files.aadhaarXml) { <button class="ao-btn ghost sm" (click)="download(e.files.aadhaarXml, 'AADHAAR_XML')">Download Aadhaar XML (audited)</button> }
          @else { <span class="small muted">Aadhaar XML: not provided by the vendor for this template.</span> }
          @if (e.files.panImage) { <button class="ao-btn ghost sm" (click)="download(e.files.panImage, 'KYC_PAN_IMAGE')">PAN image</button> }
        </div>
        @if (e.unavailableItems) { <p class="small muted mb-0">Not returned by the vendor: {{ e.unavailableItems }}</p> }
      </section>
    } @empty { <p class="small muted">No Video KYC evidence for this application.</p> }

    @if (documents?.length && canReview) {
      <section class="ao-card ao-stack tight" aria-label="Document verification">
        <h2 class="h mb-0">Document verification</h2>
        <ul class="plain">@for (d of documents; track d.id) {
          <li class="ao-stack tight">
            <div class="ao-row between"><span>{{ d.docType | label }} <span [class]="'chip ' + chip(d.status)">{{ d.status | label }}</span></span>
              <button class="ao-btn ghost sm" type="button" (click)="docOpen = docOpen === d.id ? null : d.id">{{ docOpen === d.id ? 'Close' : 'Verify' }}</button></div>
            @if (docOpen === d.id) {
              <form class="ao-stack tight" (ngSubmit)="reviewDoc(d)">
                <div class="ao-segmented">@for (r of results; track r.value) {
                  <label><input type="radio" [name]="'doc-' + d.id" [value]="r.value" [(ngModel)]="docResult[d.id]" /><span>{{ r.label }}</span></label> }</div>
                <textarea class="ao-textarea" [name]="'docrem-' + d.id" [(ngModel)]="docRemarks[d.id]" maxlength="300" placeholder="Remarks (required unless Verified)" aria-label="Document remarks"></textarea>
                <button class="ao-btn sm" type="submit" [disabled]="!docResult[d.id] || busy()">Save</button>
              </form>
            }
          </li> }</ul>
      </section>
    }

    @if (p.reviews.length) {
      <section class="ao-card" aria-label="Verification history">
        <h2 class="h">Verification history</h2>
        <table class="ao-table small"><thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">Reviewer</th><th scope="col">Result</th><th scope="col">Remarks</th></tr></thead>
          <tbody>@for (r of p.reviews; track $index) {
            <tr><td>{{ r.at | inDateTime }}</td><td>{{ r.subjectLabel | label }}</td><td>{{ r.reviewerName }}<br /><span class="muted">{{ r.reviewerRole }}</span></td>
              <td>@if (r.previousResult) { <span class="muted">{{ r.previousResult | label }} →</span> } <span [class]="'chip ' + chip(r.result)">{{ r.result | label }}</span></td><td>{{ r.remarks || '—' }}</td></tr>
          }</tbody></table>
      </section>
    }
    @if (error()) { <p class="ao-error-text" role="alert">{{ error() }}</p> }
  }`,
  styles: [`.h { font-size: 1rem; } .sub { font-size: .875rem; margin: 4px 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
    .thumbs { display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-start; }
    figure { margin: 0; width: 120px; } figure img { width: 120px; height: 120px; object-fit: cover; border-radius: 8px; border: 1px solid var(--ao-line); background: #f4f4f5; }
    figcaption { font-size: .75rem; color: var(--ao-muted); margin-top: 2px; }
    .video { width: 100%; max-height: 360px; border-radius: 8px; background: #000; display: block; margin-bottom: 6px; }
    .hash { word-break: break-all; } .otp { font-size: 1.05rem; letter-spacing: .12em; } .inset { background: var(--ao-surface-2, #f8fafc); }
    .plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; } .wrap { flex-wrap: wrap; }`],
})
export class KycEvidencePanelComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  /** Public id of the application. */
  @Input({ required: true }) appId = '';
  /** Maker / checker may record verdicts. */
  @Input() canReview = false;
  /** Documents of the application, for per-document verdicts. */
  @Input() documents: AdminDocument[] | null = null;
  /** Emitted after a verdict was saved (parent may reload its document list). */
  @Output() changed = new EventEmitter<void>();

  readonly results = RESULTS;
  readonly panel = signal<EvidencePanel | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly videoUrl = signal<Record<string, string>>({});
  private readonly images = signal<Record<string, string>>({});
  private readonly loading = new Set<string>();
  otpResult: Record<string, string> = {};
  otpRemarks: Record<string, string> = {};
  docResult: Record<string, string> = {};
  docRemarks: Record<string, string> = {};
  docOpen: string | null = null;

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    Object.values(this.images()).forEach(u => URL.revokeObjectURL(u));
    Object.values(this.videoUrl()).forEach(u => URL.revokeObjectURL(u));
  }

  load(): void {
    this.api.get<EvidencePanel>(`/admin/applications/${this.appId}/kyc-evidence`).subscribe({
      next: p => this.panel.set(p), error: e => this.error.set(apiError(e).message),
    });
  }

  private url(docId: string, download = false): string {
    return `/admin/applications/${this.appId}/documents/${docId}/content` + (download ? '?download=true' : '');
  }

  /** Object URL of an image document, fetched once. */
  img(docId: string): string {
    const known = this.images()[docId];
    if (known) return known;
    if (!this.loading.has(docId)) {
      this.loading.add(docId);
      this.api.blob(this.url(docId)).subscribe({
        next: b => this.images.update(m => ({ ...m, [docId]: URL.createObjectURL(b) })),
        error: () => undefined,
      });
    }
    return '';
  }

  play(e: KycEvidenceView): void {
    this.busy.set(true);
    this.api.blob(this.url(e.files.video!)).subscribe({
      next: b => { this.videoUrl.update(m => ({ ...m, [e.id]: URL.createObjectURL(b) })); this.busy.set(false); },
      error: err => { this.error.set(apiError(err).message); this.busy.set(false); },
    });
  }

  download(docId: string, name: string): void {
    this.api.blob(this.url(docId, true)).subscribe({
      next: b => openBlob(b, name, true), error: err => this.toast.error(apiError(err).message),
    });
  }

  refresh(e: KycEvidenceView): void {
    this.busy.set(true);
    this.api.post<EvidencePanel>(`/admin/applications/${this.appId}/kyc-evidence/${e.id}/refresh`).subscribe({
      next: p => { this.panel.set(p); this.busy.set(false); },
      error: err => { this.error.set(apiError(err).message); this.busy.set(false); },
    });
  }

  reviewOtp(e: KycEvidenceView): void {
    this.save(`/admin/applications/${this.appId}/kyc-evidence/${e.id}/otp-review`, this.otpResult[e.id], this.otpRemarks[e.id], 'OTP check saved');
  }

  reviewDoc(d: AdminDocument): void {
    this.save(`/admin/applications/${this.appId}/documents/${d.id}/review`, this.docResult[d.id], this.docRemarks[d.id], 'Document verdict saved',
      () => { d.status = this.docResult[d.id]; this.docOpen = null; });
  }

  private save(path: string, result: string, remarks: string | undefined, done: string, after?: () => void): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<EvidenceReviewView>(path, { result, remarks: remarks || null }).subscribe({
      next: () => { this.toast.show(done); this.busy.set(false); after?.(); this.load(); this.changed.emit(); },
      error: err => { this.error.set(apiError(err).message); this.busy.set(false); },
    });
  }

  chip(s: string | null | undefined): string {
    const v = (s || '').toUpperCase();
    if (['VERIFIED', 'PASS', 'MATCHED', 'RECORDED', 'CAPTURED', 'STORED', 'FETCHED', 'APPROVED', 'COMPLETED', 'SUCCESS'].includes(v)) return 'success';
    if (['NOT_VERIFIED', 'FAIL', 'FAILED', 'NOT_MATCHED', 'REJECTED'].includes(v)) return 'error';
    return 'warning';
  }
}
