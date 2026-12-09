import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { AlertView, Funnel, JobView, Page, ReviewDetail, ReviewQueueItem, TicketView } from '../core/models';
import { SessionService } from '../core/session.service';
import { DurationPipe, IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';
import { slaChip, statusChip } from './applications.component';
import { KycEvidencePanelComponent } from './kyc-evidence-panel.component';
import { RestrictedHitsComponent } from './restricted-pan.component';
import { IdentityPanelComponent, IdentityState } from './identity.component';
import { DepositoryReadinessComponent } from './depository-readiness.component';

@Component({
    selector: 'ao-analytics',
    imports: [FormsModule, DurationPipe],
    template: `
    <div class="ao-row between"><div><h1 class="mb-0">Funnel & analytics</h1>@if (f(); as x) { <p class="small muted mb-0">{{ x.from }} to {{ x.to }}</p> }</div>
      <form class="ao-row" (change)="load()" aria-label="Filters">
        <input type="date" class="ao-input" name="from" [(ngModel)]="from" aria-label="From" style="width:auto" />
        <input type="date" class="ao-input" name="to" [(ngModel)]="to" aria-label="To" style="width:auto" />
        <select class="ao-select" name="ct" [(ngModel)]="clientType" aria-label="Client type" style="width:auto"><option value="">All</option><option value="IND">Individual</option><option value="NON_IND">Non-individual</option></select>
        <select class="ao-select" name="dp" [(ngModel)]="dp" aria-label="Depository" style="width:auto"><option value="">Both DPs</option><option>NSDL</option><option>CDSL</option></select>
      </form></div>
    @if (f(); as x) {
      <section class="kpis mt-16" aria-label="Totals">
        <div class="ao-card"><span class="small muted">Started</span><br /><strong class="big">{{ x.started }}</strong></div>
        <div class="ao-card"><span class="small muted">Submitted</span><br /><strong class="big">{{ x.submitted }}</strong> <span class="small">{{ x.conversionPct }}%</span></div>
        <div class="ao-card"><span class="small muted">Activated</span><br /><strong class="big">{{ x.activated }}</strong></div>
        <div class="ao-card"><span class="small muted">SLA compliance</span><br /><strong class="big">{{ x.slaCompliancePct }}%</strong></div>
        <div class="ao-card"><span class="small muted">Individual / Non-ind.</span><br /><strong class="big">{{ x.byClientType['IND'] }} / {{ x.byClientType['NON_IND'] }}</strong></div>
        <div class="ao-card"><span class="small muted">NSDL / CDSL</span><br /><strong class="big">{{ x.byDepository['NSDL'] }} / {{ x.byDepository['CDSL'] }}</strong></div>
      </section>
      <div class="grid mt-16">
        <section class="ao-card" aria-labelledby="fn"><h2 id="fn" class="h">Step-wise funnel</h2>
          <table class="ao-table"><caption class="sr-only">Funnel by step with drop-off and timings</caption>
            <thead><tr><th scope="col">Step</th><th scope="col">Reached</th><th scope="col" class="num">Drop-off</th><th scope="col" class="num">Avg</th><th scope="col" class="num">P90</th><th scope="col" class="num">SLA met</th></tr></thead>
            <tbody>@for (s of x.steps; track s.stepCode) {
              <tr><td>{{ s.title }}</td>
                <td><div class="bar" aria-hidden="true"><span [style.width.%]="maxReached() ? s.reached / maxReached() * 100 : 0"></span></div><span class="small">{{ s.reached }} → {{ s.completed }}</span></td>
                <td class="num"><span [class]="'chip ' + (s.dropPct > 30 ? 'error' : s.dropPct > 10 ? 'warning' : 'success')">{{ s.dropPct }}%</span></td>
                <td class="num">{{ s.avgSeconds | duration }}</td><td class="num">{{ s.p90Seconds | duration }}</td><td class="num">{{ s.slaCompliancePct }}%</td></tr>
            }</tbody></table></section>
        <div class="ao-stack">
          <section class="ao-card" aria-labelledby="fr"><h2 id="fr" class="h">Top failure reasons</h2>
            <ul class="plain">@for (r of x.failureReasons; track r.label) { <li class="ao-row between small"><span>{{ r.label }}</span><strong>{{ r.count }}</strong></li> } @empty { <li class="small muted">No failures recorded</li> }</ul></section>
          <section class="ao-card" aria-labelledby="tr"><h2 id="tr" class="h">Daily trend</h2>
            <svg [attr.viewBox]="'0 0 ' + x.daily.length * 20 + ' 100'" class="trend" role="img" aria-label="Started per day; see table below">
              @for (p of x.daily; track p.date; let i = $index) {
                <rect [attr.x]="i * 20 + 3" [attr.y]="100 - (p.started / maxDaily()) * 95" width="14" [attr.height]="(p.started / maxDaily()) * 95" class="b1"><title>{{ p.date }}: {{ p.started }} started</title></rect>
                <rect [attr.x]="i * 20 + 6" [attr.y]="100 - (p.submitted / maxDaily()) * 95" width="8" [attr.height]="(p.submitted / maxDaily()) * 95" class="b2"><title>{{ p.date }}: {{ p.submitted }} submitted</title></rect>
              }
            </svg>
            <p class="small"><span class="sw s1"></span> Started <span class="sw s2"></span> Submitted</p>
            <details><summary class="small">Show as table</summary>
              <table class="ao-table"><thead><tr><th scope="col">Date</th><th scope="col" class="num">Started</th><th scope="col" class="num">Submitted</th><th scope="col" class="num">Activated</th></tr></thead>
                <tbody>@for (p of x.daily; track p.date) { <tr><td>{{ p.date }}</td><td class="num">{{ p.started }}</td><td class="num">{{ p.submitted }}</td><td class="num">{{ p.activated }}</td></tr> }</tbody></table></details>
          </section>
        </div>
      </div>
    }`,
    styles: [`.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; } .big { font-size: 1.5rem; }
            .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; } @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
            .h { font-size: 1rem; } .plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
            .bar { height: 8px; background: var(--ao-line-soft); border-radius: 4px; overflow: hidden; width: 120px; } .bar span { display: block; height: 100%; background: var(--ao-brand); }
            .trend { width: 100%; height: 140px; } .b1 { fill: #0891a0; } .b2 { fill: #8b5cf6; }
            .sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; } .s1 { background: #0891a0; } .s2 { background: #8b5cf6; margin-left: 8px; }`]
})
export class AnalyticsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly f = signal<Funnel | null>(null);
  readonly maxReached = computed(() => Math.max(1, ...(this.f()?.steps.map(s => s.reached) ?? [1])));
  readonly maxDaily = computed(() => Math.max(1, ...(this.f()?.daily.map(d => d.started) ?? [1])));
  from = '';
  to = '';
  clientType = '';
  dp = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<Funnel>('/admin/analytics/funnel', { from: this.from, to: this.to, clientType: this.clientType, dp: this.dp }).subscribe(f => this.f.set(f));
  }
}

