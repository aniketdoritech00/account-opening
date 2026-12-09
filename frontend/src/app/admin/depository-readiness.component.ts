import { TitleCasePipe } from '@angular/common';
import { Component, Input, OnChanges, inject, signal } from '@angular/core';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Issue { severity: 'BLOCK' | 'WARN' | 'INFO'; code: string; section: string; message: string; }
interface Readiness { target: string; status: 'READY' | 'BLOCKED' | 'MANUAL'; summary: string; issues: Issue[]; preview: Record<string, string>; checkedAt: string; blocksApproval: boolean; }
interface Snapshot { target: string; schemaVersion: number; sha256: string; readinessStatus: string; builtAt: string; builtBy: string; }
interface ClientId { boId: string; status: string; reservedAt?: string; usedAt?: string; }
interface OrderEvent { event: string; httpStatus?: number; nsdlStatus?: string; detail?: string; at: string; }
interface Order { id: string; requestReference?: string; mode: string; boId?: string; status: string; nsdlStatus?: string; error?: string; sendAttempts: number;
  checkCount: number; registeredAt?: string; activatedAt?: string; nextCheckAt?: string; createdAt: string; defaults: Record<string, string>; events: OrderEvent[]; }
interface Panel { readiness: Readiness; snapshot?: Snapshot; history: Snapshot[]; clientId?: ClientId; orders: Order[]; nsdlMode: string; }

/** Pre-flight of the NSDL / CDSL request on the review and Applicant 360 screens. */
@Component({
  selector: 'ao-depository-readiness',
  imports: [IndianDateTimePipe, TitleCasePipe],
  template: `
  @if (panel(); as p) {
    <section class="ao-card ao-stack tight" aria-labelledby="dph">
      <div class="ao-row between wrap">
        <h2 id="dph" class="h mb-0">Depository readiness · {{ p.readiness.target }}</h2>
        <span class="ao-row"><span [class]="'chip ' + chip(p.readiness.status)">{{ statusLabel(p.readiness.status) }}</span>
          <button class="ao-btn ghost sm" type="button" (click)="load()" [disabled]="busy()">Re-check</button></span>
      </div>
      <p class="small mb-0">{{ p.readiness.summary }} · checked {{ p.readiness.checkedAt | inDateTime }}</p>
      @if (p.readiness.blocksApproval) {
        <div class="ao-alert error" role="alert"><span class="icon" aria-hidden="true">!</span>
          <span>The checker cannot approve until the blocking issues are fixed (setting <span class="mono">depository.readiness.block-approval</span>).
            Return the application to the applicant for data they must correct.</span></div>
      }
      @if (p.readiness.issues.length) {
        <ul class="plain small issues" aria-label="Readiness findings">
          @for (i of sorted(p.readiness.issues); track $index) {
            <li><span [class]="'chip ' + sevChip(i.severity)">{{ sevLabel(i.severity) }}</span> <strong>{{ i.section }}</strong> · {{ i.message }}
              @if (i.code === 'BANK_BRANCH_ADDRESS' && canManage()) { <button class="ao-btn ghost sm" type="button" (click)="refreshBank()" [disabled]="busy()">Refresh bank branch</button> }</li>
          }
        </ul>
      } @else { <p class="small muted mb-0">No findings.</p> }
      @if (keys(p.readiness.preview).length) {
        <details><summary class="small"><strong>How it will be sent</strong> <span class="muted">(state codes, address lines, short name)</span></summary>
          <dl class="ao-dl small mt-8">@for (k of keys(p.readiness.preview); track k) { <dt>{{ k }}</dt><dd class="mono">{{ p.readiness.preview[k] }}</dd> }</dl>
        </details>
      }
      @if (p.snapshot; as s) {
        <p class="small muted mb-0">Request snapshot v{{ s.schemaVersion }} built {{ s.builtAt | inDateTime }} by {{ s.builtBy }} ({{ statusLabel(s.readinessStatus) }})
          · SHA-256 <span class="mono">{{ s.sha256.slice(0, 16) }}…</span>@if (p.history.length > 1) { · {{ p.history.length - 1 }} earlier }</p>
      } @else { <p class="small muted mb-0">The request snapshot is built when the application is approved.</p> }
      @if (p.clientId; as c) {
        <p class="small mb-0">Client ID <strong class="mono">{{ c.boId }}</strong> <span class="chip outline">{{ c.status | titlecase }}</span>
          · reserved {{ c.reservedAt | inDateTime }}</p>
      }
      @for (o of p.orders; track o.id) {
        <details class="order" [open]="$first">
          <summary class="small"><strong>NSDL order <span class="mono">{{ o.requestReference }}</span></strong>
            <span [class]="'chip ' + orderChip(o.status)">{{ o.status | titlecase }}</span>
            @if (o.mode !== 'PRODUCTION') { <span class="chip outline">{{ o.mode }}</span> }
            @if (o.boId) { <span class="mono">BO {{ o.boId }}</span> }</summary>
          <p class="small mb-0 mt-8">Sent {{ o.sendAttempts }}× · checked {{ o.checkCount }}×
            @if (o.registeredAt) { · registered {{ o.registeredAt | inDateTime }} } @if (o.activatedAt) { · active {{ o.activatedAt | inDateTime }} }
            @if (o.nextCheckAt && o.status === 'REGISTERED') { · next check {{ o.nextCheckAt | inDateTime }} }</p>
          @if (o.error) { <p class="small mb-0" style="color:var(--ao-error-text)">{{ o.error }}</p> }
          <ol class="plain small timeline">@for (e of o.events; track $index) {
            <li><span class="muted">{{ e.at | inDateTime }}</span> · <strong>{{ e.event | titlecase }}</strong>
              @if (e.httpStatus) { · HTTP {{ e.httpStatus }} } @if (e.nsdlStatus) { · NSDL {{ e.nsdlStatus }} } @if (e.detail) { · {{ e.detail }} }</li>
          }</ol>
          @if (keys(o.defaults).length) { <p class="small muted mb-0">NSDL defaults: @for (k of keys(o.defaults); track k) { {{ k }} {{ o.defaults[k] }}; }</p> }
        </details>
      }
    </section>
  }`,
  styles: [`.order summary { cursor: pointer; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-height: 36px; }
            .timeline { list-style: none; padding: 0; margin: 6px 0 0; } .timeline li { padding: 2px 0; }
            .issues { list-style: none; padding: 0; margin: 0; } .issues li { padding: 4px 0; border-bottom: 1px solid var(--ao-line); } .issues li:last-child { border-bottom: 0; }`],
})
export class DepositoryReadinessComponent implements OnChanges {
  @Input({ required: true }) appId!: string;
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly panel = signal<Panel | null>(null);
  readonly busy = signal(false);

