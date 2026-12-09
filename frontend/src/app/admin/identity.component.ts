import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';

interface SourceView { source: string; label: string; name: string; provider: string; capturedAt: string; providerRef?: string; aadhaar?: string; attempts: number; status: string; score?: number; }
interface ComparisonView {
  id: number; sourceA: string; sourceB: string; labelA: string; labelB: string; nameA: string; nameB: string; score?: number; band: string;
  identityPair: boolean; reason: string; recommendation: string; exceptionId?: string; exceptionRef?: string; exceptionStatus?: string;
  canRaise: boolean; evidenceRequired: boolean;
}
interface PersonView { key: string; label: string; sources: SourceView[]; comparisons: ComparisonView[]; }
interface ActionView { action: string; actorName: string; actorRole?: string; note?: string; at: string; }
export interface ExceptionView {
  id: string; exceptionRef: string; appNo: string; applicationId: string; applicationStatus: string; customerRef?: string; pan?: string; person: string;
  sourceA: string; sourceB: string; nameA?: string; nameB?: string; score?: number; severity: string; status: string; detectedAt: string;
  raisedBy?: string; raisedByRole?: string; remarks?: string; evidence: string[]; notificationStatus: string; decidedBy?: string; decidedAt?: string;
  decisionNote?: string; history: ActionView[];
}
interface Panel {
  blocked: boolean; overall: string; ruleVersion: string; stage?: string; evaluatedAt?: string; persons: PersonView[];
  exceptions: ExceptionView[]; attempts: { person: string; source: string; name: string; provider: string; providerRef?: string; capturedAt: string }[];
  documents: { id: string; docType: string }[];
}

const SRC: Record<string, string> = { PAN: 'PAN', ENTITY_PAN: 'Entity PAN', BANK: 'Bank', AADHAAR: 'Aadhaar', KRA: 'KRA', VKYC: 'Video KYC / IPV', ESIGN: 'e-Sign' };
export function bandChip(b: string): string {
  return ({ EXACT: 'success', ACCEPTABLE: 'success', REFERENCE: 'outline', POTENTIAL: 'warning', SIGNIFICANT: 'error', CRITICAL: 'error', UNABLE: 'outline',
    BLOCKED: 'error', PENDING_APPROVAL: 'warning', APPROVED: 'success', REJECTED: 'error' } as Record<string, string>)[b] ?? 'outline';
}
export function bandLabel(b: string): string {
  return ({ EXACT: '✓ Exact match', ACCEPTABLE: '✓ Acceptable variation', REFERENCE: 'Reference', POTENTIAL: '⚠ Potential mismatch',
    SIGNIFICANT: '✕ Significant mismatch', CRITICAL: '✕ Critical identity mismatch', UNABLE: '? Unable to verify' } as Record<string, string>)[b] ?? b;
}

/** What the review screen needs to know: pairs still needing an exception, exceptions waiting for the Ops Head. */
export interface IdentityState { blocked: boolean; needException: string[]; pending: string[]; }

