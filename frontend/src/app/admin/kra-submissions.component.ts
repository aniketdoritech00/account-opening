import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { Page } from '../core/models';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Delivery { id: string; attempt: number; trigger: string; actor?: string; source?: string; formVersion?: number; documentVersion?: number;
  sha256?: string; sizeBytes?: number; withXml: boolean; folder?: string; files?: string; status: string; error?: string; notes?: string; at: string; }
interface Row { id: string; appNo?: string; applicationId?: string; holder: number; pan?: string; kind: string; status: string; kraStatus?: string;
  kraStatusLabel?: string; kraUpdateStatus?: string; acknowledgment?: string; changedFields?: string; error?: string; remarks?: string;
  docsStatus: string; docsDetail?: string; sendAttempts: number; checkCount: number; createdAt: string; acceptedAt?: string; validatedAt?: string;
  nextCheckAt?: string; daysWaiting?: number; mode: string; actions: string[]; }
interface Overview { counts: Record<string, number>; provider: string; mode: string; }

/** KYC pushed to CVL KRA after verification: new KYC / modification / existing, documents on SFTP, status until 07 Validated. */
@Component({
  selector: 'ao-kra-submissions',
  imports: [FormsModule, RouterLink, IndianDateTimePipe, TitleCasePipe, DecimalPipe],
  template: `
  <div class="ao-row between wrap"><h1 class="mb-0">KRA submissions</h1>
    @if (ov(); as o) { <span [class]="'chip ' + (o.mode === 'PRODUCTION' ? 'success' : 'warning')">{{ o.provider === 'cvl' ? 'CVL KRA · ' + o.mode : 'Mock KRA (CVL off)' }}</span> }</div>
  <p class="muted">After verification each holder's KYC goes to CVL KRA: a <strong>new KYC</strong> (DigiLocker mode, e-signed form and Aadhaar XML on
    CVL's SFTP), a <strong>modification</strong> when mobile, email or address changed, or nothing when the KRA's KYC is unchanged. CVL validates it
    in about T+2 days; until <strong>Validated</strong> the customer should not trade.</p>

  @if (ov(); as o) {
    <div class="ao-row wrap" role="group" aria-label="Filter by status">
      <button class="ao-btn sm" [class.secondary]="status !== ''" (click)="filter('')">All</button>
      @for (s of statuses; track s) {
        @if (o.counts[s]) { <button class="ao-btn sm" [class.secondary]="status !== s" (click)="filter(s)">{{ label(s) }} ({{ o.counts[s] }})</button> }
      }
    </div>
  }
  <form class="ao-row wrap mt-8" (ngSubmit)="search()" style="align-items:flex-end">
    <div class="ao-field"><label for="q">Application no. or CVL acknowledgment</label><input id="q" class="ao-input mono" name="q" [(ngModel)]="q" /></div>
    <button class="ao-btn sm" type="submit">Search</button>
  </form>

  <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="KRA submissions">
    <table class="ao-table small"><thead><tr><th scope="col">Application</th><th scope="col">Holder</th><th scope="col">Kind</th><th scope="col">Status</th>
      <th scope="col">CVL</th><th scope="col">Documents</th><th scope="col">Pushed</th><th scope="col"></th></tr></thead>
      <tbody>@for (r of rows(); track r.id) {
        <tr [class.sel]="detail()?.id === r.id">
          <td>@if (r.appNo) { <a class="mono" [routerLink]="['/admin/applications', r.applicationId]">{{ r.appNo }}</a> }</td>
          <td>{{ r.holder }} <span class="mono muted">{{ r.pan }}</span></td>
          <td>{{ r.kind | titlecase }}@if (r.changedFields) { <span class="muted"> · {{ r.changedFields.toLowerCase() }}</span> }</td>
          <td><span [class]="'chip ' + chip(r.status)">{{ label(r.status) }}</span>
            @if (r.daysWaiting !== undefined && r.daysWaiting !== null) { <span class="muted"> · {{ r.daysWaiting }} d</span> }</td>
          <td class="small">{{ r.kraStatusLabel || '—' }}@if (r.acknowledgment) { <span class="mono muted"> · {{ r.acknowledgment }}</span> }</td>
          <td><span [class]="'chip ' + (r.docsStatus === 'SENT' ? 'success' : r.docsStatus === 'FAILED' ? 'error' : 'outline')">{{ r.docsStatus | titlecase }}</span></td>
          <td>{{ (r.acceptedAt || r.createdAt) | inDateTime }}</td>
          <td><button class="ao-btn ghost sm" type="button" (click)="open(r)" [attr.aria-label]="'Open KRA submission of ' + r.appNo">Open</button></td></tr>
      } @empty { <tr><td colspan="8" class="muted">No KRA submissions.</td></tr> }</tbody></table></div>
  @if (page(); as p) {
    @if (p.totalPages > 1) {
      <div class="ao-row mt-8"><button class="ao-btn ghost sm" [disabled]="p.page === 0" (click)="search(p.page - 1)">Previous</button>
        <span class="small">Page {{ p.page + 1 }} of {{ p.totalPages }}</span>
        <button class="ao-btn ghost sm" [disabled]="p.page + 1 >= p.totalPages" (click)="search(p.page + 1)">Next</button></div>
    }
  }

  @if (detail(); as d) {
    <section class="ao-card ao-stack tight mt-16" aria-labelledby="kh">
      <div class="ao-row between wrap"><h2 id="kh" class="h mb-0">{{ d.appNo }} · holder {{ d.holder }} <span class="mono muted">{{ d.pan }}</span></h2>
        <button class="ao-btn ghost sm" type="button" (click)="detail.set(null)">Close</button></div>
      <dl class="ao-dl small">
        <dt>Kind</dt><dd>{{ d.kind | titlecase }}@if (d.changedFields) { · changed: {{ d.changedFields.toLowerCase() }} }</dd>
        <dt>Status</dt><dd><span [class]="'chip ' + chip(d.status)">{{ label(d.status) }}</span></dd>
        <dt>CVL status</dt><dd>{{ d.kraStatusLabel || '—' }} @if (d.kraStatus) { <span class="mono">({{ d.kraStatus }})</span> }
          @if (d.kraUpdateStatus) { · modification <span class="mono">{{ d.kraUpdateStatus }}</span> }</dd>
        <dt>Acknowledgment</dt><dd class="mono">{{ d.acknowledgment || '—' }}</dd>
        <dt>Documents</dt><dd>{{ d.docsStatus | titlecase }}@if (d.docsDetail) { · {{ d.docsDetail }} }</dd>
        <dt>Pushed / checked</dt><dd>{{ d.sendAttempts }}× / {{ d.checkCount }}× @if (d.nextCheckAt) { · next check {{ d.nextCheckAt | inDateTime }} }</dd>
        @if (d.validatedAt) { <dt>Validated</dt><dd>{{ d.validatedAt | inDateTime }}</dd> }
      </dl>
      @if (d.remarks) { <div class="ao-alert warning"><span class="icon" aria-hidden="true">!</span><span>CVL: {{ d.remarks }}</span></div> }
      @if (d.error) { <div class="ao-alert error"><span class="icon" aria-hidden="true">!</span><span>{{ d.error }}</span></div> }
      <h3 class="h mb-0" style="font-size:.9rem">SFTP delivery history</h3>
      @if (deliveries().length) {
        <div class="ao-table-wrap"><table class="ao-table small">
          <thead><tr><th scope="col">#</th><th scope="col">When</th><th scope="col">How</th><th scope="col">What was sent</th><th scope="col">Files</th><th scope="col">Result</th></tr></thead>
          <tbody>
            @for (x of deliveries(); track x.id) {
              <tr><td>{{ x.attempt }}</td><td>{{ x.at | inDateTime }}</td>
                <td>{{ x.trigger === 'RESEND' ? 'Sent again by ' + x.actor : 'Automatic' }}</td>
                <td>{{ x.source === 'KRA_KYC_SIGNED' ? 'Signed KRA KYC form' + (x.formVersion ? ' v' + x.formVersion : '') : x.source === 'AOF_SIGNED' ? 'Signed AOF (built-in layout)' : '—' }}
                  @if (x.sha256) { <span class="mono muted" [title]="x.sha256">· {{ x.sha256.slice(0, 12) }}</span> }
                  @if (x.sizeBytes) { <span class="muted">· {{ (x.sizeBytes / 1024) | number: '1.0-0' }} KB</span> }</td>
                <td class="mono">{{ x.files || '—' }}@if (x.folder) { <span class="muted"> in {{ x.folder }}</span> }</td>
                <td><span [class]="'chip ' + (x.status === 'SENT' ? 'success' : 'error')">{{ x.status === 'SENT' ? 'Sent' : 'Failed' }}</span>
                  @if (x.error) { <span class="small"> {{ x.error }}</span> } @if (x.notes) { <span class="small muted"> · {{ x.notes }}</span> }</td></tr>
            }
          </tbody></table></div>
      } @else { <p class="small muted mb-0">Nothing sent to CVL's SFTP yet.</p> }
      @if (canManage() && d.actions.length) {
        <div class="ao-row wrap">
          @if (d.actions.includes('CHECK_NOW')) { <button class="ao-btn sm" type="button" (click)="act(d, 'check-now')" [disabled]="busy()">Check CVL status now</button> }
          @if (d.actions.includes('RESEND_DOCUMENTS')) { <button class="ao-btn ghost sm" type="button" (click)="act(d, 'resend-documents')" [disabled]="busy()">Send documents to SFTP again</button> }
        </div>
      }
    </section>
  }`,
  styles: [`tr.sel td { background: var(--ao-brand-soft); }`],
})
export class KraSubmissionsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly statuses = ['ACCEPTED', 'REGISTERED', 'VALIDATED', 'ON_HOLD', 'KRA_REJECTED', 'EXISTING_OK', 'BLOCKED', 'REJECTED', 'FAILED', 'SENT', 'UNKNOWN', 'PREPARED'];
  readonly ov = signal<Overview | null>(null);
  readonly page = signal<Page<Row> | null>(null);
  readonly rows = signal<Row[]>([]);
  readonly detail = signal<Row | null>(null);
  readonly busy = signal(false);
  readonly deliveries = signal<Delivery[]>([]);
  status = '';
  q = '';

  canManage(): boolean { return this.session.hasPermission('KRA_MANAGE'); }

  ngOnInit(): void {
    this.overview();
    this.search();
  }

  private overview(): void {
    this.api.get<Overview>('/admin/kra-submissions/overview').subscribe({ next: o => this.ov.set(o), error: e => this.toast.error(apiError(e).message) });
  }

  filter(s: string): void {
    this.status = s;
    this.search();
  }

  search(pageNo = 0): void {
    const p: Record<string, string | number> = { page: pageNo, size: 50 };
    if (this.status) p['status'] = this.status;
    if (this.q.trim()) p['q'] = this.q.trim();
    this.api.get<Page<Row>>('/admin/kra-submissions', p).subscribe({
      next: x => { this.page.set(x); this.rows.set(x.items); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  open(r: Row): void {
    this.detail.set(r);
    this.deliveries.set([]);
    this.loadDeliveries(r.id);
  }

  private loadDeliveries(id: string): void {
    this.api.get<Delivery[]>(`/admin/kra-submissions/${id}/deliveries`).subscribe({ next: d => this.deliveries.set(d), error: e => this.toast.error(apiError(e).message) });
  }

  act(d: Row, action: 'check-now' | 'resend-documents'): void {
    this.busy.set(true);
    this.api.post<Row>(`/admin/kra-submissions/${d.id}/${action}`, {}).subscribe({
      next: r => {
        this.busy.set(false);
        this.detail.set(r);
        this.loadDeliveries(r.id);
        this.toast.show(action === 'check-now' ? `CVL status: ${r.kraStatusLabel || r.status}` : 'Documents sent to CVL SFTP again');
        this.overview();
        this.search(this.page()?.page ?? 0);
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  label(s: string): string {
    return ({ EXISTING_OK: 'Existing KYC', KRA_REJECTED: 'Rejected by KRA', ON_HOLD: 'On hold', REJECTED: 'Refused by CVL' } as Record<string, string>)[s]
      ?? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');
  }

  chip(s: string): string {
    return s === 'VALIDATED' || s === 'EXISTING_OK' ? 'success' : s === 'ACCEPTED' || s === 'REGISTERED' || s === 'SENT' || s === 'PREPARED' ? 'info'
      : s === 'ON_HOLD' || s === 'UNKNOWN' ? 'warning' : 'error';
  }
}
