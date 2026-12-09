import { HttpEventType } from '@angular/common/http';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDatePipe, IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';

export interface RpList {
  id: string; version: number; sourceType: string; sourceAuthority: string; referenceNote?: string; effectiveFrom: string;
  status: string; fileName: string; totalRows: number; validRows: number; invalidRows: number; duplicateRows: number;
  uploadedBy: string; uploadedAt: string; activatedBy?: string; activatedAt?: string; archivedAt?: string; previousVersion?: number; hits: number;
}
export interface RpPreview { list: RpList; rejected: { rowNo: number; pan: string; name: string; reason: string }[]; activeVersion?: number; activeCount?: number; warnings: string[]; }
export interface RpEntry { id: number; rowNo: number; pan: string; name: string; restrictionType: string; orderReference?: string; validUntil?: string; revoked: boolean; inForce: boolean; }
export interface RpHit {
  id: string; appNo: string; applicationId: string; applicationStatus: string; pan: string; listVersion: number; sourceType: string;
  restrictionType: string; stage: string; actionTaken: string; attempts: number; detectedAt: string; lastSeenAt: string;
  resolutionStatus: string; resolvedBy?: string; resolvedAt?: string; resolutionNote?: string; applicationBlocked: boolean;
}
interface RpSummary { active: RpList[]; blockedApplications: number; openHits: number; pendingUploads: number; }

export const SOURCES: [string, string][] = [
  ['SEBI_DEBARRED', 'SEBI debarred (official order / list)'],
  ['EXCHANGE', 'Exchange / depository circular'],
  ['BROKER_INTERNAL', 'Broker internal restricted list'],
  ['OTHER_WATCHLIST', 'Other watchlist'],
];
const SOURCE_LABEL = Object.fromEntries(SOURCES);

function statusChip(s: string): string {
  return ({ ACTIVE: 'success', PENDING: 'warning', ARCHIVED: 'outline', DISCARDED: 'outline', OPEN: 'error', CONFIRMED: 'error', CLEARED: 'success', BLOCKED: 'error', FLAGGED: 'warning' } as Record<string, string>)[s] ?? 'outline';
}

