import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Row { applicationId: string; appNo: string; name: string; panMasked?: string; clientCode?: string; depository: string; boId?: string;
  dpOpenedAt?: string; status: string; lastChannel?: string; lastStatus?: string; lastAt?: string; lastBy?: string; pushes: number; supported: boolean; }
interface Overview { pushEnabled: boolean; pushUrlSecure: boolean; clients: Row[]; }
interface Export { id: string; channel: string; status: string; fileName?: string; sha256: string; httpStatus?: number; response?: string; error?: string;
  warnings?: string; actor: string; at: string; }
interface Preview { appNo: string; fileName: string; xml: string; problems: string[]; warnings: string[]; history: Export[]; }
interface PushResult { appNo: string; status: string; httpStatus?: number; message?: string; }

/** Trading back office: clients whose demat account is opened, their XML, download as a file and push to the back office API. */
@Component({
  selector: 'ao-backoffice-export',
  imports: [FormsModule, RouterLink, IndianDateTimePipe],
  template: `
  <h1 class="mb-0">Trading back office</h1>
  <p class="muted">Clients whose demat account is opened. Send their details to the trading back office in its XML format: download the file, or push it
    to the back office API (one call per client). Every download and push is recorded.</p>
  @if (ov(); as o) {
    @if (!o.pushEnabled) {
      <div class="ao-alert info"><span class="icon">i</span><span>Push to the API is switched off: only download is available. Switch it on in
        <a routerLink="/admin/config">Configuration</a> (backoffice.export.push-enabled, push-url).</span></div>
    } @else if (!o.pushUrlSecure) {
      <div class="ao-alert warning"><span class="icon" aria-hidden="true">!</span><span>The back office API URL is <strong>http</strong>: the client's
        details (PAN, mobile, bank account, address) travel unencrypted in the URL. Ask the back office for an https address.</span></div>
    }
    <form class="ao-row wrap mt-8" style="align-items:flex-end" (ngSubmit)="load()">
      <div class="ao-field"><label for="q">Application no., client code or name</label><input id="q" class="ao-input" name="q" [(ngModel)]="q" /></div>
      <div class="ao-field"><label for="f">Show</label><select id="f" class="ao-select" name="f" [(ngModel)]="filter" (change)="load()">
        <option value="ALL">All opened accounts</option><option value="PENDING">Not pushed yet</option><option value="PUSHED">Pushed</option></select></div>
      <button class="ao-btn sm" type="submit">Search</button>
    </form>
    <div class="ao-row wrap mt-8">
      <span class="small muted">{{ selected.size }} selected</span>
      <button class="ao-btn sm secondary" type="button" (click)="download(selectedIds())" [disabled]="busy() || !selected.size">Download XML</button>
      @if (o.pushEnabled) { <button class="ao-btn sm" type="button" (click)="push(selectedIds())" [disabled]="busy() || !selected.size">Push to back office</button> }
    </div>
    <div class="table-wrap mt-8" tabindex="0" role="region" aria-label="Opened accounts">
      <table class="ao-table small"><thead><tr>
        <th scope="col"><input type="checkbox" aria-label="Select all" [checked]="allSelected(o.clients)" (change)="toggleAll(o.clients)" /></th>
        <th scope="col">Application</th><th scope="col">Client</th><th scope="col">Client code</th><th scope="col">Demat (BO ID)</th>
        <th scope="col">Opened</th><th scope="col">Back office</th><th scope="col"></th></tr></thead>
        <tbody>@for (r of o.clients; track r.applicationId) {
          <tr>
            <td><input type="checkbox" [attr.aria-label]="'Select ' + r.appNo" [disabled]="!r.supported" [checked]="selected.has(r.applicationId)" (change)="toggle(r)" /></td>
            <td class="mono">{{ r.appNo }}</td><td>{{ r.name }}<br /><span class="muted mono">{{ r.panMasked }}</span></td>
            <td class="mono">{{ r.clientCode || '—' }}</td><td><span class="mono">{{ r.boId }}</span><br /><span class="muted">{{ r.depository }}</span></td>
            <td>{{ r.dpOpenedAt | inDateTime }}</td>
            <td>@if (!r.supported) { <span class="chip outline">Non-individual: not supported yet</span> }
              @else if (r.lastStatus) { <span [class]="'chip ' + chip(r.lastStatus)">{{ r.lastChannel === 'API' ? 'Push' : 'Download' }} · {{ r.lastStatus.toLowerCase() }}</span>
                <br /><span class="muted">{{ r.lastAt | inDateTime }} · {{ r.lastBy }}</span> }
              @else { <span class="chip outline">Not sent</span> }</td>
            <td><div class="ao-row wrap">
              <button class="ao-btn ghost sm" type="button" (click)="open(r)" [disabled]="!r.supported">View XML</button>
              <button class="ao-btn ghost sm" type="button" (click)="download([r.applicationId])" [disabled]="busy() || !r.supported">Download</button>
              @if (o.pushEnabled) { <button class="ao-btn ghost sm" type="button" (click)="push([r.applicationId])" [disabled]="busy() || !r.supported">Push</button> }
            </div></td></tr>
        } @empty { <tr><td colspan="8" class="muted">No opened demat account yet.</td></tr> }</tbody></table>
    </div>
  } @else { <div class="skeleton" style="height:200px"></div> }

  @if (preview(); as p) {
    <section class="ao-card ao-stack tight mt-16" aria-labelledby="ph">
      <div class="ao-row between wrap"><h2 id="ph" class="h mb-0">{{ p.appNo }} · {{ p.fileName }}</h2>
        <button class="ao-btn ghost sm" type="button" (click)="preview.set(null)">Close</button></div>
      @if (p.problems.length) { <div class="ao-alert error"><span class="icon" aria-hidden="true">!</span><span>Cannot be sent: {{ p.problems.join('; ') }}</span></div> }
      @if (p.warnings.length) { <div class="ao-alert warning"><span class="icon" aria-hidden="true">!</span><span>@for (w of p.warnings; track $index) { {{ w }}<br /> }</span></div> }
      <pre class="xml">{{ p.xml }}</pre>
      @if (p.history.length) {
        <h3 class="small mb-0">History</h3>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Back office history">
          <table class="ao-table small"><thead><tr><th scope="col">When</th><th scope="col">How</th><th scope="col">Result</th><th scope="col">By</th><th scope="col">File hash</th></tr></thead>
            <tbody>@for (h of p.history; track h.id) {
              <tr><td>{{ h.at | inDateTime }}</td><td>{{ h.channel === 'API' ? 'Push to API' : 'Download' }}@if (h.fileName) { <br /><span class="muted mono">{{ h.fileName }}</span> }</td>
                <td><span [class]="'chip ' + chip(h.status)">{{ h.status.toLowerCase() }}</span>@if (h.httpStatus) { <span class="muted"> HTTP {{ h.httpStatus }}</span> }
                  @if (h.response) { <br /><span class="muted">{{ h.response }}</span> } @if (h.error) { <br /><span>{{ h.error }}</span> }</td>
                <td>{{ h.actor }}</td><td class="mono muted">{{ h.sha256.slice(0, 12) }}</td></tr>
            }</tbody></table></div>
      }
    </section>
  }`,
  styles: [`.xml { background: var(--ao-surface-2, #f4f6f7); border: 1px solid var(--ao-line); border-radius: 6px; padding: 8px; max-height: 420px; overflow: auto;
    font-size: 12px; white-space: pre; max-width: 100%; }`],
})
export class BackofficeExportComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly ov = signal<Overview | null>(null);
  readonly preview = signal<Preview | null>(null);
  readonly busy = signal(false);
  q = '';
  filter = 'PENDING';
  selected = new Set<string>();

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.get<Overview>('/admin/backoffice-export', { q: this.q.trim(), filter: this.filter }).subscribe({
      next: o => { this.ov.set(o); this.selected = new Set([...this.selected].filter(id => o.clients.some(c => c.applicationId === id))); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  selectedIds(): string[] { return Array.from(this.selected); }
  chip(s: string): string { return s === 'SENT' ? 'success' : s === 'FAILED' ? 'error' : 'info'; }
  toggle(r: Row): void { if (this.selected.has(r.applicationId)) this.selected.delete(r.applicationId); else this.selected.add(r.applicationId); }
  allSelected(rows: Row[]): boolean { const ok = rows.filter(r => r.supported); return ok.length > 0 && ok.every(r => this.selected.has(r.applicationId)); }
  toggleAll(rows: Row[]): void {
    const ok = rows.filter(r => r.supported);
    if (this.allSelected(rows)) ok.forEach(r => this.selected.delete(r.applicationId)); else ok.forEach(r => this.selected.add(r.applicationId));
  }

  open(r: Row): void {
    this.api.get<Preview>(`/admin/backoffice-export/${r.applicationId}`).subscribe({ next: p => this.preview.set(p), error: e => this.toast.error(apiError(e).message) });
  }

  download(ids: string[]): void {
    this.busy.set(true);
    this.api.postBlob('/admin/backoffice-export/download', { applicationIds: ids }).subscribe({
      next: b => {
        this.busy.set(false);
        const d = new Date();
        const today = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
        const name = ids.length === 1 ? `${today}_${this.appNo(ids[0])}.xml` : `backoffice_${today}_${ids.length}-clients.xml`;
        openBlob(b, name, true);
        this.toast.show('XML downloaded');
        this.load();
        const p = this.preview();
        if (p && ids.length === 1) this.open({ applicationId: ids[0] } as Row);
      },
      error: () => { this.busy.set(false); this.toast.error('The file could not be made: open View XML to see what is missing'); },
    });
  }

  push(ids: string[]): void {
    this.busy.set(true);
    this.api.post<PushResult[]>('/admin/backoffice-export/push', { applicationIds: ids }).subscribe({
      next: rs => {
        this.busy.set(false);
        const ok = rs.filter(r => r.status === 'SENT').length;
        if (ok === rs.length) this.toast.show(`Pushed ${ok} client(s) to the back office`);
        else this.toast.error(`${rs.length - ok} of ${rs.length} failed: ${rs.filter(r => r.status !== 'SENT').map(r => r.appNo + ' ' + (r.message || '')).join('; ')}`);
        this.load();
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  private appNo(id: string): string { return this.ov()?.clients.find(c => c.applicationId === id)?.appNo ?? 'client'; }
}