/** "KYC Identity Verification & Name Matching" on the review and Applicant 360 screens. */
@Component({
  selector: 'ao-identity-panel',
  imports: [FormsModule, IndianDateTimePipe, LabelPipe],
  template: `
  @if (panel(); as p) {
    <section id="identity-panel" class="ao-card ao-stack tight" aria-labelledby="idh" tabindex="-1">
      <div class="ao-row between wrap">
        <h2 id="idh" class="h mb-0">KYC Identity Verification &amp; Name Matching</h2>
        <span class="ao-row"><span [class]="'chip ' + chip(p.overall)">{{ band(p.overall) }}</span>
          @if (canRaise()) { <button class="ao-btn ghost sm" type="button" (click)="reevaluate()">Re-check</button> }</span>
      </div>
      @if (p.blocked) {
        <div class="ao-alert error" role="alert"><span class="icon" aria-hidden="true">!</span>
          <span><strong>KYC exception: critical identity mismatch.</strong> The sources belong to different persons. The application was stopped and cannot be verified or approved by anyone; reject it.</span></div>
      }
      <p class="small muted mb-0">Names as received from each source (never altered). Rule {{ p.ruleVersion }}@if (p.evaluatedAt) { · checked {{ p.evaluatedAt | inDateTime }} ({{ p.stage | label }}) }.
        Scores are a reviewer aid, not proof of identity.</p>
      @for (person of p.persons; track person.key) {
        <h3 class="small mb-0 mt-8">{{ person.label }}</h3>
        <div class="table-wrap" tabindex="0" role="region" [attr.aria-label]="'Names of ' + person.label">
          <table class="ao-table small"><thead><tr><th scope="col">Verification source</th><th scope="col">Name received</th><th scope="col">Status</th>
            <th scope="col">Received</th><th scope="col">Reference</th></tr></thead>
            <tbody>@for (s of person.sources; track s.source) {
              <tr><td>{{ s.label }}@if (s.attempts > 1) { <br /><span class="muted">{{ s.attempts }} responses</span> }</td>
                <td><strong>{{ s.name }}</strong>@if (s.aadhaar) { <br /><span class="muted mono">{{ s.aadhaar }}</span> }</td>
                <td><span [class]="'chip ' + chip(s.status)">{{ band(s.status) }}</span>@if (s.score !== null && s.score !== undefined) { <br /><span class="muted">score {{ s.score }}</span> }</td>
                <td>{{ s.capturedAt | inDateTime }}<br /><span class="muted">{{ s.provider }}</span></td>
                <td class="mono">{{ s.providerRef || '—' }}</td></tr>
            }</tbody></table></div>
        @if (person.comparisons.length) {
          <div class="table-wrap" tabindex="0" role="region" [attr.aria-label]="'Comparisons of ' + person.label">
            <table class="ao-table small"><caption class="small" style="text-align:left;padding:6px 12px">Detailed comparison</caption>
              <thead><tr><th scope="col">Pair</th><th scope="col">Names</th><th scope="col" class="num">Score</th><th scope="col">Result</th><th scope="col">Recommendation</th><th scope="col"></th></tr></thead>
              <tbody>@for (c of person.comparisons; track c.id) {
                <tr><td>{{ c.labelA }} vs {{ c.labelB }}</td>
                  <td>{{ c.nameA }}<br />{{ c.nameB }}</td>
                  <td class="num">{{ c.score ?? '—' }}</td>
                  <td><span [class]="'chip ' + chip(c.band)">{{ band(c.band) }}</span><br /><span class="muted">{{ c.reason }}</span>
                    @if (c.exceptionRef) { <br /><span [class]="'chip ' + chip(c.exceptionStatus || '')">{{ c.exceptionRef }} · {{ c.exceptionStatus | label }}</span> }</td>
                  <td>{{ c.recommendation }}</td>
                  <td>@if (c.canRaise && canRaise()) { <button class="ao-btn ghost sm" type="button" (click)="startRaise(c)">Raise exception</button> }</td></tr>
              }</tbody></table></div>
        }
      }
      @if (!p.persons.length) { <p class="small muted mb-0">No verification names received yet.</p> }

      @if (raising(); as c) {
        <form class="ao-card ao-stack tight" (ngSubmit)="raise()" aria-labelledby="rx">
          <h3 id="rx" class="small mb-0">Raise exception · {{ c.labelA }} vs {{ c.labelB }} ({{ band(c.band) }})</h3>
          <p class="small mb-0">{{ c.nameA }} ↔ {{ c.nameB }}. The Ops Head is emailed and must approve before the application can be verified.</p>
          <div class="ao-field"><label for="rxr">Remarks (why the difference is acceptable)</label>
            <textarea id="rxr" class="ao-textarea" name="rxr" maxlength="2000" [(ngModel)]="remarks"></textarea></div>
          <fieldset class="ao-stack tight"><legend class="small">Supporting evidence @if (c.evidenceRequired) { <strong>(required)</strong> } @else { (optional) }</legend>
            @for (d of p.documents; track d.id) {
              <label class="ao-row small"><input type="checkbox" [checked]="evidence.has(d.id)" (change)="toggle(d.id)" /> {{ d.docType | label }}</label>
            } @empty { <span class="small muted">No documents on this application.</span> }
          </fieldset>
          <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || remarks.trim().length < 10 || (c.evidenceRequired && !evidence.size)">Send to Ops Head</button>
            <button class="ao-btn ghost sm" type="button" (click)="raising.set(null)">Cancel</button></div>
        </form>
      }

      @if (p.exceptions.length) {
        <h3 class="small mb-0 mt-8">Exceptions</h3>
        <ul class="plain small">@for (e of p.exceptions; track e.id) {
          <li class="ao-stack tight" style="padding:6px 0;border-top:1px solid var(--ao-line)">
            <span><strong>{{ e.exceptionRef }}</strong> · {{ src(e.sourceA) }} vs {{ src(e.sourceB) }} · <span [class]="'chip ' + chip(e.severity)">{{ e.severity | label }}</span>
              <span [class]="'chip ' + chip(e.status)">{{ e.status | label }}</span> · mail {{ e.notificationStatus | label }}</span>
            @for (h of e.history; track $index) { <span class="muted">{{ h.at | inDateTime }} · {{ h.action | label }} · {{ h.actorName }}@if (h.actorRole) { ({{ h.actorRole }}) }@if (h.note) { · {{ h.note }} }</span> }
            @for (ev of e.evidence; track ev) { <button class="ao-btn ghost sm" type="button" style="align-self:flex-start" (click)="openDoc(ev)">Evidence: {{ ev.split('|')[1] | label }}</button> }
            @if (e.remarks) { <span>Remarks: {{ e.remarks }}</span> }
            @if (e.status === 'PENDING_APPROVAL' && canApprove()) {
              <form class="ao-row wrap" style="align-items:flex-end" (ngSubmit)="decide(e)">
                <div class="ao-field" style="flex:1;min-width:200px"><label [for]="'dn' + e.id">Decision note (required)</label>
                  <input [id]="'dn' + e.id" class="ao-input" [name]="'dn' + e.id" [(ngModel)]="notes[e.id]" maxlength="1000" /></div>
                <button class="ao-btn sm" type="submit" (click)="choice = 'APPROVE'" [disabled]="busy() || !(notes[e.id] || '').trim()">✓ Approve exception</button>
                <button class="ao-btn ghost sm" type="submit" (click)="choice = 'REJECT'" [disabled]="busy() || !(notes[e.id] || '').trim()">✕ Reject</button>
              </form>
              <span class="muted">You cannot approve an exception you raised yourself.</span>
            }
          </li>
        }</ul>
      }

      @if (p.attempts.length > 1) {
        <details class="small"><summary>All responses received ({{ p.attempts.length }})</summary>
          <ul class="plain">@for (a of p.attempts; track $index) { <li>{{ a.capturedAt | inDateTime }} · {{ a.person }} · {{ a.source }} · <strong>{{ a.name }}</strong> · {{ a.provider }} {{ a.providerRef || '' }}</li> }</ul>
        </details>
      }
    </section>
  } @else if (failed()) {
    <section class="ao-card"><p class="small muted mb-0">Identity matching could not be loaded.</p></section>
  }
  `,
})
export class IdentityPanelComponent implements OnInit {
  @Input({ required: true }) appId!: string;
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly panel = signal<Panel | null>(null);
  readonly failed = signal(false);
  readonly raising = signal<ComparisonView | null>(null);
  readonly busy = signal(false);
  @Output() readonly state = new EventEmitter<IdentityState>();
  remarks = '';
  evidence = new Set<string>();
  notes: Record<string, string> = {};
  choice: 'APPROVE' | 'REJECT' = 'APPROVE';

