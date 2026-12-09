import { HttpEventType } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDatePipe, IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';

interface GeoSummary {
  enabled: boolean; settings: Record<string, string>; databaseVersion?: string; databaseLoadedAt?: string; ipv4Ranges?: number; ipv6Ranges?: number; indiaRanges?: number;
  history: { id: number; fileName: string; ipv4Ranges: number; ipv6Ranges: number; indiaRanges: number; source: string; loadedBy: string; loadedAt: string }[];
  attempts: number; allowed: number; flagged: number; blocked: number; byCountry: Record<string, number>; byReason: Record<string, number>;
  daily: { date: string; total: number; allowed: number; flagged: number; blocked: number }[]; attribution: string;
}
interface GeoLog {
  attemptRef: string; appNo?: string; applicationId?: string; purpose: string; ipPrefix: string; ipVersion: number; viaProxy: boolean; country?: string;
  decision: string; reason: string; provider: string; providerStatus: string; databaseVersion?: string; vpnCheck: string; createdAt: string;
}

/** Geographical access control: India-only policy, IP database, restricted access logs and date-wise blocked attempts. */
@Component({
  selector: 'ao-geo-access',
  imports: [FormsModule, RouterLink, IndianDatePipe, IndianDateTimePipe, LabelPipe],
  template: `
  <h1 class="mb-0">Geographical access control</h1>
  <p class="muted">The country of the customer's IP is checked when the mobile number is entered (new application or resume), before any OTP is sent.
    The lookup runs on this server; no customer IP is sent outside. IP location is an access-control signal, not proof of residence.</p>
  @if (s(); as g) {
    <div class="kpis mt-8">
      <div class="ao-card"><div class="small muted">India-only check</div><div class="big">{{ g.enabled ? 'On' : 'Off' }}</div><div class="small muted">allowed: {{ g.settings['geo.allowed-countries'] }}</div></div>
      <div class="ao-card"><div class="small muted">Attempts (period)</div><div class="big">{{ g.attempts }}</div></div>
      <div class="ao-card"><div class="small muted">Allowed · flagged</div><div class="big">{{ g.allowed }} · {{ g.flagged }}</div></div>
      <div class="ao-card"><div class="small muted">Blocked</div><div class="big">{{ g.blocked }}</div></div>
    </div>
    <div class="ao-row wrap mt-16" style="align-items:flex-start;gap:16px">
      <section class="ao-card ao-stack tight" style="flex:1;min-width:300px" aria-labelledby="pol">
        <h2 id="pol" class="h mb-0">Policy</h2>
        <table class="ao-table small"><tbody>
          <tr><th scope="row">Unknown country</th><td>{{ g.settings['geo.unknown-policy'] | label }}</td></tr>
          <tr><th scope="row">IP database unavailable</th><td>{{ g.settings['geo.provider-failure-policy'] | label }}</td></tr>
          <tr><th scope="row">Private / local address</th><td>{{ g.settings['geo.private-ip-policy'] | label }}</td></tr>
          <tr><th scope="row">VPN / proxy / hosting</th><td>{{ g.settings['geo.vpn-policy'] | label }} <span class="muted">(no VPN data in DB-IP Lite)</span></td></tr>
          <tr><th scope="row">Trusted reverse proxies</th><td class="mono">{{ g.settings['geo.trusted-proxies'] }}</td></tr>
          <tr><th scope="row">Monthly auto-update</th><td>{{ g.settings['geo.auto-update'] === 'true' ? 'On' : 'Off' }}</td></tr>
        </tbody></table>
        <p class="small muted mb-0">Change these under <a routerLink="/admin/config">Configuration</a> (category GEO, second-admin approval).</p>
      </section>
      <section class="ao-card ao-stack tight" style="flex:1;min-width:300px" aria-labelledby="dbh">
        <h2 id="dbh" class="h mb-0">IP-to-country database</h2>
        @if (g.databaseVersion) {
          <p class="small mb-0"><strong>{{ g.databaseVersion }}</strong> · {{ g.ipv4Ranges }} IPv4 + {{ g.ipv6Ranges }} IPv6 ranges · {{ g.indiaRanges }} for India · loaded {{ g.databaseLoadedAt | inDateTime }}</p>
        } @else {
          <div class="ao-alert warning" role="status"><span class="icon" aria-hidden="true">!</span><span>No database loaded: checks follow the "database unavailable" policy.</span></div>
        }
        @if (canManage()) {
          <div class="ao-row wrap">
            <button class="ao-btn sm" type="button" [disabled]="busy()" (click)="download()">@if (busy()) { Loading… } @else { Download latest from DB-IP }</button>
            <label class="ao-btn ghost sm" for="geofile" style="cursor:pointer">Upload CSV / CSV.GZ</label>
            <input id="geofile" type="file" accept=".csv,.gz" class="sr-only" (change)="upload($event)" />
          </div>
        }
        <p class="small muted mb-0"><a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a> · free "IP to Country Lite", CC BY 4.0, updated monthly.</p>
        @if (g.history.length) {
          <details class="small"><summary>Load history</summary>
            <ul class="plain">@for (h of g.history; track h.id) { <li>{{ h.loadedAt | inDateTime }} · {{ h.fileName }} · {{ h.source | label }} by {{ h.loadedBy }} · {{ h.ipv4Ranges + h.ipv6Ranges }} ranges</li> }</ul></details>
        }
        <form class="ao-row wrap" (ngSubmit)="test()" aria-label="Test an IP address" style="align-items:flex-end">
          <div class="ao-field"><label for="tip">Test an IP</label><input id="tip" class="ao-input mono" name="tip" [(ngModel)]="testIp" placeholder="49.36.1.1" style="max-width:220px" /></div>
          <button class="ao-btn ghost sm" type="submit" [disabled]="!testIp.trim()">Check</button>
          @if (testResult(); as t) { <span class="small"><strong>{{ t['country'] }}</strong> → <span [class]="'chip ' + chip('' + t['decision'])">{{ '' + t['decision'] | label }}</span> ({{ '' + t['reason'] | label }})</span> }
        </form>
      </section>
    </div>
  }

  <form class="ao-card ao-row wrap mt-16" (ngSubmit)="load()" aria-label="Filters" style="align-items:flex-end">
    <div class="ao-field"><label for="g1">From</label><input id="g1" class="ao-input" type="date" name="g1" [(ngModel)]="f.from" /></div>
    <div class="ao-field"><label for="g2">To</label><input id="g2" class="ao-input" type="date" name="g2" [(ngModel)]="f.to" /></div>
    <div class="ao-field"><label for="g3">Decision</label><select id="g3" class="ao-select" name="g3" [(ngModel)]="f.decision"><option value="">All</option><option value="BLOCKED">Blocked</option><option value="ALLOWED_FLAGGED">Allowed, flagged</option><option value="ALLOWED">Allowed</option></select></div>
    <div class="ao-field"><label for="g4">Country</label><input id="g4" class="ao-input" name="g4" maxlength="7" [(ngModel)]="f.country" placeholder="US / Unknown" style="max-width:120px" /></div>
    <div class="ao-field"><label for="g5">Reason</label><select id="g5" class="ao-select" name="g5" [(ngModel)]="f.reason"><option value="">All</option>
      @for (r of reasons; track r) { <option [value]="r">{{ r | label }}</option> }</select></div>
    <button class="ao-btn sm" type="submit">Apply</button>
  </form>

  @if (s(); as g) {
    @if (g.daily.length) {
      <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Date-wise attempts">
        <table class="ao-table small"><caption class="small" style="text-align:left;padding:8px 12px">Date-wise attempts</caption>
          <thead><tr><th scope="col">Date</th><th scope="col" class="num">Attempts</th><th scope="col" class="num">Allowed</th><th scope="col" class="num">Flagged</th><th scope="col" class="num">Blocked</th></tr></thead>
          <tbody>@for (d of g.daily; track d.date) { <tr><td>{{ d.date | inDate }}</td><td class="num">{{ d.total }}</td><td class="num">{{ d.allowed }}</td><td class="num">{{ d.flagged }}</td><td class="num"><strong>{{ d.blocked }}</strong></td></tr> }</tbody></table></div>
    }
  }
  <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Access log">
    <table class="ao-table small"><caption class="small" style="text-align:left;padding:8px 12px">Restricted access log (IP shown only as its /24 or /48 network)</caption>
      <thead><tr><th scope="col">Time</th><th scope="col">Reference</th><th scope="col">Purpose</th><th scope="col">Network</th><th scope="col">Country</th><th scope="col">Decision</th><th scope="col">Provider</th><th scope="col">Application</th></tr></thead>
      <tbody>@for (l of logs(); track l.attemptRef) {
        <tr><td>{{ l.createdAt | inDateTime }}</td><td class="mono">{{ l.attemptRef }}</td><td>{{ l.purpose | label }}</td>
          <td class="mono">{{ l.ipPrefix }}@if (l.viaProxy) { <br /><span class="muted">via proxy</span> }</td><td>{{ l.country || 'Unknown' }}</td>
          <td><span [class]="'chip ' + chip(l.decision)">{{ l.decision | label }}</span><br /><span class="muted">{{ l.reason | label }}</span></td>
          <td>{{ l.providerStatus | label }}<br /><span class="muted">{{ l.databaseVersion || '—' }}</span></td>
          <td>@if (l.applicationId) { <a [routerLink]="['/admin/applications', l.applicationId]">{{ l.appNo }}</a> } @else { — }</td></tr>
      } @empty { <tr><td colspan="8" class="muted">No attempts for these filters.</td></tr> }</tbody></table></div>
  `,
  styles: [`.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; } .kpis .big { font-size: 1.4rem; font-weight: 700; }`],
})
export class GeoAccessComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly s = signal<GeoSummary | null>(null);
  readonly logs = signal<GeoLog[]>([]);
  readonly busy = signal(false);
  readonly testResult = signal<Record<string, unknown> | null>(null);
  readonly reasons = ['ALLOWED_COUNTRY', 'COUNTRY_NOT_ALLOWED', 'UNKNOWN_COUNTRY', 'PROVIDER_UNAVAILABLE', 'PRIVATE_IP', 'INVALID_IP'];
  f = { from: '', to: '', decision: '', country: '', reason: '' };
  testIp = '';

  canManage(): boolean { return this.session.hasPermission('GEO_MANAGE'); }
  chip(d: string): string { return ({ ALLOWED: 'success', ALLOWED_FLAGGED: 'warning', BLOCKED: 'error' } as Record<string, string>)[d] ?? 'outline'; }

  ngOnInit(): void { this.load(); }

  load(): void {
    const range = { from: this.f.from, to: this.f.to };
    this.api.get<GeoSummary>('/admin/geo/summary', range).subscribe({ next: s => this.s.set(s), error: e => this.toast.error(apiError(e).message) });
    this.api.get<GeoLog[]>('/admin/geo/logs', { ...this.f }).subscribe({ next: l => this.logs.set(l), error: e => this.toast.error(apiError(e).message) });
  }

  download(): void {
    this.busy.set(true);
    this.api.post<Record<string, unknown>>('/admin/geo/database/download').subscribe({
      next: r => { this.busy.set(false); this.toast.show(`Loaded ${r['version']}`); this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  upload(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files && input.files.length ? input.files[0] : null;
    input.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    this.busy.set(true);
    this.api.upload<Record<string, unknown>>('/admin/geo/database', fd).subscribe({
      next: e => { if (e.type === HttpEventType.Response) { this.busy.set(false); this.toast.show(`Loaded ${e.body?.['version']}`); this.load(); } },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  test(): void {
    this.api.post<Record<string, unknown>>('/admin/geo/test', { ip: this.testIp.trim() }).subscribe({ next: r => this.testResult.set(r), error: e => this.toast.error(apiError(e).message) });
  }
}
