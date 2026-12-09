import { Component, Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subject } from 'rxjs';
import { API_ROOT } from '../core/app-base';
import { ApiService, apiError } from '../core/api.service';
import { AdminProfile, AdminSession } from '../core/models';
import { SessionService } from '../core/session.service';
import { ThemeService } from '../core/ui';
import { IconComponent } from '../shared/icon.component';

/** Server-sent events via fetch (so the bearer token travels in a header, never in the URL). Reconnects with back-off. */
@Injectable({ providedIn: 'root' })
export class LiveFeed implements OnDestroy {
  private readonly session = inject(SessionService);
  readonly events = new Subject<{ type: string; data: { applicationId?: string; kind?: string; step?: string } }>();
  readonly connected = signal(false);
  private abort?: AbortController;
  private retry = 1000;
  private running = false;

  start(): void {
    if (this.running) return;
    this.running = true;
    this.connect();
  }

  stop(): void {
    this.running = false;
    this.abort?.abort();
    this.connected.set(false);
  }

  private async connect(): Promise<void> {
    if (!this.running) return;
    const token = this.session.tokenFor('/api/v1/admin/');
    this.abort = new AbortController();
    try {
      const res = await fetch(`${API_ROOT}/api/v1/admin/stream`, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: this.abort.signal });
      if (res.status === 401) await new Promise<void>(r => this.session.refresh('staff').subscribe(() => r()));
      if (!res.ok || !res.body) throw new Error('stream ' + res.status);
      this.connected.set(true);
      this.retry = 1000;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          let type = 'message';
          let data = '';
          chunk.split('\n').forEach(l => {
            if (l.startsWith('event:')) type = l.slice(6).trim();
            if (l.startsWith('data:')) data += l.slice(5).trim();
          });
          try { this.events.next({ type, data: data ? JSON.parse(data) : {} }); } catch { /* ignore malformed */ }
        }
      }
    } catch {
      /* network error or abort */
    }
    this.connected.set(false);
    if (this.running) {
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(this.retry * 2, 30000);
    }
  }

  ngOnDestroy(): void {
    this.stop();
  }
}

const NAV = [
  { path: 'board', label: 'Live Board', icon: 'board', perms: ['DASHBOARD_VIEW'] },
  { path: 'applications', label: 'Applications', icon: 'list', perms: ['APPLICATION_VIEW'] },
  { path: 'analytics', label: 'Funnel & Analytics', icon: 'chart', perms: ['ANALYTICS_VIEW', 'DASHBOARD_VIEW'] },
  { path: 'alerts', label: 'SLA Alerts', icon: 'alert', perms: ['DASHBOARD_VIEW'] },
  { path: 'reviews', label: 'Review Queue', icon: 'check', perms: ['REVIEW_MAKE', 'REVIEW_CHECK', 'APPLICATION_VIEW'] },
  { path: 'jobs', label: 'Backoffice Jobs', icon: 'refresh', perms: ['JOB_VIEW'] },
  { path: 'support', label: 'Help requests', icon: 'phone', perms: ['APPLICATION_NUDGE', 'APPLICATION_VIEW'] },
  { path: 'reports', label: 'Reports', icon: 'download', perms: ['REPORT_EXPORT'] },
  { path: 'config', label: 'Configuration', icon: 'gear', perms: ['CONFIG_VIEW'] },
  { path: 'users', label: 'Users & Roles', icon: 'users', perms: ['USER_MANAGE'] },
  { path: 'pdf-templates', label: 'PDF templates', icon: 'download', perms: ['PDF_TEMPLATE_VIEW'] },
  { path: 'code-masters', label: 'Code masters', icon: 'list', perms: ['CODE_MASTER_VIEW'] },
  { path: 'kra-districts', label: 'KRA districts', icon: 'list', perms: ['CODE_MASTER_VIEW'] },
  { path: 'backoffice-export', label: 'Trading back office', icon: 'list', perms: ['BACKOFFICE_EXPORT'] },
  { path: 'dev-tools', label: 'Developer tools', icon: 'list', perms: ['DEV_PURGE'] },
  { path: 'depository-orders', label: 'Depository orders', icon: 'list', perms: ['DEPOSITORY_ORDERS_VIEW'] },
  { path: 'cdsl-uploads', label: 'CDSL uploads', icon: 'download', perms: ['DEPOSITORY_ORDERS_VIEW'] },
  { path: 'kra-submissions', label: 'KRA submissions', icon: 'id', perms: ['KRA_VIEW'] },
  { path: 'client-ids', label: 'Client IDs', icon: 'list', perms: ['CLIENT_ID_VIEW'] },
  { path: 'ai-assistant', label: 'AI assistant', icon: 'help', perms: ['ASSIST_VIEW'] },
  { path: 'geo-access', label: 'Geo access', icon: 'shield', perms: ['GEO_VIEW'] },
  { path: 'digio-billing', label: 'Digio billing', icon: 'chart', perms: ['DIGIO_BILLING_VIEW'] },
  { path: 'identity-exceptions', label: 'Identity exceptions', icon: 'id', perms: ['IDENTITY_VIEW'] },
  { path: 'restricted-pans', label: 'Restricted PANs', icon: 'lock', perms: ['RESTRICTED_PAN_VIEW', 'RESTRICTED_PAN_MANAGE'] },
  { path: 'audit', label: 'Audit log', icon: 'shield', perms: ['AUDIT_VIEW'] },
];