  canRaise(): boolean { return this.session.hasPermission('IDENTITY_EXCEPTION_RAISE'); }
  canApprove(): boolean { return this.session.hasPermission('IDENTITY_EXCEPTION_APPROVE'); }

  /** Ops Head: approve or reject an exception right here (same rules as the exception register). */
  decide(e: ExceptionView): void {
    const note = (this.notes[e.id] || '').trim();
    if (!note) return;
    this.busy.set(true);
    this.api.post<ExceptionView>(`/admin/identity-exceptions/${e.id}/decision`, { decision: this.choice, note }).subscribe({
      next: x => { this.busy.set(false); this.toast.show(`${x.exceptionRef} ${this.choice === 'APPROVE' ? 'approved' : 'rejected'}`); this.load(); },
      error: err => { this.busy.set(false); this.toast.error(apiError(err).message); },
    });
  }

  private emit(p: Panel): void {
    const needException: string[] = [];
    for (const person of p.persons) {
      for (const c of person.comparisons) {
        if (c.canRaise && (!c.exceptionStatus || c.exceptionStatus === 'REJECTED' || c.exceptionStatus === 'WITHDRAWN')) needException.push(`${c.labelA} vs ${c.labelB}`);
      }
    }
    const pending = p.exceptions.filter(e => e.status === 'PENDING_APPROVAL').map(e => e.exceptionRef);
    this.state.emit({ blocked: p.blocked, needException: [...new Set(needException)], pending });
  }
  chip(b: string): string { return bandChip(b); }
  band(b: string): string { return bandLabel(b); }
  src(s: string): string { return SRC[s] ?? s; }

