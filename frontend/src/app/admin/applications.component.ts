import { IconComponent } from '../shared/icon.component';
import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { Applicant360, ApplicationRow, OtpChallenge, Page } from '../core/models';
import { SessionService } from '../core/session.service';
import { DurationPipe, IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';
import { Router } from '@angular/router';
import { KycEvidencePanelComponent } from './kyc-evidence-panel.component';
import { RestrictedHitsComponent } from './restricted-pan.component';
import { IdentityPanelComponent } from './identity.component';
import { DepositoryReadinessComponent } from './depository-readiness.component';

export function slaChip(s: string): string {
  return s === 'CRITICAL' ? 'error' : s === 'CROSSED' ? 'warning' : 'success';
}

export function statusChip(s: string): string {
  return ['ACTIVE', 'SUCCESS', 'COMPLETED', 'APPROVED', 'RESOLVED'].includes(s) ? 'success'
    : ['REJECTED', 'FAILED', 'CANCELLED', 'ABANDONED'].includes(s) ? 'error'
    : ['ON_HOLD', 'RETRY', 'ESCALATED', 'PENDING'].includes(s) ? 'warning' : 'info';
}

@Component({
    selector: 'ao-applications',
    imports: [IconComponent, FormsModule, RouterLink, DurationPipe, LabelPipe, IndianDateTimePipe],
    template: `
    <div class="ao-row between"><div><h1 class="mb-0">Applications</h1><p class="muted small mb-0">{{ page()?.totalItems ?? 0 }} found · sorted by {{ sort | label }} ({{ dir }})</p></div>
      @if (session.hasPermission('REPORT_EXPORT')) { <button class="ao-btn secondary sm" (click)="export()"><ao-icon name="download" [size]="18" /> Export CSV</button> }</div>
    <form class="ao-row mt-16 filters" (ngSubmit)="go(0)" aria-label="Filters">
      <input class="ao-input" name="q" [(ngModel)]="q" placeholder="App no, name, PAN/mobile last 4" aria-label="Search" />
      <select class="ao-select" name="st" [(ngModel)]="status" aria-label="Status" (change)="go(0)"><option value="">All statuses</option>
        @for (s of statuses; track s) { <option [value]="s">{{ s | label }}</option> }</select>
      <select class="ao-select" name="ct" [(ngModel)]="clientType" aria-label="Client type" (change)="go(0)"><option value="">All types</option><option value="IND">Individual</option><option value="NON_IND">Non-individual</option></select>
      <select class="ao-select" name="dp" [(ngModel)]="dp" aria-label="Depository" (change)="go(0)"><option value="">All DPs</option><option>NSDL</option><option>CDSL</option></select>
      <label class="ao-check small"><input type="checkbox" name="sla" [(ngModel)]="slaBreached" (change)="go(0)" /> SLA breached</label>
      <button class="ao-btn sm" type="submit">Search</button>
    </form>
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table">
      <table class="ao-table">
        <caption class="sr-only">Applications, {{ page()?.totalItems }} results</caption>
        <thead><tr>
          <th scope="col"><button type="button" (click)="sortBy('appNo')" [attr.aria-sort]="ariaSort('appNo')">App no</button></th>
          <th scope="col">Applicant</th><th scope="col">Type</th>
          <th scope="col"><button type="button" (click)="sortBy('currentStep')" [attr.aria-sort]="ariaSort('currentStep')">Current step</button></th>
          <th scope="col" class="num">Time on step</th><th scope="col" class="num">Total elapsed</th>
          <th scope="col" class="num"><button type="button" (click)="sortBy('failureCount')" [attr.aria-sort]="ariaSort('failureCount')">Failures</button></th>
          <th scope="col">Last error</th><th scope="col">Device</th><th scope="col">RM</th>
          <th scope="col"><button type="button" (click)="sortBy('status')" [attr.aria-sort]="ariaSort('status')">Status</button></th>
          <th scope="col"><button type="button" (click)="sortBy('createdAt')" [attr.aria-sort]="ariaSort('createdAt')">Created</button></th>
        </tr></thead>
        <tbody>
          @for (r of page()?.items ?? []; track r.applicationId) {
            <tr>
              <td><a [routerLink]="['/admin/applications', r.applicationId]" class="mono">{{ r.appNo }}</a></td>
              <td>{{ r.name }}</td><td><span class="chip" [class.dark]="r.clientType === 'NON_IND'">{{ r.clientType === 'NON_IND' ? r.subType : 'IND' }}</span> {{ r.dpType }}</td>
              <td>{{ r.currentStepTitle }}</td>
              <td class="num"><span [class]="'chip ' + slaChip(r.slaState)">{{ r.slaState === 'WITHIN' ? '✓' : r.slaState === 'CROSSED' ? '◷' : '▲' }} {{ r.onStepSeconds | duration }}</span></td>
              <td class="num">{{ r.totalSeconds | duration }}</td><td class="num">{{ r.failures }}</td>
              <td class="small">{{ r.lastError || '—' }}</td><td>{{ r.device }}</td><td>{{ r.rmName || '—' }}</td>
              <td><span [class]="'chip ' + statusChip(r.status)">{{ r.status | label }}</span></td>
              <td class="small">{{ r.createdAt | inDateTime }}</td>
            </tr>
          } @empty { <tr><td colspan="12" class="empty">No applications match these filters.</td></tr> }
        </tbody>
      </table>
    </div>
    @if (page(); as p) {
      <nav class="ao-row between mt-16" aria-label="Pagination">
        <span class="small muted">Page {{ p.page + 1 }} of {{ p.totalPages || 1 }}</span>
        <span class="ao-row"><button class="ao-btn secondary sm" (click)="go(p.page - 1)" [disabled]="p.page === 0">← Previous</button>
          <button class="ao-btn secondary sm" (click)="go(p.page + 1)" [disabled]="p.page + 1 >= p.totalPages">Next →</button></span>
      </nav>
    }`,
    styles: [`.filters .ao-select, .filters .ao-input { width: auto; min-height: 40px; }`]
})
export class ApplicationsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly session = inject(SessionService);
  readonly slaChip = slaChip;
  readonly statusChip = statusChip;
  readonly statuses = ['DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'UNDER_REVIEW', 'ON_HOLD', 'BACKOFFICE_PROCESSING', 'ACTIVE', 'REJECTED', 'CANCELLED', 'ABANDONED'];
  readonly page = signal<Page<ApplicationRow> | null>(null);
  @Input() set qParam(v: string | undefined) { if (v) this.q = v; }
  q = '';
  status = '';
  clientType = '';
  dp = '';
  slaBreached = false;
  sort = 'lastActivityAt';
  dir: 'asc' | 'desc' = 'desc';

  ngOnInit(): void {
    const q = new URLSearchParams(location.search).get('q');
    if (q) this.q = q;
    this.go(0);
  }

  go(page: number): void {
    this.api.get<Page<ApplicationRow>>('/admin/applications', { q: this.q, status: this.status, clientType: this.clientType, dp: this.dp,
      slaBreached: this.slaBreached || null, page, size: 25, sort: this.sort, dir: this.dir }).subscribe(p => this.page.set(p));
  }

  sortBy(f: string): void {
    this.dir = this.sort === f && this.dir === 'desc' ? 'asc' : 'desc';
    this.sort = f;
    this.go(0);
  }

  ariaSort(f: string): string | null {
    return this.sort === f ? (this.dir === 'asc' ? 'ascending' : 'descending') : null;
  }

  export(): void {
    this.api.blob('/admin/reports/applications.csv').subscribe(b => openBlob(b, 'applications.csv', true));
  }
}

@Component({
    selector: 'ao-applicant-360',
    imports: [IconComponent, FormsModule, RouterLink, DurationPipe, LabelPipe, IndianDateTimePipe, KycEvidencePanelComponent, RestrictedHitsComponent, IdentityPanelComponent, DepositoryReadinessComponent],
    template: `
    <a routerLink="/admin/applications" class="small">← Applications</a>
    @if (d(); as a) {
      <header class="ao-row between mt-8">
        <div>
          <h1 class="mb-0">{{ a.summary.name }} @if (revealed()) { <span class="small mono">({{ revealed()!['pan'] }})</span> }</h1>
          <p class="muted small mb-0"><span class="mono">{{ a.summary.appNo }}</span> · {{ a.summary.clientType === 'NON_IND' ? (a.summary.subType | label) : 'Individual' }}
            · {{ a.summary.dpType || 'DP not chosen' }} · {{ a.summary.device }} · source {{ a.summary.source }} · RM {{ a.summary.rmName || 'unassigned' }}</p>
        </div>
        <div class="ao-row">
          <span [class]="'chip ' + statusChip(a.summary.status)">{{ a.summary.status | label }}</span>
          <span [class]="'chip ' + slaChip(a.summary.slaState)">{{ a.summary.currentStepTitle }} · {{ a.summary.onStepSeconds | duration }}</span>
          @if (a.mock) { <span class="chip warning">MOCK DATA</span> }
        </div>
      </header>
      <div class="ao-row mt-16 actions" role="toolbar" aria-label="Actions">
        @if (can('APPLICATION_NUDGE')) { <button class="ao-btn secondary sm" (click)="nudge()"><ao-icon name="mail" [size]="18" /> Send nudge SMS</button> }
        @if (can('ASSISTED_MODE')) { <button class="ao-btn secondary sm" (click)="assisted()"><ao-icon name="users" [size]="18" /> Assisted mode</button> }
        @if (can('APPLICATION_QUERY')) { <button class="ao-btn secondary sm" (click)="panel.set('query')">? Raise query</button> }
        @if (can('APPLICATION_ASSIGN') || can('SLA_MANAGE')) { <button class="ao-btn secondary sm" (click)="panel.set('assign')"><ao-icon name="user" [size]="18" /> Assign RM</button> }
        @if (can('APPLICATION_NOTE')) { <button class="ao-btn secondary sm" (click)="panel.set('note')"><ao-icon name="edit" [size]="18" /> Add note</button> }
        @if (can('APPLICATION_REVEAL_PII')) { <button class="ao-btn ghost sm" (click)="panel.set('reveal')"><ao-icon name="lock" [size]="18" /> Reveal (logged)</button> }
        @if (can('APPLICATION_CLOSE') && (a.summary.status === 'DRAFT' || a.summary.status === 'IN_PROGRESS')) {
          <button class="ao-btn ghost sm danger" (click)="closeOutcome = 'ABANDONED'; panel.set('close')"><ao-icon name="x" [size]="18" /> Close application</button> }
      </div>
      @if (panel()) {
        <form class="ao-card ao-stack tight mt-8" (ngSubmit)="submitPanel()">
          @switch (panel()) {
            @case ('query') { <label class="ao-label" for="pt">Question to the applicant</label> }
            @case ('note') { <label class="ao-label" for="pt">Internal note (not visible to the applicant)</label> }
            @case ('reveal') { <label class="ao-label" for="pt">Reason for revealing personal data (recorded in the audit log)</label> }
            @case ('assign') { <label class="ao-label" for="rmsel">Relationship manager</label>
              <select id="rmsel" class="ao-select" name="rm" [(ngModel)]="rmId"><option value="">Choose…</option>@for (r of rms(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }</select> }
            @case ('assisted') { <label class="ao-label" for="pt">Consent OTP the applicant reads out</label> }
            @case ('close') {
              <div class="ao-alert warning"><span class="icon">!</span><span>The application stops here and the applicant can no longer continue it.
                Their mobile number can start a new application. This is recorded in the audit log.</span></div>
              <fieldset><legend class="ao-label">Close as</legend><div class="ao-segmented">
                <label><input type="radio" name="co" value="ABANDONED" [(ngModel)]="closeOutcome" /><span>Abandoned</span></label>
                <label><input type="radio" name="co" value="CANCELLED" [(ngModel)]="closeOutcome" /><span>Cancelled</span></label></div></fieldset>
              <label class="ao-label" for="pt">Reason (required, recorded)</label> }
          }
          @if (panel() !== 'assign') { <textarea id="pt" class="ao-textarea" name="text" [(ngModel)]="text" maxlength="1000"></textarea> }
          <div class="ao-row"><button class="ao-btn sm" type="submit">Submit</button><button class="ao-btn ghost sm" type="button" (click)="panel.set(null)">Cancel</button></div>
        </form>
      }
      @if (revealed(); as r) { <div class="ao-alert warning mt-8" role="status"><span class="icon">!</span><span>PAN {{ r['pan'] }} · mobile {{ r['mobile'] }} · email {{ r['email'] }} (this view was logged)</span></div> }
      @if (a.activationBlockers.length) { <div class="ao-alert warning mt-8"><span class="icon">!</span><span>Activation waiting on: {{ a.activationBlockers.join('; ') }}</span></div> }

      <div class="grid mt-16">
        <section class="ao-card" aria-labelledby="tl"><h2 id="tl" class="h">Step timeline</h2>
          <ol class="timeline">
            @for (s of a.steps; track s.stepCode) {
              <li [class.done]="s.status === 'COMPLETED' || s.status === 'SKIPPED'" [class.active]="s.status === 'IN_PROGRESS'" [class.failed]="s.failures > 0 && s.status !== 'COMPLETED'">
                <div class="ao-row between"><strong>{{ s.title }}</strong><span [class]="'chip ' + (s.status === 'COMPLETED' ? 'success' : s.status === 'IN_PROGRESS' ? 'info' : 'outline')">{{ s.status | label }}</span></div>
                <div class="small muted">@if (s.startedAt) { {{ s.startedAt | inDateTime }} → {{ s.completedAt ? (s.completedAt | inDateTime) : 'now' }} · {{ s.durationSeconds | duration }} }
                  @if (s.slaLevel !== 'NONE') { · <span [class]="'chip ' + (s.slaLevel === 'CRITICAL' ? 'error' : 'warning')">{{ s.slaLevel === 'CRITICAL' ? '▲ 2× SLA' : '◷ SLA crossed' }}</span> }
                  @if (s.failures) { · {{ s.failures }} failure(s) {{ s.errorCode }} }</div>
              </li>
            }
          </ol>
        </section>
        <div class="ao-stack">
          <section class="ao-card" aria-labelledby="rf"><h2 id="rf" class="h">Risk flags</h2>
            @for (f of a.riskFlags; track $index) { <p class="small mb-0">⚠ {{ f }}</p> } @empty { <p class="small muted mb-0">None</p> }</section>
          <section class="ao-card" aria-labelledby="dc"><h2 id="dc" class="h">Documents</h2>
            <ul class="plain">@for (doc of a.documents; track doc.id) {
              <li class="ao-row between"><span>{{ doc.docType | label }} <span class="small muted">v{{ doc.version }} @if (doc.person) { · {{ doc.person }} } @if (doc.locked) { · locked }</span></span>
                <button class="ao-btn ghost sm" (click)="openDoc(doc.id, doc.docType)">View</button></li>
            } @empty { <li class="small muted">No documents</li> }</ul></section>
          <ao-restricted-hits [appId]="id" />
          <ao-identity-panel [appId]="id" />
          <ao-depository-readiness [appId]="id" />
          <ao-kyc-evidence [appId]="id" />
          @if (a.persons.length > 1) {
            <section class="ao-card" aria-labelledby="pp"><h2 id="pp" class="h">People</h2>
              <ul class="plain">@for (p of a.persons; track p.id) { <li class="small">{{ p.name }} · {{ p.role }} · KYC {{ p.kycStatus | label }} @if (p.esignStatus) { · e-Sign {{ p.esignStatus | label }} }</li> }</ul></section>
          }
          @if (a.account['clientCode']) {
            <section class="ao-card" aria-labelledby="ac"><h2 id="ac" class="h">Account</h2>
              <dl class="ao-dl"><dt>Client code</dt><dd class="mono">{{ a.account['clientCode'] }}</dd><dt>BO ID</dt><dd class="mono">{{ a.account['boId'] }}</dd>
                <dt>KRA ack</dt><dd class="mono">{{ a.account['kraAck'] }}</dd><dt>CKYC KIN</dt><dd class="mono">{{ a.account['ckycKin'] }}</dd></dl></section>
          }
        </div>
      </div>
      <section class="ao-card mt-16" aria-labelledby="calls"><h2 id="calls" class="h">Provider calls</h2>
        <div class="table-wrap" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">When</th><th scope="col">Vendor</th><th scope="col">Operation</th><th scope="col">Outcome</th><th scope="col" class="num">Latency</th><th scope="col">Detail (masked)</th></tr></thead>
          <tbody>@for (c of a.calls; track $index) { <tr><td class="small">{{ c.at | inDateTime }}</td><td>{{ c.vendor }} @if (c.mock) { <span class="chip warning">mock</span> }</td><td>{{ c.operation }}</td>
            <td><span [class]="'chip ' + (['SUCCESS','VALID','FOUND','VERIFIED','PASS','SIGNED'].includes(c.outcome) ? 'success' : c.outcome === 'ERROR' || c.outcome === 'RETRYABLE' ? 'error' : 'outline')">{{ c.outcome }}</span></td>
            <td class="num">{{ c.latencyMs }} ms</td><td class="small">{{ c.summary }}</td></tr> }</tbody></table></div></section>
      <div class="grid mt-16">
        <section class="ao-card" aria-labelledby="ev"><h2 id="ev" class="h">Events</h2>
          <ul class="plain events" tabindex="0" aria-label="Event history (scrollable)">@for (e of a.events.slice().reverse(); track $index) { <li class="small"><span class="muted">{{ e.at | inDateTime }}</span> · <strong>{{ e.type | label }}</strong> · {{ e.actorType }} @if (e.summary) { – {{ e.summary }} }</li> }</ul></section>
        <div class="ao-stack">
          <section class="ao-card" aria-labelledby="nt"><h2 id="nt" class="h">Notes & queries</h2>
            @for (n of a.notes; track $index) { <p class="small mb-0"><strong>{{ n.author }}</strong> · {{ n.at | inDateTime }}<br />{{ n.body }}</p> }
            @for (q of a.queries; track q.id) { <p class="small mb-0"><span [class]="'chip ' + (q.status === 'OPEN' ? 'warning' : 'success')">Query {{ q.status | label }}</span> {{ q.message }} @if (q.response) { <br />↳ {{ q.response }} }</p> }
            @if (!a.notes.length && !a.queries.length) { <p class="small muted mb-0">None</p> }</section>
          <section class="ao-card" aria-labelledby="jb"><h2 id="jb" class="h">Backoffice jobs</h2>
            @for (j of a.jobs; track j.id) { <p class="small mb-0"><span [class]="'chip ' + statusChip(j.status)">{{ j.status | label }}</span> {{ j.label }} · {{ j.attempts }}/{{ j.maxAttempts }} @if (j.providerRef) { · <span class="mono">{{ j.providerRef }}</span> }</p> }
            @if (!a.jobs.length) { <p class="small muted mb-0">Not started</p> }</section>
        </div>
      </div>
    } @else if (error()) { <div class="ao-alert error mt-16" role="alert"><span class="icon">!</span>{{ error() }}</div> } @else { <div class="skeleton mt-16" style="height:300px"></div> }`,
    styles: [`.grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; } @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
            .h { font-size: 1rem; } .plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
            .events { max-height: 360px; overflow: auto; } .actions .ao-btn { white-space: nowrap; }`]
})
export class Applicant360Component implements OnInit {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  @Input() id = '';
  readonly slaChip = slaChip;
  readonly statusChip = statusChip;
  readonly d = signal<Applicant360 | null>(null);
  readonly error = signal<string | null>(null);
  readonly panel = signal<'query' | 'note' | 'reveal' | 'assign' | 'assisted' | 'close' | null>(null);
  /** Abandoned: the applicant went away; Cancelled: they asked to stop or it was opened in error. */
  closeOutcome: 'ABANDONED' | 'CANCELLED' = 'ABANDONED';
  readonly revealed = signal<Record<string, string> | null>(null);
  readonly rms = signal<{ id: string; name: string }[]>([]);
  private assistChallenge?: OtpChallenge;
  text = '';
  rmId = '';

  can(p: string): boolean {
    return this.session.hasPermission(p);
  }

  ngOnInit(): void {
    this.load();
    if (this.can('DASHBOARD_VIEW')) this.api.get<{ rms: { id: string; name: string }[] }>('/admin/live-board').subscribe(b => this.rms.set(b.rms));
  }

  load(): void {
    this.api.get<Applicant360>(`/admin/applications/${this.id}/360`).subscribe({ next: d => this.d.set(d), error: e => this.error.set(apiError(e).message) });
  }

  private done(msg: string): void {
    this.toast.show(msg);
    this.panel.set(null);
    this.text = '';
    this.load();
  }

  submitPanel(): void {
    const base = `/admin/applications/${this.id}`;
    const fail = (e: unknown) => this.toast.error(apiError(e).message);
    switch (this.panel()) {
      case 'query': this.api.post(`${base}/queries`, { message: this.text }).subscribe({ next: () => this.done('Query sent to the applicant'), error: fail }); break;
      case 'note': this.api.post(`${base}/notes`, { body: this.text }).subscribe({ next: () => this.done('Note added'), error: fail }); break;
      case 'assign': this.api.post(`${base}/assign`, { rmId: this.rmId }).subscribe({ next: () => this.done('RM assigned'), error: fail }); break;
      case 'reveal': this.api.post<Record<string, string>>(`${base}/reveal`, { reason: this.text }).subscribe({ next: r => { this.revealed.set(r); this.panel.set(null); }, error: fail }); break;
      case 'assisted':
        this.api.post<{ accessToken: string; expiresInSeconds: number; applicationId: string }>(`${base}/assisted/verify`, { challengeId: this.assistChallenge?.challengeId, otp: this.text.trim() })
          .subscribe({ next: s => { this.session.setAssisted(s.accessToken, s.applicationId, s.expiresInSeconds); this.router.navigate(['/application']); }, error: fail });
        break;
      case 'close':
        this.api.post(`${base}/close`, { outcome: this.closeOutcome, reason: this.text.trim() })
          .subscribe({ next: () => this.done(`Application closed as ${this.closeOutcome.toLowerCase()}`), error: fail });
        break;
    }
  }

  nudge(): void {
    this.api.post(`/admin/applications/${this.id}/nudge`, { channel: 'SMS' }).subscribe({ next: () => this.done('Nudge SMS sent'), error: e => this.toast.error(apiError(e).message) });
  }

  assisted(): void {
    this.api.post<OtpChallenge>(`/admin/applications/${this.id}/assisted/start`).subscribe({
      next: c => { this.assistChallenge = c; this.panel.set('assisted'); this.toast.show(`Consent OTP sent to ${c.destinationMasked}. Ask the applicant to read it out.`); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  openDoc(docId: string, type: string): void {
    this.api.blob(`/admin/applications/${this.id}/documents/${docId}/content`).subscribe(b => openBlob(b, type));
  }
}
