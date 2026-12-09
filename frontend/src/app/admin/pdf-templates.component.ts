import { HttpEventType } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

export interface TemplateRow { id: string; docType: string; versionNo: number; name: string; status: string; fileName: string; pageCount: number;
  fieldCount: number; createdBy: string; createdAt: string; submittedBy?: string; submittedAt?: string; submitNote?: string; decidedBy?: string;
  decidedAt?: string; decisionNote?: string; publishedAt?: string; retiredAt?: string; }

interface Dashboard {
  required: boolean; ready: boolean; missing: string[];
  live: { docType: string; label: string; id: string; versionNo: number; name: string; publishedAt?: string; pageCount: number; fieldCount: number;
    signatureBoxes: number; attachments: number }[];
  templateCounts: Record<string, Record<string, number>>;
  forms: { docType: string; label: string; generated: number; pending: number; inProgress: number; signed: number; superseded: number }[];
  byVersion: { docType: string; versionNo: number; forms: number }[];
  kra: { sent: number; failed: number; sentLast30Days: number; signedNotSent: number };
  attention: { kind: string; appNo: string; applicationId: string; holder?: number; detail?: string; at?: string }[];
}

export const DOC_LABEL: Record<string, string> = { AOF: 'Account Opening Form', KRA_KYC: 'KRA KYC Form' };