  ngOnInit(): void {
    if (!this.session.hasPermission('IDENTITY_VIEW')) return;
    this.load();
  }

  load(): void {
    this.api.get<Panel>(`/admin/applications/${this.appId}/identity`).subscribe({ next: p => { this.panel.set(p); this.emit(p); }, error: () => this.failed.set(true) });
  }

  reevaluate(): void {
    this.api.post<Panel>(`/admin/applications/${this.appId}/identity/evaluate`).subscribe({
      next: p => { this.panel.set(p); this.emit(p); this.toast.show('Names compared again'); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  startRaise(c: ComparisonView): void {
    this.raising.set(c);
    this.remarks = '';
    this.evidence = new Set();
  }

  toggle(id: string): void {
    if (this.evidence.has(id)) this.evidence.delete(id); else this.evidence.add(id);
  }

  raise(): void {
    const c = this.raising();
    if (!c) return;
    this.busy.set(true);
    this.api.post<ExceptionView>(`/admin/applications/${this.appId}/identity/exceptions`,
      { comparisonId: c.id, remarks: this.remarks.trim(), evidenceDocumentIds: [...this.evidence] }).subscribe({
      next: e => { this.busy.set(false); this.raising.set(null); this.toast.show(`Exception ${e.exceptionRef} sent to the Ops Head`); this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  openDoc(ev: string): void {
    const id = ev.split('|')[0];
    this.api.blob(`/admin/applications/${this.appId}/documents/${id}/content`).subscribe({ next: b => openBlob(b, ev.split('|')[1]), error: e => this.toast.error(apiError(e).message) });
  }
}

/** KYC Identity Exception Register with filters; the Ops Head approves or rejects from here. */
@Component({
  selector: 'ao-identity-exceptions',
  imports: [FormsModule, RouterLink, IndianDateTimePipe, LabelPipe],
  template: `
  <h1 class="mb-0">Identity exceptions</h1>
  <p class="muted">KYC Identity Exception Register: every name mismatch raised by a maker / checker or stopped by the system. Critical mismatches cannot be approved.</p>
  <form class="ao-card ao-row wrap" (ngSubmit)="load()" aria-label="Filters" style="align-items:flex-end">
    <div class="ao-field"><label for="f1">From</label><input id="f1" class="ao-input" type="date" name="f1" [(ngModel)]="f.from" /></div>
    <div class="ao-field"><label for="f2">To</label><input id="f2" class="ao-input" type="date" name="f2" [(ngModel)]="f.to" /></div>
    <div class="ao-field"><label for="f3">Severity</label><select id="f3" class="ao-select" name="f3" [(ngModel)]="f.severity">
      <option value="">All</option><option value="POTENTIAL">Potential</option><option value="SIGNIFICANT">Significant</option><option value="CRITICAL">Critical</option></select></div>
    <div class="ao-field"><label for="f4">Approval status</label><select id="f4" class="ao-select" name="f4" [(ngModel)]="f.status">
      <option value="">All</option><option value="PENDING_APPROVAL">Pending approval</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="BLOCKED">Blocked (critical)</option></select></div>
    <div class="ao-field"><label for="f5">Exception type</label><select id="f5" class="ao-select" name="f5" [(ngModel)]="f.category">
      <option value="">All</option>@for (c of categories; track c[0]) { <option [value]="c[0]">{{ c[1] }}</option> }</select></div>
    <div class="ao-field"><label for="f6">Application status</label><select id="f6" class="ao-select" name="f6" [(ngModel)]="f.applicationStatus">
      <option value="">All</option>@for (s of appStatuses; track s) { <option [value]="s">{{ s | label }}</option> }</select></div>
    <div class="ao-field"><label for="f7">Maker / checker / approver</label><input id="f7" class="ao-input" name="f7" [(ngModel)]="f.user" placeholder="Name" /></div>
    <button class="ao-btn sm" type="submit">Apply</button>
  </form>
  <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Identity exceptions">
    <table class="ao-table"><thead><tr><th scope="col">Exception</th><th scope="col">Application</th><th scope="col">Mismatch</th><th scope="col">Names</th>
      <th scope="col">Raised</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
      <tbody>@for (e of items(); track e.id) {
        <tr [class.sel]="e.exceptionRef === highlight"><td><strong>{{ e.exceptionRef }}</strong><br /><span class="small muted">{{ e.detectedAt | inDateTime }}</span></td>
          <td><a [routerLink]="['/admin/applications', e.applicationId]">{{ e.appNo }}</a><br /><span class="small muted">{{ e.applicationStatus | label }} · {{ e.pan || '—' }}</span><br /><span class="small muted">{{ e.person }}</span></td>
          <td>{{ src(e.sourceA) }} vs {{ src(e.sourceB) }}<br /><span [class]="'chip ' + chip(e.severity)">{{ e.severity | label }}</span>@if (e.score) { <span class="small muted"> score {{ e.score }}</span> }</td>
          <td class="small">{{ e.nameA }}<br />{{ e.nameB }}</td>
          <td class="small">{{ e.raisedBy }}@if (e.raisedByRole) { ({{ e.raisedByRole }}) }<br /><span class="muted">{{ e.remarks }}</span></td>
          <td class="small"><span [class]="'chip ' + chip(e.status)">{{ e.status | label }}</span><br />mail {{ e.notificationStatus | label }}
            @if (e.decidedBy) { <br />{{ e.decidedBy }} · {{ e.decidedAt | inDateTime }}<br /><span class="muted">{{ e.decisionNote }}</span> }</td>
          <td>@if (canDecide() && e.status === 'PENDING_APPROVAL') { <button class="ao-btn ghost sm" (click)="startDecide(e)">Decide</button> }
            <button class="ao-btn ghost sm" (click)="open.set(open() === e.id ? null : e.id)">History</button></td></tr>
        @if (open() === e.id) {
          <tr><td colspan="7"><ul class="plain small">@for (h of e.history; track $index) {
            <li>{{ h.at | inDateTime }} · <strong>{{ h.action | label }}</strong> · {{ h.actorName }}@if (h.actorRole) { ({{ h.actorRole }}) }@if (h.note) { · {{ h.note }} }</li> }</ul></td></tr>
        }
      } @empty { <tr><td colspan="7" class="muted">No exceptions for these filters.</td></tr> }</tbody></table>
  </div>
  @if (deciding(); as e) {
    <form class="ao-card ao-stack tight mt-16" (ngSubmit)="decide()" aria-labelledby="dd">
      <h2 id="dd" class="h mb-0">Decide {{ e.exceptionRef }} · {{ e.appNo }}</h2>
      <p class="small mb-0">{{ src(e.sourceA) }}: <strong>{{ e.nameA }}</strong> · {{ src(e.sourceB) }}: <strong>{{ e.nameB }}</strong> ({{ e.severity | label }})</p>
      <p class="small mb-0">Raised by {{ e.raisedBy }}: {{ e.remarks }}</p>
      @for (ev of e.evidence; track ev) { <button class="ao-btn ghost sm" type="button" style="align-self:flex-start" (click)="openDoc(e, ev)">Evidence: {{ ev.split('|')[1] | label }}</button> }
      <fieldset class="ao-row"><legend class="small">Decision</legend>
        <label class="ao-row"><input type="radio" name="dec" value="APPROVE" [(ngModel)]="decision" /> Approve exception</label>
        <label class="ao-row"><input type="radio" name="dec" value="REJECT" [(ngModel)]="decision" /> Reject</label></fieldset>
      <div class="ao-field"><label for="dn">Reason (required)</label><textarea id="dn" class="ao-textarea" name="dn" maxlength="2000" [(ngModel)]="note"></textarea></div>
      <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || !decision || !note.trim()">Save decision</button>
        <button class="ao-btn ghost sm" type="button" (click)="deciding.set(null)">Cancel</button></div>
    </form>
  }
  `,
  styles: [`tr.sel td { background: var(--ao-brand-tint); }`],
})
export class IdentityExceptionsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  readonly items = signal<ExceptionView[]>([]);
  readonly deciding = signal<ExceptionView | null>(null);
  readonly open = signal<string | null>(null);
  readonly busy = signal(false);
  readonly categories: [string, string][] = [['PAN_BANK', 'PAN vs Bank'], ['PAN_AADHAAR', 'PAN vs Aadhaar'], ['PAN_KRA', 'PAN vs KRA'],
    ['BANK_AADHAAR', 'Bank vs Aadhaar'], ['AADHAAR_KRA', 'Aadhaar vs KRA'], ['PAN_VKYC', 'PAN vs Video KYC'], ['PAN_ESIGN', 'PAN vs e-Sign'],
    ['VKYC_ESIGN', 'Video KYC vs e-Sign'], ['AADHAAR_ESIGN', 'Aadhaar vs e-Sign'], ['ENTITY_PAN_BANK', 'Entity PAN vs Bank']];
  readonly appStatuses = ['IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'ON_HOLD', 'BACKOFFICE_PROCESSING', 'ACTIVE', 'REJECTED', 'CANCELLED'];
  f = { from: '', to: '', severity: '', status: '', category: '', applicationStatus: '', user: '' };
  highlight = '';
  decision = '';
  note = '';

  canDecide(): boolean { return this.session.hasPermission('IDENTITY_EXCEPTION_APPROVE'); }
  chip(b: string): string { return bandChip(b); }
  src(s: string): string { return SRC[s] ?? s; }

  ngOnInit(): void {
    this.highlight = this.route.snapshot.queryParamMap.get('ref') ?? '';
    if (!this.highlight && this.canDecide()) this.f.status = 'PENDING_APPROVAL';
    this.load();
  }

  load(): void {
    this.api.get<ExceptionView[]>('/admin/identity-exceptions', { ...this.f }).subscribe({
      next: l => {
        this.items.set(l);
        const hit = l.find(e => e.exceptionRef === this.highlight);
        if (hit && hit.status === 'PENDING_APPROVAL' && this.canDecide()) this.startDecide(hit);
      },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  startDecide(e: ExceptionView): void {
    this.deciding.set(e);
    this.decision = '';
    this.note = '';
  }

  decide(): void {
    const e = this.deciding();
    if (!e) return;
    this.busy.set(true);
    this.api.post<ExceptionView>(`/admin/identity-exceptions/${e.id}/decision`, { decision: this.decision, note: this.note.trim() }).subscribe({
      next: r => { this.busy.set(false); this.deciding.set(null); this.toast.show(`${r.exceptionRef}: ${r.status.toLowerCase()}`); this.load(); },
      error: err => { this.busy.set(false); this.toast.error(apiError(err).message); },
    });
  }

  openDoc(e: ExceptionView, ev: string): void {
    this.api.blob(`/admin/applications/${e.applicationId}/documents/${ev.split('|')[0]}/content`).subscribe({
      next: b => openBlob(b, ev.split('|')[1]), error: err => this.toast.error(apiError(err).message),
    });
  }
}