  ngOnChanges(): void { this.load(); }

  canManage(): boolean { return this.session.hasPermission('DEPOSITORY_READINESS_MANAGE'); }
  keys(o: Record<string, string>): string[] { return Object.keys(o ?? {}); }

  load(): void {
    if (!this.appId || !this.session.hasPermission('DEPOSITORY_READINESS_VIEW')) return;
    this.busy.set(true);
    this.api.get<Panel>(`/admin/applications/${this.appId}/depository-readiness`).subscribe({
      next: p => { this.panel.set(p); this.busy.set(false); }, error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  refreshBank(): void {
    this.busy.set(true);
    this.api.post<{ updated: boolean; message: string; panel: Panel }>(`/admin/applications/${this.appId}/depository-readiness/refresh-bank`).subscribe({
      next: r => { this.panel.set(r.panel); this.busy.set(false); r.updated ? this.toast.show(r.message) : this.toast.error(r.message); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  sorted(list: Issue[]): Issue[] {
    const rank = { BLOCK: 0, WARN: 1, INFO: 2 } as const;
    return [...list].sort((a, b) => rank[a.severity] - rank[b.severity]);
  }

  chip(s: string): string { return s === 'READY' ? 'success' : s === 'BLOCKED' ? 'error' : 'info'; }
  statusLabel(s: string): string { return s === 'READY' ? 'Ready to send' : s === 'BLOCKED' ? 'Not ready' : s === 'MANUAL' ? 'Manual processing' : s; }
  orderChip(s: string): string { return s === 'ACTIVE' ? 'success' : s === 'REGISTERED' || s === 'SENT' ? 'info' : s === 'FAILED' ? 'error' : 'warning'; }
  sevChip(s: string): string { return s === 'BLOCK' ? 'error' : s === 'WARN' ? 'warning' : 'outline'; }
  sevLabel(s: string): string { return s === 'BLOCK' ? 'Blocking' : s === 'WARN' ? 'Check' : 'Info'; }
}
