import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Stock { depository: string; dpId: string; free: number; reserved: number; used: number; voided: number; low: boolean; }
interface RangeView { id: string; depository: string; dpId: string; firstId: string; lastId: string; count: number; sourceRef: string; status: string;
  requestedBy: string; requestedAt: string; decidedBy?: string; decidedAt?: string; note?: string; }
interface IdView { depository: string; dpId: string; clientId: string; boId: string; status: string; appNo?: string; applicationId?: string;
  reservedAt?: string; usedAt?: string; voidedAt?: string; note?: string; }
interface Overview { stock: Stock[]; ranges: RangeView[]; recent: IdView[]; lowStockLevel: number; reuseAfterFailure: boolean; configuredNsdlDpId: string; configuredCdslDpId: string; }

/** Pool of pre-generated depository client IDs: stock, ranges (second-admin approval), allocations, lookup and void. */
@Component({
  selector: 'ao-client-ids',
  imports: [FormsModule, RouterLink, IndianDateTimePipe],
  template: `
  <h1 class="mb-0">Client IDs</h1>
  <p class="muted">Pre-generated client IDs from the depository. One is reserved for each application when it is approved, used once the
    depository registers the account, and never reused after a rejection{{ ov()?.reuseAfterFailure ? ' (reuse is switched on)' : '' }}.
    A range entered here is live only after a <strong>second admin</strong> approves it.</p>

  @if (ov(); as o) {
    <div class="stock mt-8">
      @for (s of o.stock; track s.depository + s.dpId) {
        <section class="ao-card ao-stack tight" [attr.aria-label]="s.depository + ' ' + s.dpId">
          <div class="ao-row between"><strong>{{ s.depository }} · <span class="mono">{{ s.dpId }}</span></strong>
            @if (s.low) { <span class="chip warning">Low: below {{ o.lowStockLevel }}</span> } @else { <span class="chip success">OK</span> }</div>
          <div class="nums"><span><b>{{ s.free }}</b> free</span><span><b>{{ s.reserved }}</b> reserved</span><span><b>{{ s.used }}</b> used</span><span><b>{{ s.voided }}</b> void</span></div>
        </section>
      } @empty { <p class="small muted">No client IDs yet. Enter the range the depository gave you below.</p> }
    </div>
    <p class="small muted mt-8 mb-0">Our DP IDs (Configuration): NSDL <span class="mono">{{ o.configuredNsdlDpId || 'not maintained' }}</span>
      · CDSL <span class="mono">{{ o.configuredCdslDpId || 'not maintained' }}</span>. Only IDs of the maintained DP are handed out, and ranges must be for it.</p>

    <div class="ao-row wrap mt-16" style="align-items:flex-start;gap:16px">
      @if (canManage()) {
        <form class="ao-card ao-stack tight" style="flex:1;min-width:300px" (ngSubmit)="add()" aria-labelledby="addh">
          <h2 id="addh" class="h mb-0">Enter a range</h2>
          <div class="ao-row wrap">
            <div class="ao-field"><label for="dep">Depository</label>
              <select id="dep" class="ao-select" name="dep" [(ngModel)]="f.depository" (ngModelChange)="f.depository = $event; fillDp()"><option>NSDL</option><option>CDSL</option></select></div>
            <div class="ao-field"><label for="dp">DP ID</label><input id="dp" class="ao-input mono" name="dp" [(ngModel)]="f.dpId" maxlength="8" placeholder="IN300000" style="max-width:140px" /></div>
          </div>
          <div class="ao-row wrap">
            <div class="ao-field"><label for="fi">First client ID</label><input id="fi" class="ao-input mono" name="fi" [(ngModel)]="f.firstId" maxlength="8" inputmode="numeric" style="max-width:140px" /></div>
            <div class="ao-field"><label for="la">Last client ID</label><input id="la" class="ao-input mono" name="la" [(ngModel)]="f.lastId" maxlength="8" inputmode="numeric" style="max-width:140px" /></div>
            <span class="small muted" style="align-self:center">{{ count() }}</span>
          </div>
          <div class="ao-field"><label for="sr">Depository reference (letter / email / ticket)</label><input id="sr" class="ao-input" name="sr" [(ngModel)]="f.sourceRef" maxlength="120" /></div>
          <div><button class="ao-btn sm" type="submit" [disabled]="busy()">Send for approval</button></div>
        </form>
      }
      <form class="ao-card ao-stack tight" style="flex:1;min-width:300px" (ngSubmit)="lookup()" aria-labelledby="lkh">
        <h2 id="lkh" class="h mb-0">Find a client ID</h2>
        <div class="ao-row wrap">
          <div class="ao-field"><label for="ld">Depository</label><select id="ld" class="ao-select" name="ld" [(ngModel)]="q.depository" (ngModelChange)="q.depository = $event; fillDp()"><option>NSDL</option><option>CDSL</option></select></div>
          <div class="ao-field"><label for="lp">DP ID</label><input id="lp" class="ao-input mono" name="lp" [(ngModel)]="q.dpId" maxlength="8" style="max-width:140px" /></div>
          <div class="ao-field"><label for="lc">Client ID</label><input id="lc" class="ao-input mono" name="lc" [(ngModel)]="q.clientId" maxlength="8" style="max-width:140px" /></div>
          <button class="ao-btn ghost sm" type="submit" style="align-self:flex-end">Find</button>
        </div>
        @if (found(); as x) {
          <p class="small mb-0"><strong class="mono">{{ x.boId }}</strong> · <span [class]="'chip ' + chip(x.status)">{{ x.status }}</span>
            @if (x.appNo) { · <a [routerLink]="['/admin/applications', x.applicationId]">{{ x.appNo }}</a> }
            @if (x.note) { <br /><span class="muted">{{ x.note }}</span> }</p>
          @if (canManage() && (x.status === 'FREE' || x.status === 'RESERVED')) {
            <div class="ao-row wrap"><input class="ao-input" name="vr" [(ngModel)]="voidReason" placeholder="Reason to void" style="flex:1" aria-label="Reason to void" />
              <button class="ao-btn ghost sm" type="button" (click)="voidIt(x)" [disabled]="voidReason.trim().length < 5">Void</button></div>
          }
        }
      </form>
    </div>

    <section class="ao-card mt-16" aria-labelledby="rh"><h2 id="rh" class="h">Ranges</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Client ID ranges">
        <table class="ao-table small"><thead><tr><th scope="col">Depository · DP</th><th scope="col">Range</th><th scope="col" class="num">IDs</th>
          <th scope="col">Reference</th><th scope="col">Entered</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
          <tbody>@for (r of o.ranges; track r.id) {
            <tr><td>{{ r.depository }} · <span class="mono">{{ r.dpId }}</span></td><td class="mono">{{ r.firstId }}–{{ r.lastId }}</td><td class="num">{{ r.count }}</td>
              <td>{{ r.sourceRef }}</td><td>{{ r.requestedBy }}<br /><span class="muted">{{ r.requestedAt | inDateTime }}</span></td>
              <td><span [class]="'chip ' + chip(r.status)">{{ r.status }}</span>@if (r.decidedBy) { <br /><span class="muted">{{ r.decidedBy }} · {{ r.decidedAt | inDateTime }}</span> }
                @if (r.note) { <br /><span class="muted">{{ r.note }}</span> }</td>
              <td>@if (r.status === 'PENDING' && canManage()) {
                <button class="ao-btn sm" type="button" (click)="decide(r, 'APPROVE')" [disabled]="busy()">Approve</button>
                <button class="ao-btn ghost sm" type="button" (click)="decide(r, 'REJECT')" [disabled]="busy()">Reject</button> }</td></tr>
          } @empty { <tr><td colspan="7" class="muted">No ranges entered yet.</td></tr> }</tbody></table></div>
    </section>

    <section class="ao-card mt-16" aria-labelledby="ah"><h2 id="ah" class="h">Recent allocations</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Recent client ID allocations">
        <table class="ao-table small"><thead><tr><th scope="col">BO ID</th><th scope="col">Status</th><th scope="col">Application</th><th scope="col">Reserved</th><th scope="col">Used / void</th></tr></thead>
          <tbody>@for (x of o.recent; track x.boId) {
            <tr><td class="mono">{{ x.boId }}</td><td><span [class]="'chip ' + chip(x.status)">{{ x.status }}</span></td>
              <td>@if (x.appNo) { <a [routerLink]="['/admin/applications', x.applicationId]">{{ x.appNo }}</a> } @else { — }</td>
              <td>{{ x.reservedAt | inDateTime }}</td><td>{{ (x.usedAt || x.voidedAt) | inDateTime }}@if (x.note) { <br /><span class="muted">{{ x.note }}</span> }</td></tr>
          } @empty { <tr><td colspan="5" class="muted">No client ID handed out yet.</td></tr> }</tbody></table></div>
    </section>
  }`,
  styles: [`.stock { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
            .nums { display: flex; gap: 14px; flex-wrap: wrap; } .nums b { font-size: 1.15rem; }`],
})
export class ClientIdsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly ov = signal<Overview | null>(null);
  readonly found = signal<IdView | null>(null);
  readonly busy = signal(false);
  f = { depository: 'NSDL', dpId: '', firstId: '', lastId: '', sourceRef: '' };
  q = { depository: 'NSDL', dpId: '', clientId: '' };
  voidReason = '';

  canManage(): boolean { return this.session.hasPermission('CLIENT_ID_MANAGE'); }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.get<Overview>('/admin/client-ids').subscribe({
      next: o => { this.ov.set(o); this.fillDp(); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  /** Pre-fills the DP ID of the chosen depository with the maintained one. */
  fillDp(): void {
    const o = this.ov();
    if (!o) return;
    const dp = (d: string) => d === 'CDSL' ? o.configuredCdslDpId : o.configuredNsdlDpId;
    if (dp(this.f.depository)) this.f.dpId = dp(this.f.depository);
    if (dp(this.q.depository)) this.q.dpId = dp(this.q.depository);
  }

  count(): string {
    const a = Number(this.f.firstId), b = Number(this.f.lastId);
    return /^\d{8}$/.test(this.f.firstId) && /^\d{8}$/.test(this.f.lastId) && b >= a ? `${(b - a + 1).toLocaleString('en-IN')} IDs` : '';
  }

  add(): void {
    this.busy.set(true);
    this.api.post('/admin/client-ids/ranges', { ...this.f, dpId: this.f.dpId.trim().toUpperCase() }).subscribe({
      next: () => { this.busy.set(false); this.toast.show('Range sent for approval: a second admin approves it in the list below'); this.f = { ...this.f, firstId: '', lastId: '', sourceRef: '' }; this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  decide(r: RangeView, decision: 'APPROVE' | 'REJECT'): void {
    let note: string | null = null;
    if (decision === 'REJECT') {
      note = prompt('Why is this range rejected?');
      if (!note) return;
    } else if (!confirm(`Approve ${r.count} ${r.depository} client IDs ${r.firstId}–${r.lastId} for DP ${r.dpId}? They become available at once.`)) return;
    this.busy.set(true);
    this.api.post(`/admin/client-ids/ranges/${r.id}/decision`, { decision, note }).subscribe({
      next: () => { this.busy.set(false); this.toast.show(decision === 'APPROVE' ? 'Range approved: the IDs are available' : 'Range rejected'); this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  lookup(): void {
    this.found.set(null);
    this.api.get<IdView>('/admin/client-ids/lookup', { depository: this.q.depository, dpId: this.q.dpId.trim().toUpperCase(), clientId: this.q.clientId.trim() })
      .subscribe({ next: x => this.found.set(x), error: e => this.toast.error(apiError(e).message) });
  }

  voidIt(x: IdView): void {
    if (!confirm(`Void client ID ${x.boId}? It will never be handed out.`)) return;
    this.api.post<IdView>('/admin/client-ids/void', { depository: x.depository, dpId: x.dpId, clientId: x.clientId, reason: this.voidReason.trim() }).subscribe({
      next: v => { this.found.set(v); this.voidReason = ''; this.toast.show('Client ID voided'); this.load(); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  chip(s: string): string {
    return s === 'FREE' || s === 'APPROVED' ? 'success' : s === 'RESERVED' || s === 'PENDING' ? 'info' : s === 'USED' ? 'brand' : s === 'VOID' || s === 'REJECTED' ? 'error' : 'outline';
  }
}