/** Restricted / debarred PAN lists: upload with preview, atomic activation, history, search and list hits. */
@Component({
  selector: 'ao-restricted-pans',
  imports: [FormsModule, RouterLink, IndianDatePipe, IndianDateTimePipe, LabelPipe],
  template: `
  <h1 class="mb-0">Restricted PANs</h1>
  <p class="muted">PANs on an active list are checked right after PAN verification, again before e-Sign, and for every live application when a list is activated.
    A <strong>BLOCK</strong> entry stops the application; a <strong>REVIEW</strong> entry flags it for operations.</p>

  @if (summary(); as s) {
    <div class="rp-stats mt-8">
      <div class="ao-card"><div class="small muted">Active lists</div><div class="big">{{ s.active.length }}</div>
        <div class="small">@for (a of s.active; track a.id) { <span class="chip outline">{{ sourceLabel(a.sourceType) }} · v{{ a.version }} · {{ a.validRows }}</span> } @empty { <span class="muted">none</span> }</div></div>
      <div class="ao-card"><div class="small muted">Applications blocked (all time)</div><div class="big">{{ s.blockedApplications }}</div></div>
      <div class="ao-card"><div class="small muted">Open hits</div><div class="big">{{ s.openHits }}</div></div>
      <div class="ao-card"><div class="small muted">Uploads waiting for confirmation</div><div class="big">{{ s.pendingUploads }}</div></div>
    </div>
  }

  <nav class="ao-row mt-16 wrap" aria-label="Restricted PAN sections">
    @for (t of tabs(); track t[0]) { <button class="ao-btn sm" [class.secondary]="tab() !== t[0]" [attr.aria-pressed]="tab() === t[0]" (click)="open(t[0])">{{ t[1] }}</button> }
  </nav>

  @switch (tab()) {
    @case ('upload') {
      @if (preview(); as p) {
        <section class="ao-card ao-stack tight mt-16" aria-labelledby="pv">
          <h2 id="pv" class="h mb-0">Check the upload · v{{ p.list.version }} · {{ sourceLabel(p.list.sourceType) }}</h2>
          <p class="small muted mb-0">{{ p.list.fileName }} · authority: {{ p.list.sourceAuthority }} · effective {{ p.list.effectiveFrom | inDate }}</p>
          <div class="ao-row wrap">
            <span class="chip outline">{{ p.list.totalRows }} rows</span>
            <span class="chip success">{{ p.list.validRows }} valid</span>
            <span class="chip" [class.error]="p.list.invalidRows > 0">{{ p.list.invalidRows }} invalid</span>
            <span class="chip" [class.warning]="p.list.duplicateRows > 0">{{ p.list.duplicateRows }} duplicate{{ p.list.duplicateRows === 1 ? '' : 's' }}</span>
          </div>
          <p class="small mb-0">@if (p.activeVersion) { Confirming replaces active list <strong>v{{ p.activeVersion }}</strong> ({{ p.activeCount }} PANs) of this source; it is archived, not deleted. }
            @else { There is no active list of this source yet. }</p>
          @for (w of p.warnings; track w) { <div class="ao-alert warning" role="status"><span class="icon" aria-hidden="true">!</span><span>{{ w }}</span></div> }
          @if (p.rejected.length) {
            <div class="table-wrap" tabindex="0" role="region" aria-label="Rejected rows">
              <table class="ao-table small"><caption class="small" style="text-align:left;padding:8px 12px">Rejected rows (first {{ p.rejected.length }})</caption>
                <thead><tr><th scope="col" class="num">Row</th><th scope="col">PAN</th><th scope="col">Name</th><th scope="col">Reason</th></tr></thead>
                <tbody>@for (r of p.rejected; track r.rowNo) { <tr><td class="num">{{ r.rowNo }}</td><td class="mono">{{ r.pan || '—' }}</td><td>{{ r.name || '—' }}</td><td>{{ r.reason }}</td></tr> }</tbody></table></div>
            <button class="ao-btn ghost sm" type="button" (click)="rejectedReport(p.list)">Download rejected rows (CSV)</button>
          }
          <div class="ao-row">
            <button class="ao-btn sm" type="button" [disabled]="busy()" (click)="confirm(p.list)">Confirm and activate</button>
            <button class="ao-btn ghost sm" type="button" [disabled]="busy()" (click)="discard(p.list)">Discard</button>
          </div>
        </section>
      } @else {
        <form class="ao-card ao-stack tight mt-16" (ngSubmit)="upload()" aria-labelledby="up">
          <h2 id="up" class="h mb-0">Upload a new list</h2>
          <p class="small muted mb-0">Excel (.xlsx, first sheet) or CSV, up to 5 MB. Columns: <strong>PAN</strong>, <strong>Name</strong>; optional
            <strong>Restriction</strong> (BLOCK / REVIEW, default BLOCK), <strong>Order Reference</strong>, <strong>Valid Until</strong> (DD-MM-YYYY), <strong>Status</strong> (ACTIVE / REVOKED).
            Nothing changes until you check the preview and confirm.</p>
          <div class="ao-field"><label for="src">Source of the list</label>
            <select id="src" class="ao-select" name="src" [(ngModel)]="form.sourceType" required>
              <option value="" disabled>Choose…</option>
              @for (s of sources; track s[0]) { <option [value]="s[0]">{{ s[1] }}</option> }
            </select>
            <span class="small muted">Use "SEBI debarred" only for lists taken from an official SEBI order or publication.</span></div>
          <div class="ao-field"><label for="auth">Authority / order reference</label>
            <input id="auth" class="ao-input" name="auth" maxlength="300" [(ngModel)]="form.sourceAuthority" required placeholder="e.g. SEBI order WTM/AB/2026/123 dated 10-11-2026" /></div>
          <div class="ao-field"><label for="eff">Effective from</label><input id="eff" class="ao-input" type="date" name="eff" [(ngModel)]="form.effectiveFrom" required /></div>
          <div class="ao-field"><label for="note">Note (optional)</label><input id="note" class="ao-input" name="note" maxlength="500" [(ngModel)]="form.note" /></div>
          <div class="ao-field"><label for="file">File</label>
            <input id="file" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" (change)="pick($event)" /></div>
          <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || !file || !form.sourceType || !form.sourceAuthority || !form.effectiveFrom">
            @if (busy()) { Checking file… } @else { Upload and preview }</button></div>
        </form>
      }
    }

    @case ('lists') {
      <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Uploaded lists">
        <table class="ao-table"><thead><tr><th scope="col">Version</th><th scope="col">Source</th><th scope="col">Status</th><th scope="col" class="num">PANs</th>
          <th scope="col" class="num">Rejected</th><th scope="col">Uploaded</th><th scope="col">Activated</th><th scope="col" class="num">Hits</th><th scope="col"></th></tr></thead>
          <tbody>@for (l of lists(); track l.id) {
            <tr><td><strong>v{{ l.version }}</strong>@if (l.previousVersion) { <br /><span class="small muted">replaced v{{ l.previousVersion }}</span> }</td>
              <td>{{ sourceLabel(l.sourceType) }}<br /><span class="small muted">{{ l.sourceAuthority }}</span><br /><span class="small muted">effective {{ l.effectiveFrom | inDate }}</span></td>
              <td><span class="chip" [class]="'chip ' + chip(l.status)">{{ l.status | label }}</span>@if (l.archivedAt) { <br /><span class="small muted">{{ l.archivedAt | inDateTime }}</span> }</td>
              <td class="num">{{ l.validRows }}</td><td class="num">{{ l.invalidRows + l.duplicateRows }}</td>
              <td class="small">{{ l.uploadedBy }}<br />{{ l.uploadedAt | inDateTime }}<br /><span class="muted">{{ l.fileName }}</span></td>
              <td class="small">@if (l.activatedAt) { {{ l.activatedBy }}<br />{{ l.activatedAt | inDateTime }} } @else { — }</td>
              <td class="num">{{ l.hits }}</td>
              <td><div class="ao-row wrap">
                <button class="ao-btn ghost sm" (click)="showEntries(l)">Entries</button>
                @if (canManage()) {
                  <button class="ao-btn ghost sm" (click)="original(l)">File</button>
                  @if (l.invalidRows + l.duplicateRows > 0) { <button class="ao-btn ghost sm" (click)="rejectedReport(l)">Rejected</button> }
                  @if (l.status === 'PENDING') { <button class="ao-btn sm" (click)="confirm(l)">Confirm</button><button class="ao-btn ghost sm" (click)="discard(l)">Discard</button> }
                }</div></td></tr>
          } @empty { <tr><td colspan="9" class="muted">No lists uploaded yet.</td></tr> }</tbody></table>
      </div>
      @if (entriesOf(); as l) {
        <section class="ao-card ao-stack tight mt-16" aria-labelledby="en">
          <div class="ao-row between wrap"><h2 id="en" class="h mb-0">Entries · v{{ l.version }} · {{ sourceLabel(l.sourceType) }}</h2>
            <button class="ao-btn ghost sm" (click)="entriesOf.set(null)">Close</button></div>
          <form class="ao-row wrap" (ngSubmit)="loadEntries(0)" role="search">
            <label class="sr-only" for="q">Search by full PAN or name</label>
            <input id="q" class="ao-input" name="q" [(ngModel)]="query" placeholder="Full PAN or part of the name" style="max-width:320px" />
            <button class="ao-btn sm" type="submit">Search</button>
          </form>
          <div class="table-wrap" tabindex="0" role="region" aria-label="List entries">
            <table class="ao-table small"><thead><tr><th scope="col" class="num">Row</th><th scope="col">PAN</th><th scope="col">Name</th><th scope="col">Restriction</th>
              <th scope="col">Order</th><th scope="col">Valid until</th><th scope="col">In force</th></tr></thead>
              <tbody>@for (e of entries(); track e.id) {
                <tr><td class="num">{{ e.rowNo }}</td><td class="mono">{{ e.pan }}</td><td>{{ e.name }}</td>
                  <td><span class="chip" [class.error]="e.restrictionType === 'BLOCK'" [class.warning]="e.restrictionType === 'REVIEW'">{{ e.restrictionType | label }}</span></td>
                  <td>{{ e.orderReference || '—' }}</td><td>{{ e.validUntil ? (e.validUntil | inDate) : 'No expiry' }}</td>
                  <td>@if (e.inForce) { Yes } @else { <span class="muted">No · {{ e.revoked ? 'revoked' : 'expired' }}</span> }</td></tr>
              } @empty { <tr><td colspan="7" class="muted">No entries found.</td></tr> }</tbody></table></div>
          <div class="ao-row between"><span class="small muted">{{ entryTotal() }} entries · page {{ entryPage() + 1 }}</span>
            <span class="ao-row"><button class="ao-btn ghost sm" [disabled]="entryPage() === 0" (click)="loadEntries(entryPage() - 1)">Previous</button>
              <button class="ao-btn ghost sm" [disabled]="(entryPage() + 1) * 50 >= entryTotal()" (click)="loadEntries(entryPage() + 1)">Next</button></span></div>
        </section>
      }
    }

    @case ('hits') {
      <div class="ao-row mt-16 wrap" role="group" aria-label="Filter hits">
        @for (f of hitFilters; track f[0]) { <button class="ao-btn sm" [class.secondary]="hitFilter() !== f[0]" [attr.aria-pressed]="hitFilter() === f[0]" (click)="loadHits(f[0])">{{ f[1] }}</button> }
      </div>
      <div class="table-wrap mt-8" tabindex="0" role="region" aria-label="List hits">
        <table class="ao-table"><thead><tr><th scope="col">Application</th><th scope="col">PAN</th><th scope="col">List</th><th scope="col">Action</th>
          <th scope="col">Stage</th><th scope="col">Detected</th><th scope="col">Resolution</th><th scope="col"></th></tr></thead>
          <tbody>@for (h of hits(); track h.id) {
            <tr><td><a [routerLink]="['/admin/applications', h.applicationId]">{{ h.appNo }}</a><br /><span class="small muted">{{ h.applicationStatus | label }}@if (h.applicationBlocked) { · blocked }</span></td>
              <td class="mono">{{ h.pan }}</td>
              <td class="small">v{{ h.listVersion }} · {{ sourceLabel(h.sourceType) }}</td>
              <td><span [class]="'chip ' + chip(h.actionTaken)">{{ h.actionTaken | label }}</span>@if (h.attempts > 1) { <br /><span class="small muted">{{ h.attempts }} attempts</span> }</td>
              <td class="small">{{ h.stage | label }}</td>
              <td class="small">{{ h.detectedAt | inDateTime }}</td>
              <td class="small"><span [class]="'chip ' + chip(h.resolutionStatus)">{{ h.resolutionStatus | label }}</span>
                @if (h.resolvedBy) { <br />{{ h.resolvedBy }} · {{ h.resolvedAt | inDateTime }}<br /><span class="muted">{{ h.resolutionNote }}</span> }</td>
              <td>@if (canManage() && (h.resolutionStatus === 'OPEN' || h.resolutionStatus === 'CONFIRMED')) { <button class="ao-btn ghost sm" (click)="startResolve(h)">Resolve</button> }</td></tr>
          } @empty { <tr><td colspan="8" class="muted">No hits.</td></tr> }</tbody></table>
      </div>
      @if (resolving(); as h) {
        <form class="ao-card ao-stack tight mt-16" (ngSubmit)="resolve()" aria-labelledby="rs">
          <h2 id="rs" class="h mb-0">Resolve hit · {{ h.appNo }} · {{ h.pan }}</h2>
          <fieldset class="ao-stack tight"><legend class="small">Decision</legend>
            @if (h.resolutionStatus === 'OPEN') {
              <label class="ao-row"><input type="radio" name="dec" value="CONFIRMED" [(ngModel)]="decision" /> Confirmed: the restriction applies (keep the application blocked; reject or close it)</label> }
            <label class="ao-row"><input type="radio" name="dec" value="CLEARED" [(ngModel)]="decision" /> Cleared: not the restricted person / list error (lifts the block)</label>
          </fieldset>
          <div class="ao-field"><label for="rn">Reason (required)</label><textarea id="rn" class="ao-textarea" name="rn" maxlength="1000" [(ngModel)]="note"></textarea></div>
          <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || !decision || !note.trim()">Save decision</button>
            <button class="ao-btn ghost sm" type="button" (click)="resolving.set(null)">Cancel</button></div>
        </form>
      }
    }

    @case ('lookup') {
      <form class="ao-card ao-stack tight mt-16" (ngSubmit)="lookup()" aria-labelledby="lk" autocomplete="off">
        <h2 id="lk" class="h mb-0">Is a PAN on an active list?</h2>
        <div class="ao-field"><label for="lp">PAN</label><input id="lp" class="ao-input mono" name="lp" maxlength="10" [(ngModel)]="lookupPan" style="max-width:220px;text-transform:uppercase" /></div>
        <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="lookupPan.length !== 10">Check</button></div>
        @if (lookupResult(); as r) {
          @if (r['found']) { <div class="ao-alert error" role="status"><span class="icon" aria-hidden="true">!</span><span>{{ r['pan'] }} is on active list v{{ r['listVersion'] }} ({{ sourceLabel('' + r['sourceType']) }}) as <strong>{{ r['restrictionType'] }}</strong> · {{ r['name'] }}</span></div> }
          @else { <div class="ao-alert success" role="status"><span class="icon" aria-hidden="true">✓</span><span>{{ r['pan'] }} is not on any active list.</span></div> }
        }
      </form>
    }
  }
  `,
  styles: [`
    .rp-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
    .rp-stats .big { font-size: 1.6rem; font-weight: 700; }
    .rp-stats .chip { margin: 2px 4px 0 0; }
  `],
})
export class RestrictedPansComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly sources = SOURCES;
  readonly hitFilters: [string, string][] = [['OPEN', 'Open'], ['CONFIRMED', 'Confirmed'], ['CLEARED', 'Cleared'], ['', 'All']];
  readonly summary = signal<RpSummary | null>(null);
  readonly tab = signal('lists');
  readonly lists = signal<RpList[]>([]);
  readonly preview = signal<RpPreview | null>(null);
  readonly entriesOf = signal<RpList | null>(null);
  readonly entries = signal<RpEntry[]>([]);
  readonly entryTotal = signal(0);
  readonly entryPage = signal(0);
  readonly hits = signal<RpHit[]>([]);
  readonly hitFilter = signal('OPEN');
  readonly resolving = signal<RpHit | null>(null);
  readonly lookupResult = signal<Record<string, unknown> | null>(null);
  readonly busy = signal(false);
  form = { sourceType: '', sourceAuthority: '', effectiveFrom: new Date().toISOString().substring(0, 10), note: '' };
  file: File | null = null;
  query = '';
  decision = '';
  note = '';
  lookupPan = '';

  canManage(): boolean { return this.session.hasPermission('RESTRICTED_PAN_MANAGE'); }
  tabs(): [string, string][] {
    const t: [string, string][] = [['lists', 'Lists & history'], ['hits', 'Hits'], ['lookup', 'Look up a PAN']];
    return this.canManage() ? [['upload', 'Upload'], ...t] : t;
  }
  sourceLabel(s: string): string { return SOURCE_LABEL[s] ?? s; }
  chip(s: string): string { return statusChip(s); }

  ngOnInit(): void {
    this.refresh();
  }

  open(tab: string): void {
    this.tab.set(tab);
    if (tab === 'hits') this.loadHits(this.hitFilter());
    if (tab === 'lists') this.loadLists();
  }

  refresh(): void {
    this.api.get<RpSummary>('/admin/restricted-pans/summary').subscribe({ next: s => this.summary.set(s), error: e => this.toast.error(apiError(e).message) });
    this.loadLists();
  }

  loadLists(): void {
    this.api.get<RpList[]>('/admin/restricted-pans/lists').subscribe({
      next: l => {
        this.lists.set(l);
        const pending = l.find(x => x.status === 'PENDING');
        if (pending && !this.preview() && this.canManage()) {
          this.preview.set({ list: pending, rejected: [], warnings: ['This upload has not been confirmed yet.'] });
        }
      },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  pick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.file = input.files && input.files.length ? input.files[0] : null;
    if (this.file && this.file.size > 5 * 1024 * 1024) {
      this.toast.error('Files can be up to 5 MB');
      this.file = null;
      input.value = '';
    }
  }

  upload(): void {
    if (!this.file) return;
    const fd = new FormData();
    fd.append('file', this.file);
    fd.append('sourceType', this.form.sourceType);
    fd.append('sourceAuthority', this.form.sourceAuthority.trim());
    fd.append('effectiveFrom', this.form.effectiveFrom);
    if (this.form.note.trim()) fd.append('note', this.form.note.trim());
    this.busy.set(true);
    this.api.upload<RpPreview>('/admin/restricted-pans/lists', fd).subscribe({
      next: ev => {
        if (ev.type === HttpEventType.Response && ev.body) {
          this.busy.set(false);
          this.preview.set(ev.body);
          this.refresh();
        }
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  confirm(l: RpList): void {
    if (!confirm(`Activate v${l.version} (${l.validRows} PANs)? The current active ${this.sourceLabel(l.sourceType)} list will be archived.`)) return;
    this.busy.set(true);
    this.api.post<RpList>(`/admin/restricted-pans/lists/${l.id}/confirm`).subscribe({
      next: a => { this.busy.set(false); this.preview.set(null); this.toast.show(`List v${a.version} is now active`); this.tab.set('lists'); this.refresh(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  discard(l: RpList): void {
    this.busy.set(true);
    this.api.post<RpList>(`/admin/restricted-pans/lists/${l.id}/discard`).subscribe({
      next: () => { this.busy.set(false); this.preview.set(null); this.toast.show('Upload discarded'); this.refresh(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  showEntries(l: RpList): void {
    this.entriesOf.set(l);
    this.query = '';
    this.loadEntries(0);
  }

  loadEntries(page: number): void {
    const l = this.entriesOf();
    if (!l) return;
    this.api.get<{ items: RpEntry[]; total: number; page: number }>(`/admin/restricted-pans/lists/${l.id}/entries`, { q: this.query.trim(), page, size: 50 }).subscribe({
      next: p => { this.entries.set(p.items); this.entryTotal.set(p.total); this.entryPage.set(p.page); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  original(l: RpList): void {
    this.api.blob(`/admin/restricted-pans/lists/${l.id}/file`).subscribe({ next: b => openBlob(b, l.fileName, true), error: e => this.toast.error(apiError(e).message) });
  }

  rejectedReport(l: RpList): void {
    this.api.blob(`/admin/restricted-pans/lists/${l.id}/rejected`).subscribe({ next: b => openBlob(b, `rejected-rows-v${l.version}.csv`, true), error: e => this.toast.error(apiError(e).message) });
  }

  loadHits(status: string): void {
    this.hitFilter.set(status);
    this.api.get<RpHit[]>('/admin/restricted-pans/hits', { status }).subscribe({ next: h => this.hits.set(h), error: e => this.toast.error(apiError(e).message) });
  }

  startResolve(h: RpHit): void {
    this.resolving.set(h);
    this.decision = '';
    this.note = '';
  }

  resolve(): void {
    const h = this.resolving();
    if (!h) return;
    this.busy.set(true);
    this.api.post<RpHit>(`/admin/restricted-pans/hits/${h.id}/resolve`, { decision: this.decision, note: this.note.trim() }).subscribe({
      next: () => { this.busy.set(false); this.resolving.set(null); this.toast.show('Decision saved'); this.loadHits(this.hitFilter()); this.refresh(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  lookup(): void {
    this.api.post<Record<string, unknown>>('/admin/restricted-pans/lookup', { pan: this.lookupPan.trim().toUpperCase() }).subscribe({
      next: r => this.lookupResult.set(r), error: e => this.toast.error(apiError(e).message),
    });
  }
}

/** Banner on the review and Applicant 360 screens when a PAN of the application matched a restricted list. */
@Component({
  selector: 'ao-restricted-hits',
  imports: [RouterLink, IndianDateTimePipe, LabelPipe],
  template: `
  @if (hits().length) {
    <section class="ao-alert error mt-8" role="alert" aria-label="Restricted PAN list match">
      <span class="icon" aria-hidden="true">!</span>
      <div class="ao-stack tight">
        <strong>PAN found on a restricted list</strong>
        @for (h of hits(); track h.id) {
          <span class="small">{{ h.pan }} · list v{{ h.listVersion }} ({{ sourceLabel(h.sourceType) }}) · {{ h.actionTaken | label }} at {{ h.stage | label }} · {{ h.detectedAt | inDateTime }}
            · <strong>{{ h.resolutionStatus | label }}</strong>@if (h.resolutionNote) { : {{ h.resolutionNote }} }</span>
        }
        @if (blocked()) { <span class="small">The application cannot be approved while a blocking hit is open or confirmed.</span> }
        @if (canOpen) { <a class="small" routerLink="/admin/restricted-pans">Open Restricted PANs</a> }
      </div>
    </section>
  }
  `,
})
export class RestrictedHitsComponent implements OnInit {
  @Input({ required: true }) appId!: string;
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  readonly hits = signal<RpHit[]>([]);
  canOpen = false;

  ngOnInit(): void {
    this.canOpen = this.session.hasPermission('RESTRICTED_PAN_VIEW');
    this.api.get<RpHit[]>(`/admin/applications/${this.appId}/restricted-pan-hits`).subscribe({ next: h => this.hits.set(h), error: () => this.hits.set([]) });
  }

  blocked(): boolean { return this.hits().some(h => h.actionTaken === 'BLOCKED' && h.resolutionStatus !== 'CLEARED'); }
  sourceLabel(s: string): string { return SOURCE_LABEL[s] ?? s; }
}
