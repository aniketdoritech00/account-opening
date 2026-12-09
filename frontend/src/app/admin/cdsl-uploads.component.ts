import { TitleCasePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { Page } from '../core/models';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Row { id: string; fileName: string; sequenceNo: number; mode: string; status: string; acknowledgmentId?: string; accounts: number;
  accepted: number; rejected: number; uploadAttempts: number; statusChecks: number; createdAt: string; uploadedAt?: string; completedAt?: string;
  hoursWaiting?: number; pendingAlerted: boolean; error?: string; appNo?: string; applicationId?: string; hasResponse: boolean; }
interface Line { recordNo: number; senderRef: string; appNo?: string; applicationId?: string; orderId?: string; orderStatus?: string; status: string;
  boId?: string; errorCode?: string; error?: string; signatureIncluded: boolean; activationConfirmedAt?: string; activationConfirmedBy?: string;
  activationNote?: string; }
interface Detail { file: Row; dpId: string; fileDate: string; fileSha256?: string; catalogueVersion?: string; responseName?: string; lines: Line[];
  actions: string[]; }
interface Overview { counts: Record<string, number>; pendingActivation: number; unprocessedOverAlert: number; alertHours: number; mode: string; }
interface TestResult { ok: boolean; message: string; latencyMs: number; at: string; by: string; }
interface Connection { mode: string; host: string; dpId: string; senderId: string; userIdSet: boolean; passwordSet: boolean; secretKeyValid: boolean;
  signRequests: boolean; setupUploadId: string; bodyPart: string; filePart: string; refererSet: boolean; tokenMinutes: number; missing: string[];
  lastTest?: TestResult; }
interface Pending { orderId: string; appNo?: string; applicationId?: string; boId: string; senderRef: string; fileName?: string; fileId?: string;
  openedAt: string; hoursPending: number; }

/** CDSL BO setup uploads: the files, their accounts, audited downloads, a status check on demand and the "pending for activation" list. */
@Component({
  selector: 'ao-cdsl-uploads',
  imports: [FormsModule, RouterLink, IndianDateTimePipe, TitleCasePipe],
  template: `
  <div class="ao-row between wrap"><h1 class="mb-0">CDSL uploads</h1>
    @if (ov(); as o) { <span [class]="'chip ' + (o.mode === 'PRODUCTION' ? 'success' : 'warning')">Mode: {{ o.mode }}</span> }</div>
  <p class="muted">Each approved CDSL account goes in its own BO setup file, uploaded at once. CDSL answers with an acknowledgment, processes the file
    and returns a response: accepted with the BO ID, or rejected with CDSL's error. Accounts and their timeline are under
    <a routerLink="/admin/depository-orders">Depository orders</a>.</p>

  @if (conn(); as c) {
    <details class="ao-card ao-stack tight mb-16" [open]="c.mode !== 'MOCK' && c.missing.length > 0">
      <summary class="small"><strong>CDSL connection</strong> ·
        @if (c.missing.length) { <span class="chip warning">{{ c.missing.length }} setting(s) missing</span> } @else { <span class="chip success">Configured</span> }
        @if (c.lastTest) { · last login test <span [class]="'chip ' + (c.lastTest.ok ? 'success' : 'error')">{{ c.lastTest.ok ? 'OK' : 'Failed' }}</span> }</summary>
      <dl class="ao-dl small mt-8">
        <dt>Mode</dt><dd>{{ c.mode }}</dd>
        <dt>CDSL host</dt><dd class="mono">{{ c.host || '—' }}</dd>
        <dt>CDSL DP ID</dt><dd class="mono">{{ c.dpId || 'not maintained' }}</dd>
        <dt>API user / sender ID</dt><dd>{{ c.userIdSet ? 'set' : 'missing' }} · <span class="mono">{{ c.senderId || '—' }}</span></dd>
        <dt>Password · secret key</dt><dd>{{ c.passwordSet ? 'set' : 'missing' }} · {{ c.secretKeyValid ? 'set' : 'missing or wrong length' }}</dd>
        <dt>Upload ID · parts</dt><dd class="mono">{{ c.setupUploadId }} · {{ c.bodyPart }} / {{ c.filePart }}</dd>
        <dt>Referer · token</dt><dd>{{ c.refererSet ? 'set' : 'not set' }} · {{ c.tokenMinutes }} min</dd>
        <dt>Digital signature</dt><dd>{{ c.signRequests ? 'on' : 'off' }}</dd>
      </dl>
      @if (c.missing.length) { <div class="ao-alert warning small"><span class="icon" aria-hidden="true">!</span>
        <span>Missing before files can go to CDSL: {{ c.missing.join('; ') }}</span></div> }
      @if (c.lastTest; as t) { <p class="small mb-0">Last test {{ t.at | inDateTime }} by {{ t.by }} ({{ t.latencyMs }} ms): {{ t.message }}</p> }
      <div class="ao-row wrap">
        @if (canManage()) { <button class="ao-btn sm" type="button" (click)="testLogin()" [disabled]="busy()">Test CDSL login</button> }
        @if (canDownload()) {
          <input class="ao-input mono" style="min-width:180px" name="dry" [(ngModel)]="dryAppNo" aria-label="Application number for a dry-run file" placeholder="Application no." />
          <button class="ao-btn ghost sm" type="button" (click)="dryRun()" [disabled]="busy() || !dryAppNo.trim()">Download dry-run file</button>
        }
      </div>
      <p class="small muted mb-0">The login test only logs in (nothing is uploaded). A dry-run file is the ZIP an approved CDSL application would be
        sent with, for CDSL to check during UAT: it is not stored or uploaded, and its reference starts with D.</p>
      @if (dryProblems().length) { <div class="ao-alert error small"><span class="icon" aria-hidden="true">!</span>
        <span>The file cannot be written: <ul class="mb-0">@for (p of dryProblems(); track $index) { <li>{{ p }}</li> }</ul></span></div> }
    </details>
  }

  @if (ov(); as o) {
    <div class="ao-row wrap" role="group" aria-label="Filter by status">
      <button class="ao-btn sm" [class.secondary]="tab() !== 'files' || status !== ''" (click)="show('files', '')">All</button>
      @for (s of statuses; track s) {
        <button class="ao-btn sm" [class.secondary]="tab() !== 'files' || status !== s" (click)="show('files', s)">{{ s | titlecase }} ({{ o.counts[s] || 0 }})</button>
      }
      <button class="ao-btn sm" [class.secondary]="tab() !== 'pending'" (click)="show('pending', '')">Pending for activation ({{ o.pendingActivation }})</button>
      @if (o.unprocessedOverAlert) { <span class="chip error">{{ o.unprocessedOverAlert }} not processed after {{ o.alertHours }} h</span> }
    </div>
  }

  @if (tab() === 'files') {
    <form class="ao-row wrap mt-8" (ngSubmit)="search()" style="align-items:flex-end">
      <div class="ao-field"><label for="q">File name, acknowledgment, reference or application no.</label><input id="q" class="ao-input mono" name="q" [(ngModel)]="q" /></div>
      <div class="ao-field"><label for="fr">From</label><input id="fr" type="date" class="ao-input" name="fr" [(ngModel)]="from" /></div>
      <div class="ao-field"><label for="to">To</label><input id="to" type="date" class="ao-input" name="to" [(ngModel)]="to" /></div>
      <button class="ao-btn sm" type="submit">Search</button>
    </form>

    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="CDSL upload files">
      <table class="ao-table small"><thead><tr><th scope="col">File</th><th scope="col">Application</th><th scope="col">Status</th>
        <th scope="col">Acknowledgment</th><th scope="col">Result</th><th scope="col">Uploaded</th><th scope="col"></th></tr></thead>
        <tbody>@for (r of rows(); track r.id) {
          <tr [class.sel]="detail()?.file?.id === r.id">
            <td class="mono">{{ r.fileName }} @if (r.mode !== 'PRODUCTION') { <span class="chip outline">{{ r.mode }}</span> }</td>
            <td>@if (r.appNo) { <a class="mono" [routerLink]="['/admin/applications', r.applicationId]">{{ r.appNo }}</a> }</td>
            <td><span [class]="'chip ' + chip(r.status)">{{ r.status | titlecase }}</span>
              @if (r.hoursWaiting !== undefined && r.hoursWaiting !== null) { <span class="muted"> · {{ hours(r.hoursWaiting) }}</span> }</td>
            <td class="mono">{{ r.acknowledgmentId || '—' }}</td>
            <td>@if (r.status === 'COMPLETED') { {{ r.accepted }} accepted · {{ r.rejected }} rejected } @else if (r.error) { <span class="err">{{ r.error }}</span> } @else { — }</td>
            <td>{{ (r.uploadedAt || r.createdAt) | inDateTime }}</td>
            <td><button class="ao-btn ghost sm" type="button" (click)="open(r.id)" [attr.aria-label]="'Open file ' + r.fileName">Open</button></td></tr>
        } @empty { <tr><td colspan="7" class="muted">No files.</td></tr> }</tbody></table></div>
    @if (page(); as p) {
      @if (p.totalPages > 1) {
        <div class="ao-row mt-8"><button class="ao-btn ghost sm" [disabled]="p.page === 0" (click)="search(p.page - 1)">Previous</button>
          <span class="small">Page {{ p.page + 1 }} of {{ p.totalPages }} · {{ p.totalItems }} files</span>
          <button class="ao-btn ghost sm" [disabled]="p.page + 1 >= p.totalPages" (click)="search(p.page + 1)">Next</button></div>
      }
    }
  } @else {
    <p class="small mt-8">These BO IDs were opened without a signature image, so CDSL keeps them <strong>pending for activation</strong>. Upload the
      signature in CDAS, then record it here.</p>
    <div class="table-wrap mt-8" tabindex="0" role="region" aria-label="BO IDs pending for activation">
      <table class="ao-table small"><thead><tr><th scope="col">Application</th><th scope="col">BO ID</th><th scope="col">Reference</th>
        <th scope="col">Opened</th><th scope="col">Pending</th><th scope="col">@if (canManage()) { Activated in CDAS }</th></tr></thead>
        <tbody>@for (p of pending(); track p.orderId) {
          <tr>
            <td>@if (p.appNo) { <a class="mono" [routerLink]="['/admin/applications', p.applicationId]">{{ p.appNo }}</a> }</td>
            <td class="mono">{{ p.boId }}</td>
            <td class="mono">{{ p.senderRef }} @if (p.fileId) { <button class="ao-btn ghost sm" type="button" (click)="open(p.fileId!)">File</button> }</td>
            <td>{{ p.openedAt | inDateTime }}</td>
            <td><span [class]="'chip ' + (p.hoursPending >= 48 ? 'error' : p.hoursPending >= 24 ? 'warning' : 'outline')">{{ hours(p.hoursPending) }}</span></td>
            <td>@if (canManage()) {
              <div class="ao-row wrap"><input class="ao-input" style="min-width:200px" [name]="'n' + p.orderId" [(ngModel)]="notes[p.orderId]"
                  [attr.aria-label]="'How and when ' + p.boId + ' was activated'" placeholder="e.g. Signature uploaded in CDAS, 19-11 11:00" />
                <button class="ao-btn sm" type="button" (click)="confirmActivation(p)" [disabled]="busy() || (notes[p.orderId] || '').trim().length < 5">Record</button></div>
            }</td></tr>
        } @empty { <tr><td colspan="6" class="muted">No BO ID is pending for activation.</td></tr> }</tbody></table></div>
  }

  @if (detail(); as d) {
    <section class="ao-card ao-stack tight mt-16" aria-labelledby="fh">
      <div class="ao-row between wrap"><h2 id="fh" class="h mb-0">File <span class="mono">{{ d.file.fileName }}</span></h2>
        <button class="ao-btn ghost sm" type="button" (click)="detail.set(null)">Close</button></div>
      <p class="small mb-0"><span [class]="'chip ' + chip(d.file.status)">{{ d.file.status | titlecase }}</span>
        DP {{ d.dpId }} · {{ d.fileDate }} · sequence {{ d.file.sequenceNo }} · uploaded {{ d.file.uploadAttempts }}× · checked {{ d.file.statusChecks }}×
        @if (d.file.acknowledgmentId) { · acknowledgment <span class="mono">{{ d.file.acknowledgmentId }}</span> }
        @if (d.catalogueVersion) { · UDiFF {{ d.catalogueVersion }} }</p>
      @if (d.fileSha256) { <p class="small muted mb-0">File hash <span class="mono">{{ d.fileSha256 }}</span>
        @if (d.responseName) { · response <span class="mono">{{ d.responseName }}</span> }</p> }
      @if (d.file.error && d.file.status === 'FAILED') { <div class="ao-alert error"><span class="icon" aria-hidden="true">!</span><span>{{ d.file.error }}</span></div> }
      <div class="table-wrap" tabindex="0" role="region" aria-label="Accounts in the file">
        <table class="ao-table small"><thead><tr><th scope="col">Record</th><th scope="col">Reference</th><th scope="col">Application</th>
          <th scope="col">Result</th><th scope="col">BO ID / error</th><th scope="col">Signature</th></tr></thead>
          <tbody>@for (l of d.lines; track l.recordNo) {
            <tr><td>{{ l.recordNo }}</td><td class="mono">{{ l.senderRef }}</td>
              <td>@if (l.appNo) { <a class="mono" [routerLink]="['/admin/applications', l.applicationId]">{{ l.appNo }}</a> }</td>
              <td><span [class]="'chip ' + chip(l.status)">{{ l.status | titlecase }}</span></td>
              <td>@if (l.boId) { <span class="mono">{{ l.boId }}</span> } @else if (l.error || l.errorCode) { <span class="err">{{ l.errorCode }} {{ l.error }}</span> } @else { — }</td>
              <td>@if (l.signatureIncluded) { In the ZIP } @else if (l.activationConfirmedAt) { Activated in CDAS {{ l.activationConfirmedAt | inDateTime }} }
                @else { <span class="chip warning">Not sent</span> }</td></tr>
          }</tbody></table></div>
      <div class="ao-row wrap">
        @if (canManage() && d.actions.includes('CHECK_NOW')) { <button class="ao-btn sm" type="button" (click)="checkNow(d)" [disabled]="busy()">Check status now</button> }
        @if (canDownload() && d.actions.includes('DOWNLOAD_UPLOAD')) { <button class="ao-btn ghost sm" type="button" (click)="download(d, 'upload')">Download uploaded ZIP</button> }
        @if (canDownload() && d.actions.includes('DOWNLOAD_RESPONSE')) { <button class="ao-btn ghost sm" type="button" (click)="download(d, 'response')">Download CDSL response</button> }
      </div>
      @if (canDownload()) { <p class="small muted mb-0">The files hold customer data. Every download is recorded in the audit log.</p> }
    </section>
  }`,
  styles: [`.err { max-width: 320px; } tr.sel td { background: var(--ao-brand-soft); }`],
})
export class CdslUploadsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly statuses = ['UPLOADED', 'COMPLETED', 'UNKNOWN', 'FAILED', 'SENT', 'PREPARED'];
  readonly ov = signal<Overview | null>(null);
  readonly page = signal<Page<Row> | null>(null);
  readonly rows = signal<Row[]>([]);
  readonly pending = signal<Pending[]>([]);
  readonly tab = signal<'files' | 'pending'>('files');
  readonly detail = signal<Detail | null>(null);
  readonly busy = signal(false);
  readonly conn = signal<Connection | null>(null);
  readonly dryProblems = signal<string[]>([]);
  dryAppNo = '';
  notes: Record<string, string> = {};
  status = '';
  q = '';
  from = '';
  to = '';

  canManage(): boolean { return this.session.hasPermission('DEPOSITORY_ORDERS_MANAGE'); }
  canDownload(): boolean { return this.session.hasPermission('CDSL_FILES_DOWNLOAD'); }

  ngOnInit(): void {
    this.overview();
    this.search();
    this.api.get<Connection>('/admin/cdsl-uploads/connection').subscribe({ next: c => this.conn.set(c), error: e => this.toast.error(apiError(e).message) });
  }

  testLogin(): void {
    this.busy.set(true);
    this.api.post<TestResult>('/admin/cdsl-uploads/connection/test', {}).subscribe({
      next: r => {
        this.busy.set(false);
        const c = this.conn();
        if (c) this.conn.set({ ...c, lastTest: r });
        r.ok ? this.toast.show(r.message) : this.toast.error(r.message);
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  dryRun(): void {
    const appNo = this.dryAppNo.trim();
    this.busy.set(true);
    this.dryProblems.set([]);
    this.api.blob('/admin/cdsl-uploads/dry-run', { appNo }).subscribe({
      next: b => { this.busy.set(false); openBlob(b, `DRYRUN_${appNo}.zip`, true); this.toast.show('Dry-run file downloaded (not uploaded)'); },
      error: async e => {
        this.busy.set(false);
        // a blob request returns its error body as a blob: read the problems from it
        try {
          const body = e?.error instanceof Blob ? JSON.parse(await e.error.text()) : e?.error;
          if (body?.details?.problems) this.dryProblems.set(body.details.problems);
          this.toast.error(body?.message || apiError(e).message);
        } catch { this.toast.error(apiError(e).message); }
      },
    });
  }

  private overview(): void {
    this.api.get<Overview>('/admin/cdsl-uploads/overview').subscribe({ next: o => this.ov.set(o), error: e => this.toast.error(apiError(e).message) });
  }

  show(tab: 'files' | 'pending', status: string): void {
    this.tab.set(tab);
    this.status = status;
    if (tab === 'pending') {
      this.api.get<Pending[]>('/admin/cdsl-uploads/pending-activation').subscribe({ next: p => this.pending.set(p), error: e => this.toast.error(apiError(e).message) });
    } else this.search();
  }

  search(pageNo = 0): void {
    const p: Record<string, string | number> = { page: pageNo, size: 50 };
    if (this.status) p['status'] = this.status;
    if (this.q.trim()) p['q'] = this.q.trim();
    if (this.from) p['from'] = this.from;
    if (this.to) p['to'] = this.to;
    this.api.get<Page<Row>>('/admin/cdsl-uploads', p).subscribe({
      next: x => { this.page.set(x); this.rows.set(x.items); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  open(id: string): void {
    this.api.get<Detail>(`/admin/cdsl-uploads/${id}`).subscribe({ next: d => this.detail.set(d), error: e => this.toast.error(apiError(e).message) });
  }

  checkNow(d: Detail): void {
    this.busy.set(true);
    this.api.post<Detail>(`/admin/cdsl-uploads/${d.file.id}/check-now`, {}).subscribe({
      next: x => {
        this.busy.set(false);
        this.detail.set(x);
        this.toast.show(x.file.status === 'COMPLETED' ? 'CDSL processed the file: response applied' : 'CDSL has not processed the file yet');
        this.overview();
        this.search(this.page()?.page ?? 0);
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  download(d: Detail, which: 'upload' | 'response'): void {
    const fallback = which === 'upload' ? d.file.fileName.replace(/[.]csv$/, '.zip') : (d.responseName || 'cdsl-response.zip');
    this.api.blob(`/admin/cdsl-uploads/${d.file.id}/${which}`).subscribe({
      next: b => openBlob(b, fallback, true), error: e => this.toast.error(apiError(e).message),
    });
  }

  confirmActivation(p: Pending): void {
    this.busy.set(true);
    this.api.post<Pending>(`/admin/cdsl-uploads/pending-activation/${p.orderId}/confirm`, { note: (this.notes[p.orderId] || '').trim() }).subscribe({
      next: () => {
        this.busy.set(false);
        delete this.notes[p.orderId];
        this.toast.show(`Recorded: ${p.boId} activated in CDAS`);
        this.overview();
        this.show('pending', '');
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  hours(h?: number): string {
    if (h === undefined || h === null) return '—';
    return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`;
  }

  chip(s: string): string {
    return s === 'COMPLETED' || s === 'ACCEPTED' ? 'success' : s === 'UPLOADED' || s === 'SENT' || s === 'PREPARED' ? 'info'
      : s === 'FAILED' || s === 'REJECTED' || s === 'NO_RESULT' ? 'error' : 'warning';
  }
}