@Component({
    selector: 'ao-admin-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent],
    template: `
    <div class="shell">
      <nav class="side" aria-label="Operations console">
        <a routerLink="/admin/board" class="brandbar"><img src="assets/doritech-logo.png" alt="Doritech" /><span class="sr-only"> operations console home</span></a>
        <p class="section" aria-hidden="true">Operations console</p>
        <ul>
          @for (n of nav(); track n.path) {
            <li><a [routerLink]="['/admin', n.path]" routerLinkActive="on" ariaCurrentWhenActive="page"><ao-icon [name]="n.icon" [size]="20" /><span>{{ n.label }}</span></a></li>
          }
        </ul>
        <div class="me">
          <span class="avatar" aria-hidden="true">{{ initials() }}</span>
          <span class="who"><strong>{{ session.admin()?.fullName }}</strong><span class="small sub">{{ session.admin()?.roles?.join(', ') }}</span></span>
        </div>
      </nav>
      <div class="main">
        <header class="top">
          <span class="top-title">Account opening operations</span>
          <div class="ao-row" style="gap:8px;margin-left:auto">
            <button type="button" class="ao-btn ghost sm" (click)="theme.cycle()" aria-label="Switch colour theme" title="Switch colour theme"><ao-icon [name]="isDark() ? 'sun' : 'moon'" [size]="20" /></button>
            <button type="button" class="ao-btn secondary sm" (click)="logout()"><ao-icon name="logout" [size]="18" /> Sign out</button>
          </div>
        </header>
        <main id="main" class="content"><router-outlet /></main>
      </div>
    </div>`,
    styles: [`
    .shell { display: grid; grid-template-columns: 248px minmax(0, 1fr); min-height: 100vh; }
    .side { background: var(--ao-surface); border-right: 1px solid var(--ao-line-soft); display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; overflow-y: auto; padding: 0 12px 14px; }
    .brandbar { display: flex; align-items: center; height: 62px; margin: 0 -12px 12px; padding: 0 20px; background: #fff; border-bottom: 1px solid var(--ao-line-soft); }
    .brandbar img { height: 46px; width: auto; display: block; }
    .section { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--ao-muted); padding: 0 12px; margin: 0 0 6px; }
    .side ul { list-style: none; margin: 0; padding: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .side li a { position: relative; display: flex; gap: 12px; align-items: center; min-height: 42px; padding: 0 12px; border-radius: 8px; color: var(--ao-ink-2); text-decoration: none; font-size: .9rem; font-weight: 500; }
    .side li a ao-icon { color: var(--ao-muted); }
    .side li a:hover { background: var(--ao-surface-2); color: var(--ao-ink); }
    .side li a.on { background: var(--ao-brand-soft); color: var(--ao-brand); font-weight: 650; }
    .side li a.on ao-icon { color: var(--ao-brand); }
    .side li a.on::before { content: ""; position: absolute; left: -12px; top: 8px; bottom: 8px; width: 4px; border-radius: 0 4px 4px 0; background: var(--ao-brand); }
    .me { display: flex; gap: 10px; align-items: center; padding: 12px 8px 0; margin-top: 10px; border-top: 1px solid var(--ao-line-soft); font-size: .8125rem; }
    .who { display: flex; flex-direction: column; min-width: 0; } .sub { color: var(--ao-muted); }
    .avatar { width: 34px; height: 34px; border-radius: 50%; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; font-weight: 700; flex: none; }
    .main { min-width: 0; display: flex; flex-direction: column; }
    .top { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: 16px; min-height: 62px; padding: 8px 28px; background: var(--ao-surface); border-bottom: 1px solid var(--ao-line-soft); }
    .top-title { font-weight: 600; color: var(--ao-ink-2); }
    .content { padding: 24px 28px 40px; min-width: 0; }
    @media (max-width: 900px) {
      .shell { grid-template-columns: 1fr; }
      .side { position: static; height: auto; flex-direction: row; flex-wrap: wrap; align-items: center; padding: 0 8px 8px; }
      .brandbar { margin: 0 -8px 8px; width: calc(100% + 16px); }
      .section, .me { display: none; }
      .side ul { flex-direction: row; overflow-x: auto; flex-wrap: nowrap; width: 100%; }
      .side li a { white-space: nowrap; } .side li a.on::before { display: none; }
      .top { padding: 8px 14px; } .top-title { display: none; } .content { padding: 16px 14px 32px; }
    }
  `]
})
export class AdminShellComponent {
  readonly session = inject(SessionService);
  readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly feed = inject(LiveFeed);
  readonly nav = computed(() => NAV.filter(n => n.perms.some(p => this.session.hasPermission(p))));
  readonly initials = computed(() => (this.session.admin()?.fullName ?? '?').split(' ').map(s => s[0]).slice(0, 2).join(''));
  readonly isDark = computed(() => {
    const t = this.theme.theme();
    return t === 'dark' || (t === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  });

  logout(): void {
    this.feed.stop();
    this.session.logout('staff').subscribe(() => this.router.navigate(['/admin/login']));
  }
}

@Component({
    selector: 'ao-admin-login',
    imports: [FormsModule, RouterLink],
    styles: [`
    .login { min-height: 100vh; display: grid; place-items: center; padding: 40px 16px; background: var(--ao-page); }
    .panel { width: 100%; max-width: 440px; }
    .card { background: var(--ao-surface); border: 1px solid var(--ao-line-soft); border-radius: 14px; box-shadow: var(--ao-shadow-lg); overflow: hidden; }
    .card::before { content: ""; display: block; height: 4px; background: linear-gradient(90deg, var(--ao-logo-green), var(--ao-logo-teal)); }
    .cbrand { display: grid; place-items: center; padding: 22px 24px 18px; background: #fff; border-bottom: 1px solid var(--ao-line-soft); }
    .cbrand img { height: 84px; width: auto; display: block; }
    .body { padding: 22px 26px 26px; }
    h1 { font-size: 1.375rem; margin: 0; }
    .powered { text-align: center; margin: 14px 0 0; }
    `],
    template: `
    <main id="main" class="login">
      <div class="panel">
        <div class="card">
          <a routerLink="/" class="cbrand"><img src="assets/doritech-logo.png" alt="Doritech" /><span class="sr-only"> account opening home</span></a>
          <div class="body ao-stack">
      @if (!mustChange()) {
        <div><h1>Staff sign-in</h1><p class="small muted mb-0">Operations console</p></div>
        <form class="ao-stack" (ngSubmit)="login()">
          <div class="ao-field"><label for="u">Username</label><input id="u" class="ao-input" name="u" [(ngModel)]="username" autocomplete="username" required /></div>
          <div class="ao-field"><label for="p">Password</label><input id="p" type="password" class="ao-input" name="p" [(ngModel)]="password" autocomplete="current-password" required /></div>
          @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
          <button class="ao-btn block" type="submit" [disabled]="busy() || !username || !password">Sign in</button>
        </form>
      } @else {
        <div><h1>Set a new password</h1><p class="muted mb-0">Your temporary password must be changed before you continue.</p></div>
        <form class="ao-stack" (ngSubmit)="change()">
          <div class="ao-field"><label for="np">New password</label><input id="np" type="password" class="ao-input" name="np" [(ngModel)]="newPassword" autocomplete="new-password" aria-describedby="np-hint" />
            <p id="np-hint" class="ao-hint">At least 12 characters with upper and lower case letters, a number and a symbol.</p></div>
          @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
          <button class="ao-btn block" type="submit" [disabled]="busy()">Change password</button>
        </form>
      }
          </div>
        </div>
        <p class="powered small muted">Powered by <a href="https://doritech.in/" target="_blank" rel="noopener"><b>Doritech</b></a></p>
      </div>
    </main>`
})
export class AdminLoginComponent {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  username = '';
  password = '';
  newPassword = '';
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly mustChange = signal(false);

  login(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<AdminSession>('/auth/admin/login', { username: this.username.trim(), password: this.password }).subscribe({
      next: s => {
        this.session.setStaff(s);
        this.busy.set(false);
        if (s.user.mustChangePassword) this.mustChange.set(true);
        else this.router.navigate(['/admin']);
      },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  change(): void {
    this.busy.set(true);
    this.api.post('/auth/admin/change-password', { currentPassword: this.password, newPassword: this.newPassword }).subscribe({
      next: () => { this.password = this.newPassword; this.mustChange.set(false); this.login(); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

export function landingFor(p: AdminProfile | null): string {
  if (!p) return '/admin/login';
  const has = (x: string) => p.permissions.includes(x);
  if (has('DASHBOARD_VIEW')) return '/admin/board';
  if (has('REVIEW_MAKE') || has('REVIEW_CHECK')) return '/admin/reviews';
  if (has('AUDIT_VIEW')) return '/admin/audit';
  return '/admin/applications';
}
