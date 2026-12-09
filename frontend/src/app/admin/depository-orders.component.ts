import { TitleCasePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { Page } from '../core/models';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Row { id: string; appNo?: string; applicationId?: string; requestReference?: string; mode: string; boId?: string; status: string; nsdlStatus?: string;
  error?: string; sendAttempts: number; checkCount: number; createdAt: string; registeredAt?: string; activatedAt?: string; nextCheckAt?: string;
  hoursWaiting?: number; pendingAlerted: boolean; latest: boolean; depository?: string; }
interface EventView { event: string; httpStatus?: number; nsdlStatus?: string; detail?: string; at: string; }
interface Detail { order: Row; events: EventView[]; defaults: Record<string, string>; jobStatus?: string; jobId?: string; actions: string[]; }
interface Overview { counts: Record<string, number>; waitingOverAlert: number; alertDays: number; mode: string; }

/** Depository (NSDL and CDSL) orders: status counts, search, the "waiting for activation" list and the order timeline with actions. */
@Component({
  selector: 'ao-depository-orders',
  imports: [FormsModule, RouterLink, IndianDateTimePipe, TitleCasePipe],
  template: `
  <div class="ao-row between wrap"><h1 class="mb-0">Depository orders</h1>
    @if (ov(); as o) { <span [class]="'chip ' + (o.mode === 'PRODUCTION' ? 'success' : 'warning')">Mode: {{ o.mode }}</span> }</div>
  <p class="muted">Every demat account opening request, built from the approved snapshot. <strong>NSDL</strong> Insta Demat: registered (02),
    active (00) after NSDL's overnight run. <strong>CDSL</strong>: one file per account, uploaded (waiting for CDSL), active with the BO ID from
    CDSL's response; the files are under <a routerLink="/admin/cdsl-uploads">CDSL uploads</a>. A failed order is resubmitted with a new reference.</p>

  @if (ov(); as o) {
    <div class="ao-row wrap" role="group" aria-label="Filter by status">
      <button class="ao-btn sm" [class.secondary]="tab() !== 'all' || status !== ''" (click)="show('all', '')">All</button>
      @for (s of statuses; track s) {
        <button class="ao-btn sm" [class.secondary]="tab() !== 'all' || status !== s" (click)="show('all', s)">{{ s | titlecase }} ({{ o.counts[s] || 0 }})</button>
      }
      <button class="ao-btn sm" [class.secondary]="tab() !== 'waiting'" (click)="show('waiting', '')">Waiting for activation
        @if (o.waitingOverAlert) { <span class="chip error">{{ o.waitingOverAlert }} over {{ o.alertDays }} days</span> }</button>
    </div>
  }

  @if (tab() === 'all') {
    <form class="ao-row wrap mt-8" (ngSubmit)="search()" style="align-items:flex-end">
      <div class="ao-field"><label for="dep">Depository</label><select id="dep" class="ao-input" name="dep" [(ngModel)]="depository">
        <option value="">All</option><option value="NSDL">NSDL</option><option value="CDSL">CDSL</option></select></div>
      <div class="ao-field"><label for="q">Application no., reference or client ID</label><input id="q" class="ao-input mono" name="q" [(ngModel)]="q" /></div>
      <div class="ao-field"><label for="fr">From</label><input id="fr" type="date" class="ao-input" name="fr" [(ngModel)]="from" /></div>
      <div class="ao-field"><label for="to">To</label><input id="to" type="date" class="ao-input" name="to" [(ngModel)]="to" /></div>
      <button class="ao-btn sm" type="submit">Search</button>
      <button class="ao-btn ghost sm" type="button" (click)="exportCsv()">Export CSV</button>
    </form>
  }

  <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Depository orders">
    <table class="ao-table small"><thead><tr><th scope="col">Application</th><th scope="col">Depository</th><th scope="col">Reference</th><th scope="col">BO ID</th><th scope="col">Status</th>
      <th scope="col">{{ tab() === 'waiting' ? 'Registered' : 'Created' }}</th><th scope="col">{{ tab() === 'waiting' ? 'Waiting' : 'Error' }}</th><th scope="col"></th></tr></thead>
      <tbody>@for (r of rows(); track r.id) {
        <tr [class.sel]="detail()?.order?.id === r.id">
          <td>@if (r.appNo) { <a class="mono" [routerLink]="['/admin/applications', r.applicationId]">{{ r.appNo }}</a> }</td>
          <td>{{ r.depository || 'NSDL' }}</td>
          <td class="mono">{{ r.requestReference }} @if (r.mode !== 'PRODUCTION') { <span class="chip outline">{{ r.mode }}</span> } @if (!r.latest) { <span class="chip outline">superseded</span> }</td>
          <td class="mono">{{ r.boId || '—' }}</td>
          <td><span [class]="'chip ' + chip(r.status)">{{ r.status | titlecase }}</span>@if (r.nsdlStatus) { <span class="muted"> · {{ r.nsdlStatus }}</span> }</td>
          @if (tab() === 'waiting') {
            <td>{{ r.registeredAt | inDateTime }}</td>
            <td><span [class]="'chip ' + ((r.hoursWaiting ?? 0) >= ov()!.alertDays * 24 ? 'error' : (r.hoursWaiting ?? 0) >= 24 ? 'warning' : 'outline')">{{ hours(r.hoursWaiting) }}</span>
              @if (r.pendingAlerted) { <span class="muted"> · Ops alerted</span> }</td>
          } @else {
            <td>{{ r.createdAt | inDateTime }}</td>
            <td class="err">{{ r.error || '—' }}</td>
          }
          <td><button class="ao-btn ghost sm" type="button" (click)="open(r)" [attr.aria-label]="'Open order ' + r.requestReference">Open</button></td></tr>
      } @empty { <tr><td colspan="8" class="muted">{{ tab() === 'waiting' ? 'No account is waiting for activation.' : 'No orders.' }}</td></tr> }</tbody></table></div>
  @if (tab() === 'all' && page(); as p) {
    @if (p.totalPages > 1) {
      <div class="ao-row mt-8"><button class="ao-btn ghost sm" [disabled]="p.page === 0" (click)="go(p.page - 1)">Previous</button>
        <span class="small">Page {{ p.page + 1 }} of {{ p.totalPages }} · {{ p.totalItems }} orders</span>
        <button class="ao-btn ghost sm" [disabled]="p.page + 1 >= p.totalPages" (click)="go(p.page + 1)">Next</button></div>
    }
  }

  @if (detail(); as d) {
    <section class="ao-card ao-stack tight mt-16" aria-labelledby="dh">
      <div class="ao-row between wrap"><h2 id="dh" class="h mb-0">{{ d.order.depository || 'NSDL' }} order <span class="mono">{{ d.order.requestReference }}</span> · {{ d.order.appNo }}</h2>
        <button class="ao-btn ghost sm" type="button" (click)="detail.set(null)">Close</button></div>
      <p class="small mb-0"><span [class]="'chip ' + chip(d.order.status)">{{ d.order.status | titlecase }}</span>
        @if (d.order.boId) { BO ID <strong class="mono">{{ d.order.boId }}</strong> · } sent {{ d.order.sendAttempts }}× · checked {{ d.order.checkCount }}×
        @if (d.jobStatus) { · BO job {{ d.jobStatus | titlecase }} }
        @if (d.order.nextCheckAt && d.order.status === 'REGISTERED') { · next check {{ d.order.nextCheckAt | inDateTime }} }</p>
      @if (d.order.error) { <div class="ao-alert error"><span class="icon" aria-hidden="true">!</span><span>{{ d.order.error }}</span></div> }
      <ol class="plain small timeline" aria-label="Order timeline">@for (e of d.events; track $index) {
        <li><span class="muted">{{ e.at | inDateTime }}</span> · <strong>{{ label(e.event) }}</strong>
          @if (e.httpStatus) { · HTTP {{ e.httpStatus }} } @if (e.nsdlStatus) { · {{ d.order.depository || 'NSDL' }} {{ e.nsdlStatus }} } @if (e.detail) { · {{ e.detail }} }</li>
      }</ol>
      @if (keys(d.defaults).length) {
        <details><summary class="small"><strong>Defaults NSDL applied in DPM</strong></summary>
          <dl class="ao-dl small mt-8">@for (k of keys(d.defaults); track k) { <dt class="mono">{{ k }}</dt><dd>{{ d.defaults[k] }}</dd> }</dl></details>
      }
      @if (canManage() && d.actions.length) {
        <div class="ao-stack tight">
          @if (d.actions.includes('CHECK_NOW')) { <div><button class="ao-btn sm" type="button" (click)="act(d, 'check-now')" [disabled]="busy()">Check status now</button></div> }
          @if (d.actions.includes('SIGNATURE_UPLOADED') || d.actions.includes('RESUBMIT')) {
            <div class="ao-row wrap"><input class="ao-input" style="flex:1;min-width:220px" name="note" [(ngModel)]="note"
                [attr.aria-label]="d.actions.includes('RESUBMIT') ? 'Reason for resubmitting' : 'How and when the signature was uploaded'"
                [placeholder]="d.actions.includes('RESUBMIT') ? 'Reason (e.g. data corrected with the customer)' : 'e.g. Uploaded with NSDL signature utility, 19-11 10:30'" />
              @if (d.actions.includes('SIGNATURE_UPLOADED')) { <button class="ao-btn ghost sm" type="button" (click)="act(d, 'signature-uploaded')" [disabled]="busy() || note.trim().length < 5">Signature uploaded</button> }
              @if (d.actions.includes('RESUBMIT')) { <button class="ao-btn sm" type="button" (click)="act(d, 'resubmit')" [disabled]="busy() || note.trim().length < 5">Resubmit</button> }</div>
          }
        </div>
      }
    </section>
  }`,
  styles: [`.timeline { list-style: none; padding: 0; margin: 0; } .timeline li { padding: 3px 0; border-bottom: 1px solid var(--ao-line); }
            .err { max-width: 320px; } tr.sel td { background: var(--ao-brand-soft); }`],
})
export class DepositoryOrdersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly statuses = ['UPLOADED', 'REGISTERED', 'ACTIVE', 'UNKNOWN', 'FAILED', 'SENT', 'PREPARED', 'SUSPENDED', 'CLOSED'];
  readonly ov = signal<Overview | null>(null);
  readonly page = signal<Page<Row> | null>(null);
  readonly rows = signal<Row[]>([]);
  readonly tab = signal<'all' | 'waiting'>('all');
  readonly detail = signal<Detail | null>(null);
  readonly busy = signal(false);
  status = '';
  depository = '';
  q = '';
  from = '';
  to = '';
  note = '';

  canManage(): boolean { return this.session.hasPermission('DEPOSITORY_ORDERS_MANAGE'); }
  keys(o: Record<string, string>): string[] { return Object.keys(o ?? {}); }

  ngOnInit(): void {
    this.api.get<Overview>('/admin/depository-orders/overview').subscribe({ next: o => this.ov.set(o), error: e => this.toast.error(apiError(e).message) });
    this.search();
  }

  show(tab: 'all' | 'waiting', status: string): void {
    this.tab.set(tab);
    this.status = status;
    this.detail.set(null);
    if (tab === 'waiting') {
      this.api.get<Row[]>('/admin/depository-orders/waiting').subscribe({ next: r => this.rows.set(r), error: e => this.toast.error(apiError(e).message) });
    } else this.search();
  }

  private params(): Record<string, string> {
    const p: Record<string, string> = {};
    if (this.status) p['status'] = this.status;
    if (this.depository) p['depository'] = this.depository;
    if (this.q.trim()) p['q'] = this.q.trim();
    if (this.from) p['from'] = this.from;
    if (this.to) p['to'] = this.to;
    return p;
  }

  search(pageNo = 0): void {
    this.api.get<Page<Row>>('/admin/depository-orders', { ...this.params(), page: pageNo, size: 50 }).subscribe({
      next: p => { this.page.set(p); this.rows.set(p.items); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  go(p: number): void { this.search(p); }

  exportCsv(): void {
    this.api.blob('/admin/depository-orders/export.csv', this.params()).subscribe({
      next: b => openBlob(b, 'depository-orders.csv', true), error: e => this.toast.error(apiError(e).message),
    });
  }

  open(r: Row): void {
    this.note = '';
    this.api.get<Detail>(`/admin/depository-orders/${r.id}`).subscribe({ next: d => this.detail.set(d), error: e => this.toast.error(apiError(e).message) });
  }

  act(d: Detail, action: 'check-now' | 'signature-uploaded' | 'resubmit'): void {
    if (action === 'resubmit' && !confirm(`Resubmit ${d.order.appNo} to ${d.order.depository || 'NSDL'} with a new reference?`)) return;
    this.busy.set(true);
    this.api.post<Detail>(`/admin/depository-orders/${d.order.id}/${action}`, action === 'check-now' ? {} : { note: this.note.trim() }).subscribe({
      next: x => {
        this.busy.set(false);
        this.detail.set(x);
        this.note = '';
        this.toast.show(action === 'check-now' ? 'Status checked' : action === 'resubmit' ? 'Resubmitted: a new order goes out with the next job run' : 'Recorded; checked again at the next activation window');
        this.tab() === 'waiting' ? this.show('waiting', '') : this.search(this.page()?.page ?? 0);
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  hours(h?: number): string {
    if (h === undefined || h === null) return '—';
    return h < 24 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`;
  }

  label(e: string): string { return e.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()); }

  chip(s: string): string {
    return s === 'ACTIVE' ? 'success' : s === 'REGISTERED' || s === 'SENT' || s === 'PREPARED' ? 'info' : s === 'FAILED' || s === 'CLOSED' ? 'error' : 'warning';
  }
}