@Component({
    selector: 'ao-alerts',
    imports: [FormsModule, RouterLink, DurationPipe, IndianDateTimePipe, LabelPipe],
    template: `
    <div class="ao-row between"><div><h1 class="mb-0">SLA alerts</h1><p class="small muted mb-0">Sorted by severity, then time over SLA</p></div>
      <div class="ao-segmented" role="group" aria-label="Status filter">
        @for (s of ['OPEN','ESCALATED','RESOLVED']; track s) { <button type="button" class="seg" [class.on]="status === s" [attr.aria-pressed]="status === s" (click)="status = s; load()">{{ s | label }}</button> }
      </div></div>
    <ul class="plain mt-16">
      @for (a of alerts(); track a.id) {
        <li class="ao-card ao-row between" [class.crit]="a.level === 'CRITICAL'">
          <div><span [class]="'chip ' + (a.level === 'CRITICAL' ? 'error' : 'warning')">{{ a.level === 'CRITICAL' ? '▲ Critical · 2×' : '◷ SLA crossed' }}</span>
            <strong> {{ a.name }}</strong> · <a [routerLink]="['/admin/applications', a.applicationId]" class="mono">{{ a.appNo }}</a><br />
            <span class="small muted">{{ a.stepTitle }} · over SLA by {{ a.overBySeconds | duration }} · breached {{ a.breachedAt | inDateTime }} · {{ a.status | label }} @if (a.assignee) { · {{ a.assignee }} }</span>
            @if (a.resolutionRemarks) { <br /><span class="small">✓ {{ a.resolutionRemarks }}</span> }</div>
          @if (a.status !== 'RESOLVED' && session.hasPermission('SLA_MANAGE')) {
            <div class="ao-row">
              @if (a.status === 'OPEN') { <button class="ao-btn secondary sm" (click)="act(a, 'ACKNOWLEDGE')">Acknowledge</button> }
              <button class="ao-btn secondary sm" (click)="act(a, 'ESCALATE')">Escalate</button>
              <button class="ao-btn sm" (click)="resolve(a)">Resolve</button>
            </div>
          }
        </li>
      } @empty { <li class="empty">No alerts. Everyone is within SLA.</li> }
    </ul>`,
    styles: [`.plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; } .crit { border-left: 4px solid var(--ao-error); }
            .seg { min-height: 40px; border: 0; background: transparent; font-weight: 600; cursor: pointer; padding: 0 14px; } .seg.on { background: var(--ao-brand-soft); color: var(--ao-brand); }`]
})
export class AlertsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly session = inject(SessionService);
  readonly alerts = signal<AlertView[]>([]);
  status = 'OPEN';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<AlertView[]>('/admin/sla-alerts', { status: this.status }).subscribe(a => this.alerts.set(a));
  }

  act(a: AlertView, action: string, remarks?: string): void {
    this.api.post(`/admin/sla-alerts/${a.id}/action`, { action, remarks: remarks ?? null }).subscribe({
      next: () => { this.toast.show(`Alert ${action.toLowerCase()}d`); this.load(); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  resolve(a: AlertView): void {
    const r = prompt('Resolution remarks (at least 5 characters)');
    if (r) this.act(a, 'RESOLVE', r);
  }
}

@Component({
    selector: 'ao-reviews',
    imports: [RouterLink, IndianDateTimePipe, LabelPipe],
    template: `
    <h1>Review queue</h1>
    <div class="ao-segmented" role="group" aria-label="Stage" style="max-width:360px">
      @for (s of [['','All'],['MAKER','Maker'],['CHECKER','Checker']]; track s[0]) { <button type="button" class="seg" [class.on]="stage === s[0]" [attr.aria-pressed]="stage === s[0]" (click)="stage = s[0]; load()">{{ s[1] }}</button> }
    </div>
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">Application</th><th scope="col">Applicant</th><th scope="col">Stage</th><th scope="col">Reason</th><th scope="col">Maker</th><th scope="col">Waiting since</th><th scope="col"></th></tr></thead>
      <tbody>@for (i of items()?.items ?? []; track i.id) {
        <tr><td class="mono">{{ i.application.appNo }}</td><td>{{ i.application.name }} <span class="chip">{{ i.application.clientType }}</span></td>
          <td><span class="chip brand">{{ i.stage | label }}</span></td><td>{{ i.reason }}</td><td>{{ i.maker || '—' }}</td><td class="small">{{ i.createdAt | inDateTime }}</td>
          <td><a class="ao-btn sm" [routerLink]="['/admin/reviews', i.id]">Open</a></td></tr>
      } @empty { <tr><td colspan="7" class="empty">The queue is empty.</td></tr> }</tbody></table></div>`,
    styles: [`.seg { flex: 1; min-height: 40px; border: 0; background: transparent; font-weight: 600; cursor: pointer; } .seg.on { background: var(--ao-brand-soft); color: var(--ao-brand); }`]
})
export class ReviewsComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly items = signal<Page<ReviewQueueItem> | null>(null);
  stage = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<Page<ReviewQueueItem>>('/admin/reviews', { stage: this.stage, size: 50 }).subscribe(p => this.items.set(p));
  }
}

@Component({
    selector: 'ao-review-detail',
    imports: [FormsModule, RouterLink, LabelPipe, KycEvidencePanelComponent, RestrictedHitsComponent, IdentityPanelComponent, DepositoryReadinessComponent],
    template: `
    <a routerLink="/admin/reviews" class="small">← Review queue</a>
    @if (d(); as r) {
      <h1 class="mt-8">Review · {{ r.application.name }} <span class="mono small">{{ r.application.appNo }}</span></h1>
      <p class="small muted">Stage <strong>{{ r.review.stage | label }}</strong> · {{ r.review.reason }} @if (r.review.maker) { · prepared by {{ r.review.maker }} ({{ r.review.makerDecision | label }}) }</p>
      @if (identity(); as idn) {
        @if (idn.needException.length) {
          <div class="ao-alert warning" role="status"><span class="icon" aria-hidden="true">!</span>
            <span><strong>Name mismatch: {{ idn.needException.join(', ') }}.</strong> Before this can be verified, raise an <strong>identity exception</strong>
              (remarks and evidence) in KYC Identity Verification below; the Ops Head approves it. Don't raise a query for this: a query goes to the
              customer, who cannot change these names.
              <button class="ao-btn ghost sm" type="button" (click)="goIdentity()">Go to KYC Identity Verification</button></span></div>
        }
        @if (idn.pending.length) {
          <div class="ao-alert info" role="status"><span class="icon" aria-hidden="true">i</span>
            <span>Identity exception {{ idn.pending.join(', ') }} is waiting for the Ops Head.
              @if (canApproveIdentity()) { Approve or reject it in KYC Identity Verification below. } @else { The application can be verified once it is approved. }
              <button class="ao-btn ghost sm" type="button" (click)="goIdentity()">Go to it</button></span></div>
        }
      }
      <div class="mt-8"><ao-identity-panel [appId]="r.application.applicationId" (state)="identity.set($event)" /></div>
      <div class="split mt-16">
        <section class="ao-card" aria-labelledby="docs"><h2 id="docs" class="h">Documents</h2>
          <ul class="plain">@for (doc of r.documents; track doc.id) {
            <li class="ao-row between"><span>{{ doc.docType | label }} <span class="small muted">v{{ doc.version }} · {{ doc.status | label }} @if (doc.qualityStatus === 'LOW') { · ⚠ low quality }</span></span>
              <button class="ao-btn ghost sm" (click)="view(doc.id, doc.docType)">View</button></li> }</ul>
          <p class="small muted mt-8">Documents open in a new tab from a private download; nothing is cached.</p>
          <ao-restricted-hits [appId]="r.application.applicationId" />
          <div class="mt-8"><ao-depository-readiness [appId]="r.application.applicationId" /></div>
          <div class="ao-stack mt-8"><ao-kyc-evidence [appId]="r.application.applicationId" [canReview]="canAct()" [documents]="r.documents" /></div>
        </section>
        <section class="ao-stack">
          <div class="ao-card"><h2 class="h">Submitted vs verified</h2>
            <div class="table-wrap" tabindex="0" role="region" aria-label="Submitted vs verified"><table class="ao-table cmp"><thead><tr><th scope="col">Field</th><th scope="col">Submitted</th><th scope="col">Verified</th><th scope="col">Result</th></tr></thead>
              <tbody>@for (c of r.comparisons; track c.field) { <tr><td>{{ c.field }}<br /><span class="small muted">{{ c.source }}</span></td><td>{{ c.submitted || '—' }}</td><td>{{ c.verified || '—' }}</td>
                <td><span [class]="'chip ' + (c.result.startsWith('VERIFIED') || c.result === 'MATCH' || c.result === 'FROM_SOURCE' ? 'success' : 'warning')">{{ c.result | label }}</span></td></tr> }</tbody></table></div></div>
          @if (r.riskFlags.length) { <div class="ao-alert warning"><span class="icon">!</span><span>@for (f of r.riskFlags; track $index) { {{ f }}<br /> }</span></div> }
          @for (q of r.queries; track q.id) { <div class="ao-alert info"><span class="icon">?</span><span>{{ q.message }} — <strong>{{ q.status | label }}</strong> @if (q.response) { <br />↳ {{ q.response }} }</span></div> }
          <form class="ao-card ao-stack tight" (ngSubmit)="submit()">
            @if (r.review.stage === 'MAKER') {
              <fieldset><legend>Checklist</legend>
                @for (c of r.checklist; track c.code) { <label class="ao-check"><input type="checkbox" [(ngModel)]="checks[c.code]" [name]="c.code" /><span>{{ c.label }} @if (!c.mandatory) { <span class="muted small">(if applicable)</span> }</span></label> }
              </fieldset>
              <fieldset><legend>Decision</legend><div class="ao-segmented">
                <label><input type="radio" name="dec" value="VERIFIED" [(ngModel)]="decision" /><span>✓ Verified</span></label>
                <label><input type="radio" name="dec" value="QUERY" [(ngModel)]="decision" /><span>? Raise query</span></label>
                <label><input type="radio" name="dec" value="RETURN" [(ngModel)]="decision" [disabled]="!r.returnableSteps.length" /><span>↩ Return to applicant</span></label>
                <label><input type="radio" name="dec" value="REJECT" [(ngModel)]="decision" /><span>✕ Recommend reject</span></label></div></fieldset>
              @if (decision === 'QUERY' && identity()?.needException?.length) {
                <div class="ao-alert warning"><span class="icon" aria-hidden="true">!</span><span>For the name mismatch raise an identity exception instead:
                  this query goes to the customer by email and SMS.</span></div>
              }
            } @else {
              @if (r.youAreMaker) { <div class="ao-alert warning"><span class="icon">!</span>You prepared this review, so a different checker must decide.</div> }
              <p class="small">Maker remarks: {{ r.review.makerRemarks || '—' }}</p>
              <fieldset><legend>Decision</legend><div class="ao-segmented">
                <label><input type="radio" name="dec" value="APPROVE" [(ngModel)]="decision" /><span>✓ Approve</span></label>
                <label><input type="radio" name="dec" value="SEND_BACK" [(ngModel)]="decision" /><span>↩ Send back to maker</span></label>
                <label><input type="radio" name="dec" value="RETURN" [(ngModel)]="decision" [disabled]="!r.returnableSteps.length" /><span>↩ Return to applicant</span></label>
                <label><input type="radio" name="dec" value="REJECT" [(ngModel)]="decision" /><span>✕ Reject</span></label></div></fieldset>
            }
            @if (decision === 'RETURN') {
              <div class="ao-field"><label for="rstep">Step the applicant must redo</label>
                <select id="rstep" class="ao-select" name="rstep" [(ngModel)]="returnStep" aria-describedby="rstep-hint">
                  <option value="">Choose a step…</option>
                  @for (st of r.returnableSteps; track st.code) { <option [value]="st.code">{{ st.title }}</option> }
                </select>
                <p id="rstep-hint" class="ao-hint">The applicant gets an email and SMS with a link. After OTP sign-in it opens this step; they then review and e-Sign the form again, and it comes back to the review queue. Your remarks are shown to the applicant.</p></div>
            }
            <div class="ao-field"><label for="rem">{{ decision === 'RETURN' ? 'What should the applicant fix? (shown to them)' : 'Remarks' }} @if (decision !== 'VERIFIED' && decision !== 'APPROVE') { (required) }</label><textarea id="rem" class="ao-textarea" name="rem" [(ngModel)]="remarks" maxlength="1000"></textarea></div>
            @if (error()) { <p class="ao-error-text" role="alert">{{ error() }}
              @if (error()!.includes('KYC Identity Verification')) { <button class="ao-btn ghost sm" type="button" (click)="goIdentity()">Go to KYC Identity Verification</button> }</p> }
            <button class="ao-btn" type="submit" [disabled]="!decision || busy() || !canAct() || (decision === 'RETURN' && !returnStep)">{{ decision === 'RETURN' ? 'Return to applicant' : 'Submit decision' }}</button>
          </form>
        </section>
      </div>
    }`,
    styles: [`.split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
            .split > * { min-width: 0; } @media (max-width: 1100px) { .split { grid-template-columns: minmax(0, 1fr); } }
            :host { display: block; max-width: 100%; overflow-x: hidden; }
            .table-wrap { max-width: 100%; overflow-x: auto; } .cmp td { overflow-wrap: anywhere; word-break: break-word; vertical-align: top; }
            .cmp td:nth-child(2), .cmp td:nth-child(3) { min-width: 120px; } .ao-segmented { flex-wrap: wrap; }
            .h { font-size: 1rem; } .plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; }
            .viewer { width: 100%; height: 520px; border: 1px solid var(--ao-line); border-radius: 8px; margin-top: 12px; background: #fff; }`]
})
export class ReviewDetailComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  @Input() id = '';
  readonly d = signal<ReviewDetail | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** From the identity panel: name pairs still needing an exception, exceptions waiting for the Ops Head. */
  readonly identity = signal<IdentityState | null>(null);
  checks: Record<string, boolean> = {};
  decision = '';
  remarks = '';
  /** Step chosen for "Return to applicant". */
  returnStep = '';

  ngOnInit(): void {
    this.api.get<ReviewDetail>(`/admin/reviews/${this.id}`).subscribe(d => { this.d.set(d); this.checks = { ...d.makerChecklist }; });
  }

  canApproveIdentity(): boolean { return this.session.hasPermission('IDENTITY_EXCEPTION_APPROVE'); }

  goIdentity(): void {
    const el = document.getElementById('identity-panel');
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus({ preventScroll: true }); }
  }

  canAct(): boolean {
    const r = this.d();
    if (!r) return false;
    return r.review.stage === 'MAKER' ? this.session.hasPermission('REVIEW_MAKE') : this.session.hasPermission('REVIEW_CHECK') && !r.youAreMaker;
  }

  view(docId: string, type: string): void {
    const appId = this.d()!.application.applicationId;
    this.api.blob(`/admin/applications/${appId}/documents/${docId}/content`).subscribe(b => openBlob(b, type));
  }

  submit(): void {
    const r = this.d()!;
    const maker = r.review.stage === 'MAKER';
    this.busy.set(true);
    this.error.set(null);
    if (this.decision === 'RETURN') {
      const step = r.returnableSteps.find(x => x.code === this.returnStep)?.title ?? 'the step';
      this.api.post(`/admin/reviews/${this.id}/return`, { stepCode: this.returnStep, remarks: this.remarks })
        .subscribe({ next: () => { this.toast.show(`Returned to the applicant at "${step}"; they have been emailed a link`); this.router.navigate(['/admin/reviews']); },
          error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
      return;
    }
    this.api.post(`/admin/reviews/${this.id}/${maker ? 'maker' : 'checker'}`, maker ? { decision: this.decision, checklist: this.checks, remarks: this.remarks || null } : { decision: this.decision, remarks: this.remarks || null })
      .subscribe({ next: () => { this.toast.show('Decision recorded'); this.router.navigate(['/admin/reviews']); }, error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
  }
}

@Component({
    selector: 'ao-jobs',
    imports: [RouterLink, IndianDateTimePipe, LabelPipe],
    template: `
    <h1 class="mb-0">Backoffice jobs</h1><p class="small muted">KRA, CKYC, NSE/BSE/MCX UCC and NSDL/CDSL registrations · automatic retries with back-off</p>
    @if (counts(); as c) {
      <div class="ao-row" role="group" aria-label="Filter by status">
        <button class="ao-btn sm" [class.secondary]="status !== ''" (click)="status = ''; load()">All</button>
        @for (s of ['PENDING','RUNNING','RETRY','WAITING','FAILED','SUCCESS']; track s) { <button class="ao-btn sm" [class.secondary]="status !== s" (click)="status = s; load()">{{ s | label }} ({{ c[s] }})</button> }
      </div>
    }
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">Application</th><th scope="col">Job</th><th scope="col">Status</th><th scope="col" class="num">Attempts</th><th scope="col">Provider ref</th><th scope="col">Last response</th><th scope="col">Next retry</th><th scope="col"></th></tr></thead>
      <tbody>@for (j of page()?.items ?? []; track j.id) {
        <tr><td><a class="mono" [routerLink]="['/admin/applications', j.applicationId]">{{ j.appNo }}</a></td><td>{{ j.label }} @if (j.mock) { <span class="chip warning">mock</span> }</td>
          <td><span [class]="'chip ' + statusChip(j.status)">{{ j.status | label }}</span></td><td class="num">{{ j.attempts }}/{{ j.maxAttempts }}</td>
          <td class="mono small">{{ j.providerRef || '—' }}</td><td class="small">{{ j.errorSummary || j.lastResponse || '—' }}</td><td class="small">{{ j.nextRetryAt | inDateTime }}</td>
          <td>@if ((j.status === 'FAILED' || j.status === 'RETRY') && session.hasPermission('JOB_REPUSH')) { <button class="ao-btn sm" (click)="repush(j)">Re-push</button> }</td></tr>
      } @empty { <tr><td colspan="8" class="empty">No jobs.</td></tr> }</tbody></table></div>`
})
export class JobsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly session = inject(SessionService);
  readonly statusChip = statusChip;
  readonly page = signal<Page<JobView> | null>(null);
  readonly counts = signal<Record<string, number> | null>(null);
  status = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<{ counts: Record<string, number>; page: Page<JobView> }>('/admin/backoffice-jobs', { status: this.status, size: 50 })
      .subscribe(r => { this.counts.set(r.counts); this.page.set(r.page); });
  }

  repush(j: JobView): void {
    const reason = prompt(`Reason for re-pushing ${j.label} (${j.appNo})`);
    if (!reason) return;
    this.api.post(`/admin/backoffice-jobs/${j.id}/repush`, { reason }).subscribe({ next: () => { this.toast.show('Job re-queued'); this.load(); }, error: e => this.toast.error(apiError(e).message) });
  }
}

@Component({
    selector: 'ao-support',
    imports: [RouterLink, IndianDateTimePipe, LabelPipe],
    template: `
    <h1>Help & call-back requests</h1>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">Application</th><th scope="col">Type</th><th scope="col">Step</th><th scope="col">Message</th><th scope="col">Preferred time</th><th scope="col">Raised</th><th scope="col"></th></tr></thead>
      <tbody>@for (t of tickets(); track t.id) {
        <tr><td><a class="mono" [routerLink]="['/admin/applications', t.applicationId]">{{ t.appNo }}</a></td><td><span class="chip info">{{ t.type | label }}</span></td><td>{{ t.stepCode | label }}</td>
          <td>{{ t.message || '—' }}</td><td>{{ t.preferredSlot || '—' }}</td><td class="small">{{ t.createdAt | inDateTime }}</td>
          <td><button class="ao-btn sm" (click)="resolve(t)">Mark resolved</button></td></tr>
      } @empty { <tr><td colspan="7" class="empty">No open requests.</td></tr> }</tbody></table></div>`
})
export class SupportComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly tickets = signal<TicketView[]>([]);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<TicketView[]>('/admin/support-tickets').subscribe(t => this.tickets.set(t));
  }

  resolve(t: TicketView): void {
    this.api.post(`/admin/support-tickets/${t.id}/resolve`).subscribe({ next: () => this.load(), error: e => this.toast.error(apiError(e).message) });
  }
}

