import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, apiError } from '../core/api.service';
import { AuditView, ConfigView, Page, RoleView, TemplateView, UserView } from '../core/models';
import { SessionService } from '../core/session.service';
import { DurationPipe, IndianDateTimePipe, InrPipe, LabelPipe, ToastService } from '../core/ui';
import { TEMPLATE_INFO, TemplateEditorComponent } from './template-editor.component';

interface PlanForm { name: string; description: string; delivery: string; intraday: string; fno: string; openingFee: string; amc: string;
  recommended: boolean; sortOrder: number; }
interface Draft { targetType: string; targetKey: string; current: string; newValue: string; reason: string; label: string; plan?: PlanForm; }

const PLAN_LABELS: Record<string, string> = { name: 'Name', description: 'Description', delivery: 'Delivery', intraday: 'Intraday', fno: 'F&O',
  openingFee: 'Opening fee', amc: 'AMC', recommended: 'Recommended', sortOrder: 'Display order' };

@Component({
    selector: 'ao-config',
    imports: [FormsModule, IndianDateTimePipe, LabelPipe, DurationPipe, InrPipe, TemplateEditorComponent],
    template: `
    <h1 class="mb-0">Configuration</h1><p class="muted">Changes go live only after a second admin approves them. Every change is audited.</p>
    @if (draft(); as d) {
      <form class="ao-card ao-stack tight" (ngSubmit)="submitDraft()" aria-labelledby="dr">
        <h2 id="dr" style="font-size:1rem">Request change · {{ d.label }}</h2>
        @if (d.plan; as p) {
          <p class="small muted mb-0">Plan code <span class="mono">{{ d.targetKey }}</span> stays the same (applications keep pointing at it). Changes apply to
            new applications once approved.</p>
          <div class="plan-grid">
            <div class="ao-field"><label for="pn">Plan name</label><input id="pn" class="ao-input" name="pn" maxlength="80" [(ngModel)]="p.name" /></div>
            <div class="ao-field"><label for="po">Display order</label><input id="po" class="ao-input" name="po" type="number" min="0" max="999" [(ngModel)]="p.sortOrder" /></div>
            <div class="ao-field wide"><label for="pd">Description</label><input id="pd" class="ao-input" name="pd" maxlength="300" [(ngModel)]="p.description" /></div>
            <div class="ao-field"><label for="pdl">Delivery brokerage</label><input id="pdl" class="ao-input" name="pdl" maxlength="60" [(ngModel)]="p.delivery" /></div>
            <div class="ao-field"><label for="pin">Intraday brokerage</label><input id="pin" class="ao-input" name="pin" maxlength="60" [(ngModel)]="p.intraday" /></div>
            <div class="ao-field"><label for="pf">F&amp;O brokerage</label><input id="pf" class="ao-input" name="pf" maxlength="60" [(ngModel)]="p.fno" /></div>
            <div class="ao-field"><label for="pof">Account opening fee (₹)</label><input id="pof" class="ao-input" name="pof" inputmode="decimal" [(ngModel)]="p.openingFee" /></div>
            <div class="ao-field"><label for="pa">Annual maintenance, AMC (₹)</label><input id="pa" class="ao-input" name="pa" inputmode="decimal" [(ngModel)]="p.amc" /></div>
            <label class="ao-check"><input type="checkbox" name="pr" [(ngModel)]="p.recommended" /> Show as recommended</label>
          </div>
          @if (planChanges(d).length) { <p class="small mb-0">Changing: {{ planChanges(d).join(' · ') }}</p> }
          @else { <p class="small muted mb-0">Nothing changed yet.</p> }
        } @else {
        <p class="small muted mb-0" style="white-space:pre-line;max-height:160px;overflow-y:auto">Current value: <strong>{{ d.current }}</strong></p>
        <div class="ao-field"><label for="nv">New value</label>
          @if (d.targetType === 'TEMPLATE_BODY' || longSetting(d.targetKey)) { <textarea id="nv" class="ao-textarea" name="nv" rows="10" [(ngModel)]="d.newValue"></textarea> }
          @else { <input id="nv" class="ao-input" name="nv" [(ngModel)]="d.newValue" /> }</div>
        }
        <div class="ao-field"><label for="why">Reason</label><input id="why" class="ao-input" name="why" [(ngModel)]="d.reason" /></div>
        <div class="ao-row"><button class="ao-btn sm" type="submit">Submit for approval</button><button class="ao-btn ghost sm" type="button" (click)="draft.set(null)">Cancel</button></div>
      </form>
    }
    @if (cfg(); as c) {
      @if (pending().length) {
        <section class="ao-card mt-16" aria-labelledby="pend"><h2 id="pend" class="h">Waiting for approval ({{ pending().length }})</h2>
          <ul class="plain">@for (r of pending(); track r.id) {
            <li class="ao-row between"><span><strong>{{ r.targetType | label }} · {{ r.targetKey }}</strong>: {{ changeText(r.targetType, r.oldValue, r.newValue) }}<br />
              <span class="small muted">{{ r.reason }} · by {{ r.requestedBy }} · {{ r.requestedAt | inDateTime }}</span></span>
              @if (session.hasPermission('CONFIG_APPROVE')) { <span class="ao-row"><button class="ao-btn sm" (click)="decide(r.id, 'APPROVE')">Approve</button><button class="ao-btn ghost sm" (click)="decide(r.id, 'REJECT')">Reject</button></span> }
            </li>}</ul></section>
      }
      <nav class="ao-row mt-16" aria-label="Configuration sections">
        @for (t of tabs; track t[0]) { <button class="ao-btn sm" [class.secondary]="tab() !== t[0]" [attr.aria-pressed]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }
      </nav>
      <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table">
        @switch (tab()) {
          @case ('settings') {
            <table class="ao-table"><thead><tr><th scope="col">Setting</th><th scope="col">Value</th><th scope="col">Description</th><th scope="col">Updated</th><th scope="col"></th></tr></thead>
              <tbody>@for (s of c.settings; track s.key) { <tr><td class="mono small">{{ s.key }}</td><td><strong [attr.title]="s.value.length > 140 ? s.value : null">{{ short(s.value) }}</strong></td><td class="small">{{ s.description }}</td>
                <td class="small">{{ s.updatedBy || 'seed' }}</td><td>@if (canRequest()) { <button class="ao-btn ghost sm" [disabled]="s.pendingChange" (click)="edit('SETTING', s.key, s.value, s.key)">{{ s.pendingChange ? 'Pending' : 'Change' }}</button> }</td></tr> }</tbody></table>
          }
          @case ('steps') {
            <table class="ao-table"><thead><tr><th scope="col">Client</th><th scope="col">#</th><th scope="col">Step</th><th scope="col" class="num">SLA</th><th scope="col" class="num">Retries</th><th scope="col">Enabled</th><th scope="col"></th></tr></thead>
              <tbody>@for (s of c.steps; track s.clientType + s.stepCode) { <tr><td>{{ s.clientType }}</td><td>{{ s.seq }}</td><td>{{ s.title }} <span class="mono small muted">{{ s.stepCode }}</span></td>
                <td class="num">{{ s.slaSeconds | duration }}</td><td class="num">{{ s.maxRetries }}</td><td>{{ s.enabled ? 'Yes' : 'No' }}</td>
                <td>@if (canRequest()) { <button class="ao-btn ghost sm" (click)="edit('STEP_SLA', s.clientType + ':' + s.stepCode, '' + s.slaSeconds, 'SLA seconds · ' + s.title)">SLA</button>
                  <button class="ao-btn ghost sm" (click)="edit('STEP_MAX_RETRIES', s.clientType + ':' + s.stepCode, '' + s.maxRetries, 'Retries · ' + s.title)">Retries</button> }</td></tr> }</tbody></table>
          }
          @case ('plans') {
            <table class="ao-table"><thead><tr><th scope="col">Plan</th><th scope="col">Delivery</th><th scope="col">Intraday</th><th scope="col">F&O</th><th scope="col" class="num">Opening</th><th scope="col" class="num">AMC</th><th scope="col">Active</th><th scope="col"></th></tr></thead>
              <tbody>@for (p of c.plans; track p.code) { <tr><td><strong>{{ p.name }}</strong> @if (p.recommended) { <span class="chip brand">Recommended</span> }<br /><span class="small muted">{{ p.description }}</span></td><td>{{ p.delivery }}</td><td>{{ p.intraday }}</td><td>{{ p.fno }}</td>
                <td class="num">{{ p.openingFee | inr }}</td><td class="num">{{ p.amc | inr }}</td><td>{{ p.active ? 'Yes' : 'No' }}</td>
                <td>@if (canRequest()) {
                  @if (planPending(p.code)) { <span class="chip warning">Edit pending</span> }
                  @else { <button class="ao-btn ghost sm" (click)="editPlan(p)" [attr.aria-label]="'Edit plan ' + p.name">Edit</button> }
                  <button class="ao-btn ghost sm" (click)="edit('PLAN_ACTIVE', p.code, '' + p.active, 'Plan active · ' + p.name)">Active on/off</button> }</td></tr> }</tbody></table>
            <table class="ao-table"><caption class="small" style="text-align:left;padding:8px 12px">Segments</caption><thead><tr><th scope="col">Segment</th><th scope="col">Income proof</th><th scope="col">Minors</th><th scope="col">Trusts</th><th scope="col">Enabled</th><th scope="col"></th></tr></thead>
              <tbody>@for (s of c.segments; track s.code) { <tr><td>{{ s.name }}</td><td>{{ s.incomeProofRequired ? 'Required' : '—' }}</td><td>{{ s.allowedForMinor ? 'Allowed' : 'No' }}</td><td>{{ s.allowedForTrust ? 'Allowed' : 'No' }}</td><td>{{ s.enabled ? 'Yes' : 'No' }}</td>
                <td>@if (canRequest()) { <button class="ao-btn ghost sm" (click)="edit('SEGMENT_ENABLED', s.code, '' + s.enabled, 'Segment enabled · ' + s.name)">Enable/disable</button>
                  <button class="ao-btn ghost sm" (click)="edit('SEGMENT_INCOME_PROOF', s.code, '' + s.incomeProofRequired, 'Income proof · ' + s.name)">Income proof</button> }</td></tr> }</tbody></table>
          }
          @case ('docs') {
            <table class="ao-table"><thead><tr><th scope="col">Entity type</th><th scope="col">Document</th><th scope="col">Mandatory</th><th scope="col"></th></tr></thead>
              <tbody>@for (d of c.documentMatrix; track d.entityType + d.docType) { <tr><td>{{ d.entityType | label }}</td><td>{{ d.label }}</td><td>{{ d.mandatory ? 'Yes' : 'Optional' }}</td>
                <td>@if (canRequest()) { <button class="ao-btn ghost sm" (click)="edit('DOC_MANDATORY', d.entityType + ':' + d.docType, '' + d.mandatory, d.label)">Change</button> }</td></tr> }</tbody></table>
          }
          @case ('templates') {
            <p class="small muted" style="padding:0 4px">Emails are sent in the branded layout. Brand name, accent colour, support contacts and footer are the
              <strong>email.*</strong> settings under "SLA, retries &amp; thresholds".</p>
            @if (editing(); as et) {
              <ao-template-editor [t]="et" [canEdit]="canRequest() && !templatePending(et)" (closed)="editing.set(null)" (submitted)="editing.set(null); load()" />
              @if (templatePending(et)) { <p class="small muted">A change to this template is waiting for approval; edit it again after it is decided.</p> }
            }
            <table class="ao-table"><thead><tr><th scope="col">Template</th><th scope="col">Channel</th><th scope="col">Lang</th><th scope="col">Subject / message</th><th scope="col"></th></tr></thead>
              <tbody>@for (t of c.templates; track t.code + t.channel + t.lang) { <tr><td><strong>{{ templateName(t.code) }}</strong><br /><span class="mono small muted">{{ t.code }}</span></td>
                <td>{{ t.channel }}</td><td>{{ t.lang === 'hi' ? 'हिन्दी' : 'English' }}</td>
                <td class="small">@if (t.subject) { <strong>{{ t.subject }}</strong><br /> }<span class="muted clamp">{{ t.body }}</span></td>
                <td><button class="ao-btn ghost sm" (click)="editing.set(t); scrollTop()">{{ canRequest() ? 'Edit' : 'Preview' }}</button>
                  @if (templatePending(t)) { <span class="chip warning">Pending</span> }</td></tr> }</tbody></table>
          }
          @case ('history') {
            <table class="ao-table"><thead><tr><th scope="col">When</th><th scope="col">Item</th><th scope="col">Change</th><th scope="col">Status</th><th scope="col">Requested / decided</th></tr></thead>
              <tbody>@for (r of c.changeRequests; track r.id) { <tr><td class="small">{{ r.requestedAt | inDateTime }}</td><td>{{ r.targetType | label }} · <span class="mono small">{{ r.targetKey }}</span></td>
                <td class="small">{{ changeText(r.targetType, r.oldValue, r.newValue) }}<br /><span class="muted">{{ r.reason }}</span></td><td>{{ r.status | label }}</td><td class="small">{{ r.requestedBy }} / {{ r.decidedBy || '—' }}</td></tr> }</tbody></table>
          }
        }
      </div>
    }`,
    styles: [`.h { font-size: 1rem; } .plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
            .plan-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px 16px; }
            .plan-grid .wide { grid-column: 1 / -1; } .clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }`]
})
export class ConfigComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly session = inject(SessionService);
  readonly cfg = signal<ConfigView | null>(null);
  readonly draft = signal<Draft | null>(null);
  readonly tab = signal('settings');
  readonly tabs = [['settings', 'SLA, retries & thresholds'], ['steps', 'Workflow steps'], ['plans', 'Plans & segments'], ['docs', 'Entity documents'], ['templates', 'Notification templates'], ['history', 'Change history']];
  readonly pending = () => (this.cfg()?.changeRequests ?? []).filter(r => r.status === 'PENDING');
  readonly canRequest = () => this.session.hasPermission('CONFIG_REQUEST');
  /** Template open in the editor. */
  readonly editing = signal<TemplateView | null>(null);

  templateName(code: string): string {
    return TEMPLATE_INFO[code]?.name ?? code;
  }

  templatePending(t: TemplateView): boolean {
    const key = `${t.code}:${t.channel}:${t.lang}`;
    return this.pending().some(r => r.targetType.startsWith('TEMPLATE_') && r.targetKey === key);
  }

  scrollTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api.get<ConfigView>('/admin/config').subscribe(c => this.cfg.set(c));
  }

  editPlan(p: ConfigView['plans'][number]): void {
    const plan: PlanForm = { name: p.name, description: p.description, delivery: p.delivery, intraday: p.intraday, fno: p.fno,
      openingFee: Number(p.openingFee).toFixed(2), amc: Number(p.amc).toFixed(2), recommended: !!p.recommended, sortOrder: p.sortOrder ?? 0 };
    this.draft.set({ targetType: 'PLAN_DETAILS', targetKey: p.code, current: JSON.stringify(plan), newValue: '', reason: '', label: 'Plan · ' + p.name,
      plan: { ...plan } });
    window.scrollTo({ top: 0 });
  }

  planPending(code: string): boolean {
    return this.pending().some(r => r.targetType === 'PLAN_DETAILS' && r.targetKey === code);
  }

  /** The fields of a plan edit that differ from the current plan, as "Label: old → new". */
  planChanges(d: Draft): string[] {
    if (!d.plan) return [];
    const before = JSON.parse(d.current) as Record<string, unknown>;
    return this.diff(before, d.plan as unknown as Record<string, unknown>);
  }

  private diff(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
    const norm = (k: string, v: unknown) => (k === 'openingFee' || k === 'amc') ? Number(v).toFixed(2) : k === 'recommended' ? (v ? 'yes' : 'no') : String(v ?? '').trim();
    return Object.keys(PLAN_LABELS).filter(k => norm(k, a[k]) !== norm(k, b[k])).map(k => `${PLAN_LABELS[k]}: ${norm(k, a[k])} → ${norm(k, b[k])}`);
  }

  changeText(type: string, oldValue?: string, newValue?: string): string {
    if (type === 'PLAN_DETAILS') {
      try {
        const changes = this.diff(JSON.parse(oldValue || '{}'), JSON.parse(newValue || '{}'));
        return changes.length ? changes.join(' · ') : 'no change';
      } catch { /* fall through */ }
    }
    return `${this.short(oldValue ?? '')} → ${this.short(newValue ?? '')}`;
  }

  /** Long texts (the onboarding consent) are edited in a text box and shortened in lists. */
  longSetting(key: string): boolean {
    return key === 'consent.onboarding.text';
  }

  short(v: string): string {
    return v.length > 140 ? v.slice(0, 137) + '…' : v;
  }

  edit(targetType: string, targetKey: string, current: string, label: string): void {
    this.draft.set({ targetType, targetKey, current, newValue: current, reason: '', label });
    window.scrollTo({ top: 0 });
  }

  submitDraft(): void {
    const d = this.draft()!;
    if (d.plan) {
      if (!this.planChanges(d).length) { this.toast.error('Nothing changed in the plan'); return; }
      d.newValue = JSON.stringify({ ...d.plan, sortOrder: Number(d.plan.sortOrder) });
    }
    this.api.post('/admin/config/change-requests', { targetType: d.targetType, targetKey: d.targetKey, newValue: d.newValue, reason: d.reason }).subscribe({
      next: () => { this.toast.show('Change submitted for approval'); this.draft.set(null); this.load(); }, error: e => this.toast.error(apiError(e).message),
    });
  }

  decide(id: string, decision: string): void {
    this.api.post(`/admin/config/change-requests/${id}/decision`, { decision }).subscribe({
      next: () => { this.toast.show(decision === 'APPROVE' ? 'Change approved and live' : 'Change rejected'); this.load(); }, error: e => this.toast.error(apiError(e).message),
    });
  }
}