/** PDF templates: per form, the versions (draft, waiting for approval, published, retired), upload and the four-eyes actions. */
@Component({
  selector: 'ao-pdf-templates',
  imports: [FormsModule, RouterLink, IndianDateTimePipe],
  styles: [`.dash { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; }
    .tile { display: flex; flex-direction: column; gap: 6px; } .big { font-size: 1.8rem; font-weight: 700; line-height: 1.1; }`],
  template: `
  <h1 class="mb-0">PDF templates</h1>
  <p class="muted">The blank forms customers sign: the <strong>Account Opening Form</strong> and the <strong>KRA KYC Form</strong>. Upload a blank PDF,
    place the journey fields and the signature boxes on it, preview it with sample data, then submit it. It goes live when a <strong>second admin</strong>
    approves it. Customers can sign only when both forms have a published version.</p>

  <div class="ao-row wrap mt-8">
    @for (d of docTypes; track d) {
      <span [class]="'chip ' + (published(d) ? 'success' : 'error')">{{ label(d) }}: {{ published(d) ? 'v' + published(d)!.versionNo + ' published' : 'no published version' }}</span>
    }
  </div>

  @if (dash(); as db) {
    @if (db.required && !db.ready) {
      <div class="ao-alert error mt-8" role="alert"><span class="icon" aria-hidden="true">!</span>
        <span>Customers cannot create or sign their forms: no published {{ missingLabel(db.missing) }}. Publish it (a second admin approves) to open signing.</span></div>
    }
    <section class="dash mt-16" aria-label="PDF forms overview">
      @for (f of db.forms; track f.docType) {
        <div class="ao-card tile"><h2 class="h mb-0" style="font-size:.9rem">{{ f.label }}s</h2>
          <p class="big mb-0">{{ f.generated }}</p><p class="small muted mb-0">current forms generated</p>
          <p class="small mb-0"><span class="chip success">{{ f.signed }} signed</span> <span class="chip info">{{ f.inProgress }} signing</span>
            <span class="chip outline">{{ f.pending }} to sign</span></p>
          @if (f.superseded) { <p class="small muted mb-0">{{ f.superseded }} earlier versions superseded (kept)</p> }
        </div>
      }
      <div class="ao-card tile"><h2 class="h mb-0" style="font-size:.9rem">KRA KYC forms on CVL's SFTP</h2>
        <p class="big mb-0">{{ db.kra.sent }}</p><p class="small muted mb-0">sent ({{ db.kra.sentLast30Days }} in the last 30 days)</p>
        <p class="small mb-0">@if (db.kra.failed) { <span class="chip error">{{ db.kra.failed }} failed attempts</span> }
          <span class="chip outline">{{ db.kra.signedNotSent }} signed, not sent yet</span></p>
        <p class="small muted mb-0">Sent after maker / checker approval. <a routerLink="/admin/kra-submissions">KRA submissions</a></p>
      </div>
      <div class="ao-card tile"><h2 class="h mb-0" style="font-size:.9rem">Live templates</h2>
        @for (l of db.live; track l.id) {
          <p class="small mb-0"><a [routerLink]="['/admin/pdf-templates', l.id]">{{ l.label }} v{{ l.versionNo }}</a> · {{ l.pageCount }} pages, {{ l.fieldCount }} fields,
            {{ l.signatureBoxes }} signature boxes, {{ l.attachments }} attachments</p>
        } @empty { <p class="small muted mb-0">None published.</p> }
        @if (pendingCount(db); as n) { <p class="small mb-0"><span class="chip warning">{{ n }} waiting for approval</span></p> }
        @if (db.byVersion.length) {
          <p class="small muted mb-0">In use: @for (v of db.byVersion; track v.docType + v.versionNo; let last = $last) { {{ short(v.docType) }} v{{ v.versionNo }} ({{ v.forms }})@if (!last) {, } }</p>
        }
      </div>
    </section>
    @if (db.attention.length) {
      <h2 class="h mt-16" style="font-size:1rem">Needs attention</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Needs attention">
        <table class="ao-table small"><thead><tr><th scope="col">What</th><th scope="col">Application</th><th scope="col">Holder</th><th scope="col">Detail</th><th scope="col">Since</th></tr></thead>
          <tbody>@for (a of db.attention; track $index) {
            <tr><td><span [class]="'chip ' + (a.kind === 'SFTP_FAILED' ? 'error' : 'warning')">{{ kindLabel(a.kind) }}</span></td>
              <td class="mono">{{ a.appNo }}</td><td>{{ a.holder ?? '—' }}</td><td>{{ a.detail }}</td><td>{{ a.at | inDateTime }}</td></tr>
          }</tbody></table>
      </div>
    }
  }

  @if (canManage()) {
    <details class="ao-card mt-16" [open]="rows().length === 0"><summary><strong>Upload a blank PDF</strong></summary>
      <form class="ao-row wrap mt-8" style="align-items:flex-end" (ngSubmit)="uploadFile()">
        <div class="ao-field"><label for="dt">Form</label><select id="dt" class="ao-input" name="dt" [(ngModel)]="upDoc">
          @for (d of docTypes; track d) { <option [value]="d">{{ label(d) }}</option> }</select></div>
        <div class="ao-field"><label for="nm">Name</label><input id="nm" class="ao-input" name="nm" [(ngModel)]="upName" placeholder="e.g. AOF 2026 edition" /></div>
        <div class="ao-field"><label for="fl">PDF file (up to 30 MB)</label><input id="fl" type="file" accept="application/pdf" class="ao-input" (change)="pick($event)" /></div>
        <button class="ao-btn sm" type="submit" [disabled]="busy() || !upFile || upName.trim().length < 3">Upload as draft</button>
      </form>
      <p class="small muted mb-0">Pages must be upright (landscape pages are fine). Each upload is a new version; published versions never change.</p>
    </details>
  }

  @for (d of docTypes; track d) {
    <h2 class="h mt-24">{{ label(d) }}</h2>
    <div class="table-wrap" tabindex="0" role="region" [attr.aria-label]="label(d) + ' versions'">
      <table class="ao-table small"><thead><tr><th scope="col">Version</th><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Pages / fields</th>
        <th scope="col">History</th><th scope="col"></th></tr></thead>
        <tbody>@for (r of rowsOf(d); track r.id) {
          <tr>
            <td><strong>v{{ r.versionNo }}</strong></td>
            <td>{{ r.name }}<br /><span class="muted mono">{{ r.fileName }}</span></td>
            <td><span [class]="'chip ' + chip(r.status)">{{ statusLabel(r.status) }}</span></td>
            <td>{{ r.pageCount }} pages · {{ r.fieldCount }} fields</td>
            <td class="small">Uploaded {{ r.createdAt | inDateTime }} by {{ r.createdBy }}
              @if (r.submittedAt) { <br />Submitted by {{ r.submittedBy }}@if (r.submitNote) { : {{ r.submitNote }} } }
              @if (r.decidedAt) { <br />{{ r.status === 'DRAFT' ? 'Rejected' : 'Decided' }} by {{ r.decidedBy }}@if (r.decisionNote) { : {{ r.decisionNote }} } }
              @if (r.publishedAt) { <br />Published {{ r.publishedAt | inDateTime }} }
              @if (r.retiredAt) { <br />Retired {{ r.retiredAt | inDateTime }} }</td>
            <td><div class="ao-row wrap">
              <a class="ao-btn ghost sm" [routerLink]="['/admin/pdf-templates', r.id]">{{ r.status === 'DRAFT' && canManage() ? 'Design' : 'View' }}</a>
              <button class="ao-btn ghost sm" type="button" (click)="preview(r)">Preview</button>
              @if (canManage() && r.status === 'DRAFT') {
                <button class="ao-btn sm" type="button" (click)="submit(r)" [disabled]="busy()">Submit</button>
                <button class="ao-btn ghost sm" type="button" (click)="remove(r)" [disabled]="busy()">Delete</button>
              }
              @if (canManage() && r.status !== 'DRAFT') { <button class="ao-btn ghost sm" type="button" (click)="copy(r)" [disabled]="busy()">New draft from this</button> }
              @if (canPublish() && r.status === 'PENDING_APPROVAL') {
                <button class="ao-btn sm" type="button" (click)="decide(r, 'APPROVE')" [disabled]="busy()">Approve &amp; publish</button>
                <button class="ao-btn ghost sm" type="button" (click)="decide(r, 'REJECT')" [disabled]="busy()">Reject</button>
              }
              @if (canPublish() && r.status === 'PUBLISHED') { <button class="ao-btn ghost sm" type="button" (click)="retire(r)" [disabled]="busy()">Retire</button> }
            </div></td></tr>
        } @empty { <tr><td colspan="6" class="muted">No version yet.</td></tr> }</tbody></table></div>
  }`,
})
export class PdfTemplatesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly docTypes = ['AOF', 'KRA_KYC'];
  readonly rows = signal<TemplateRow[]>([]);
  readonly busy = signal(false);
  readonly publishedMap = computed(() => Object.fromEntries(this.rows().filter(r => r.status === 'PUBLISHED').map(r => [r.docType, r])) as Record<string, TemplateRow>);
  upDoc = 'AOF';
  upName = '';
  upFile: File | null = null;

  canManage(): boolean { return this.session.hasPermission('PDF_TEMPLATE_MANAGE'); }
  canPublish(): boolean { return this.session.hasPermission('PDF_TEMPLATE_PUBLISH'); }
  label(d: string): string { return DOC_LABEL[d] ?? d; }
  rowsOf(d: string): TemplateRow[] { return this.rows().filter(r => r.docType === d); }
  published(d: string): TemplateRow | undefined { return this.publishedMap()[d]; }
  statusLabel(s: string): string { return ({ DRAFT: 'Draft', PENDING_APPROVAL: 'Waiting for approval', PUBLISHED: 'Published', RETIRED: 'Retired' } as Record<string, string>)[s] ?? s; }
  chip(s: string): string { return s === 'PUBLISHED' ? 'success' : s === 'PENDING_APPROVAL' ? 'warning' : s === 'DRAFT' ? 'info' : 'outline'; }

  readonly dash = signal<Dashboard | null>(null);

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.get<TemplateRow[]>('/admin/pdf-templates').subscribe({ next: r => this.rows.set(r), error: e => this.toast.error(apiError(e).message) });
    this.api.get<Dashboard>('/admin/pdf-templates/dashboard').subscribe({ next: d => this.dash.set(d), error: e => this.toast.error(apiError(e).message) });
  }

  missingLabel(m: string[]): string { return m.map(x => DOC_LABEL[x] ?? x).join(' or ') + ' template'; }
  pendingCount(d: Dashboard): number { return Object.values(d.templateCounts).reduce((n, c) => n + (c['PENDING_APPROVAL'] ?? 0), 0); }
  short(t: string): string { return t === 'KRA_KYC' ? 'KYC' : t; }
  kindLabel(k: string): string {
    return ({ SFTP_FAILED: 'SFTP failed', SIGNING_STALLED: 'Signing not finished', KYC_NOT_SENT: 'KYC form not sent' } as Record<string, string>)[k] ?? k;
  }

  pick(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] ?? null;
    if (f && f.type && f.type !== 'application/pdf') { this.toast.error('Choose a PDF file'); this.upFile = null; return; }
    this.upFile = f;
  }

  uploadFile(): void {
    if (!this.upFile) return;
    const form = new FormData();
    form.append('docType', this.upDoc);
    form.append('name', this.upName.trim());
    form.append('file', this.upFile);
    this.busy.set(true);
    this.api.upload<TemplateRow>('/admin/pdf-templates', form).subscribe({
      next: ev => {
        if (ev.type === HttpEventType.Response) {
          this.busy.set(false);
          this.toast.show(`Uploaded as draft v${ev.body?.versionNo}: open Design to place the fields`);
          this.upName = '';
          this.upFile = null;
          this.load();
        }
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  preview(r: TemplateRow): void {
    this.api.blob(`/admin/pdf-templates/${r.id}/preview`).subscribe({
      next: b => openBlob(b, `${r.docType}-v${r.versionNo}-preview.pdf`), error: e => this.toast.error(apiError(e).message),
    });
  }

  private act(obs: ReturnType<ApiService['post']>, ok: string): void {
    this.busy.set(true);
    obs.subscribe({
      next: () => { this.busy.set(false); this.toast.show(ok); this.load(); },
      error: e => {
        this.busy.set(false);
        const err = apiError(e) as { message: string; details?: { problems?: string[] } };
        this.toast.error(err.details?.problems?.length ? `${err.message}: ${err.details.problems.slice(0, 3).join('; ')}` : err.message);
      },
    });
  }

  submit(r: TemplateRow): void {
    const note = prompt(`Submit ${this.label(r.docType)} v${r.versionNo} for approval. Note for the approver:`, '');
    if (note === null) return;
    this.act(this.api.post(`/admin/pdf-templates/${r.id}/submit`, { note }), 'Submitted: a second admin must approve it');
  }

  decide(r: TemplateRow, decision: 'APPROVE' | 'REJECT'): void {
    const note = prompt(decision === 'APPROVE' ? `Publish ${this.label(r.docType)} v${r.versionNo}? It replaces the published version for new applications. Note:`
      : 'Why is it rejected?', '');
    if (note === null) return;
    this.act(this.api.post(`/admin/pdf-templates/${r.id}/decision`, { decision, note }), decision === 'APPROVE' ? 'Published' : 'Rejected: back to draft');
  }

  retire(r: TemplateRow): void {
    const note = prompt(`Retire ${this.label(r.docType)} v${r.versionNo}? Without a published version customers cannot sign. Reason:`, '');
    if (note === null) return;
    this.act(this.api.post(`/admin/pdf-templates/${r.id}/retire`, { note }), 'Retired');
  }

  copy(r: TemplateRow): void {
    this.act(this.api.post(`/admin/pdf-templates/${r.id}/copy-to-draft`, {}), 'New draft created');
  }

  remove(r: TemplateRow): void {
    if (!confirm(`Delete draft v${r.versionNo}?`)) return;
    this.busy.set(true);
    this.api.delete(`/admin/pdf-templates/${r.id}`).subscribe({
      next: () => { this.busy.set(false); this.toast.show('Draft deleted'); this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }
}