@Component({
    selector: 'ao-reports',
    imports: [FormsModule],
    template: `
    <h1>Reports</h1><p class="muted">CSV exports with personal data masked. Every export is recorded in the audit log.</p>
    <div class="ao-row"><label class="ao-label" for="rf">From</label><input id="rf" type="date" class="ao-input" [(ngModel)]="from" style="width:auto" />
      <label class="ao-label" for="rt">To</label><input id="rt" type="date" class="ao-input" [(ngModel)]="to" style="width:auto" /></div>
    <ul class="grid mt-16">
      @for (r of reports; track r[0]) {
        <li class="ao-card"><h2 style="font-size:1rem">{{ r[1] }}</h2><p class="small muted">{{ r[2] }}</p>
          <button class="ao-btn secondary sm" (click)="download(r[0])">⇩ Download CSV</button></li>
      }
    </ul>`,
    styles: [`.grid { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }`]
})
export class ReportsComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  from = '';
  to = '';
  readonly reports = [['applications', 'Applications', 'Every application with step, timings, failures and SLA state'],
    ['funnel', 'Funnel', 'Reach, completion, drop-off, average and P90 per step'], ['sla-breaches', 'SLA breaches', 'Alerts with level, status and resolution'],
    ['verification-failures', 'Verification failures', 'PAN, KRA, bank, liveness and registry failures'], ['backoffice-jobs', 'Backoffice jobs', 'Registration jobs with attempts and errors'],
    ['audit', 'Audit activity', 'Security and privileged actions']];

  download(type: string): void {
    this.api.blob(`/admin/reports/${type}.csv`, { from: this.from, to: this.to }).subscribe({ next: b => openBlob(b, `${type}.csv`, true), error: e => this.toast.error(apiError(e).message) });
  }
}

export { slaChip };