@Component({
    selector: 'ao-users',
    imports: [FormsModule, IndianDateTimePipe],
    template: `
    <h1>Users & roles</h1>
    @if (temp(); as t) { <div class="ao-alert warning" role="alert"><span class="icon">!</span><span>Temporary password for <strong>{{ t.user }}</strong>: <span class="mono">{{ t.password }}</span> — share it securely; it is shown only once and must be changed at first sign-in.</span></div> }
    <details class="ao-card mt-16"><summary><strong>+ Create user</strong></summary>
      <form class="ao-stack tight mt-16" (ngSubmit)="create()">
        <div class="ao-row"><input class="ao-input" style="width:auto" name="u" [(ngModel)]="nu.username" placeholder="username" aria-label="Username" />
          <input class="ao-input" style="width:auto" name="n" [(ngModel)]="nu.fullName" placeholder="Full name" aria-label="Full name" />
          <input class="ao-input" style="width:auto" name="e" [(ngModel)]="nu.email" placeholder="email" aria-label="Email" /></div>
        <fieldset><legend>Roles</legend><div class="ao-row">@for (r of roles(); track r.code) { <label class="ao-check"><input type="checkbox" [checked]="nu.roles.includes(r.code)" (change)="toggle(nu.roles, r.code)" /> {{ r.name }}</label> }</div></fieldset>
        <button class="ao-btn sm" type="submit">Create</button>
      </form></details>
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">User</th><th scope="col">Roles</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col"></th></tr></thead>
      <tbody>@for (u of users(); track u.id) {
        <tr><td><strong>{{ u.fullName }}</strong><br /><span class="small muted">{{ u.username }} · {{ u.email }}</span></td>
          <td>@for (r of u.roles; track r) { <span class="chip brand">{{ r }}</span> }</td>
          <td>@if (!u.enabled) { <span class="chip error">Disabled</span> } @else if (u.locked) { <span class="chip warning">Locked</span> } @else { <span class="chip success">Active</span> }</td>
          <td class="small">{{ u.lastLoginAt | inDateTime }}</td>
          <td class="ao-row"><button class="ao-btn ghost sm" (click)="act(u.id, u.enabled ? 'disable' : 'enable')">{{ u.enabled ? 'Disable' : 'Enable' }}</button>
            @if (u.locked) { <button class="ao-btn ghost sm" (click)="act(u.id, 'unlock')">Unlock</button> }
            <button class="ao-btn ghost sm" (click)="reset(u)">Reset password</button></td></tr>
      }</tbody></table></div>
    <h2 class="mt-24" style="font-size:1rem">Roles and permissions</h2>
    <ul class="plain">@for (r of roles(); track r.code) { <li class="ao-card flat"><strong>{{ r.name }}</strong> <span class="small muted">{{ r.description }}</span><br />
      @for (p of r.permissions; track p) { <span class="chip outline">{{ p }}</span> }</li> }</ul>`,
    styles: [`.plain { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; } summary { cursor: pointer; min-height: 40px; display: flex; align-items: center; }`]
})
export class UsersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly users = signal<UserView[]>([]);
  readonly roles = signal<RoleView[]>([]);
  readonly temp = signal<{ user: string; password: string } | null>(null);
  nu = { username: '', fullName: '', email: '', roles: [] as string[] };

  ngOnInit(): void {
    this.load();
    this.api.get<RoleView[]>('/admin/roles').subscribe(r => this.roles.set(r));
  }

  load(): void {
    this.api.get<UserView[]>('/admin/users').subscribe(u => this.users.set(u));
  }

  toggle(list: string[], v: string): void {
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
  }

  create(): void {
    this.api.post<{ user: UserView; temporaryPassword: string }>('/admin/users', this.nu).subscribe({
      next: r => { this.temp.set({ user: r.user.username, password: r.temporaryPassword }); this.nu = { username: '', fullName: '', email: '', roles: [] }; this.load(); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  act(id: string, action: string): void {
    this.api.post(`/admin/users/${id}/${action}`).subscribe({ next: () => this.load(), error: e => this.toast.error(apiError(e).message) });
  }

  reset(u: UserView): void {
    if (!confirm(`Reset the password for ${u.username}?`)) return;
    this.api.post<{ temporaryPassword: string }>(`/admin/users/${u.id}/reset-password`).subscribe({
      next: r => this.temp.set({ user: u.username, password: r.temporaryPassword }), error: e => this.toast.error(apiError(e).message),
    });
  }
}

@Component({
    selector: 'ao-audit',
    imports: [FormsModule, IndianDateTimePipe],
    template: `
    <h1>Audit log</h1>
    <form class="ao-row" (ngSubmit)="go(0)">
      <input class="ao-input" style="width:auto" name="a" [(ngModel)]="actor" placeholder="Actor" aria-label="Actor" />
      <input class="ao-input" style="width:auto" name="b" [(ngModel)]="action" placeholder="Action e.g. PII_REVEALED" aria-label="Action" />
      <input class="ao-input" style="width:auto" name="t" [(ngModel)]="target" placeholder="Target ref / app no" aria-label="Target" />
      <button class="ao-btn sm" type="submit">Search</button>
    </form>
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Scrollable table"><table class="ao-table"><thead><tr><th scope="col">When</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Outcome</th><th scope="col">IP</th><th scope="col">Details</th></tr></thead>
      <tbody>@for (l of page()?.items ?? []; track $index) {
        <tr><td class="small">{{ l.at | inDateTime }}</td><td>{{ l.actor }} <span class="small muted">{{ l.actorType }}</span></td><td class="mono small">{{ l.action }}</td>
          <td class="small">{{ l.targetType }} {{ l.targetRef }}</td><td><span [class]="'chip ' + (l.outcome === 'SUCCESS' ? 'success' : 'error')">{{ l.outcome }}</span></td><td class="small mono">{{ l.ip }}</td><td class="small">{{ l.details }}</td></tr>
      } @empty { <tr><td colspan="7" class="empty">No entries.</td></tr> }</tbody></table></div>
    @if (page(); as p) { <nav class="ao-row mt-16" aria-label="Pagination"><button class="ao-btn secondary sm" (click)="go(p.page - 1)" [disabled]="p.page === 0">← Previous</button>
      <span class="small">Page {{ p.page + 1 }} of {{ p.totalPages || 1 }}</span><button class="ao-btn secondary sm" (click)="go(p.page + 1)" [disabled]="p.page + 1 >= p.totalPages">Next →</button></nav> }`
})
export class AuditComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly page = signal<Page<AuditView> | null>(null);
  actor = '';
  action = '';
  target = '';

  ngOnInit(): void {
    this.go(0);
  }

  go(page: number): void {
    this.api.get<Page<AuditView>>('/admin/audit', { actor: this.actor, action: this.action, target: this.target, page, size: 50 }).subscribe(p => this.page.set(p));
  }
}
