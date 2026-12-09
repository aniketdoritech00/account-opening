import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../core/i18n';
import { SessionService } from '../core/session.service';
import { ThemeService } from '../core/ui';
import { IconComponent } from './icon.component';

/** Persistent journey header: logo, application context, autosave status, time left, language and theme toggles, help,
 *  and a thin progress bar. The step list itself is in the journey shell's step rail. */
@Component({
    selector: 'ao-journey-header',
    imports: [RouterLink, IconComponent],
    template: `
    <header class="jh" role="banner">
      <div class="in">
        <a routerLink="/" class="brand"><img class="brand-logo" src="assets/doritech-logo.png" alt="Doritech" /><span class="sr-only"> home</span></a>
        @if (context) {
          <span class="divider" aria-hidden="true"></span>
          <div class="ctx"><b>{{ context }}</b>@if (sub) { <span>{{ sub }}</span> }</div>
        }
        <div class="right">
          @if (savedAt) { <span class="saved small" aria-live="polite"><ao-icon name="check" [size]="16" /><span class="txt">{{ savedLabel() }}</span></span> }
          @if (minutesLeft !== null && total > 0) { <span class="left small"><ao-icon name="clock" [size]="16" />{{ i18n.t('header.timeLeft', { m: minutesLeft }) }}</span> }
          <div class="lang" role="group" [attr.aria-label]="i18n.t('lang.toggle')">
            <button type="button" [class.on]="i18n.lang() === 'en'" [attr.aria-pressed]="i18n.lang() === 'en'" (click)="setLang('en')" lang="en">EN</button>
            <button type="button" [class.on]="i18n.lang() === 'hi'" [attr.aria-pressed]="i18n.lang() === 'hi'" (click)="setLang('hi')" lang="hi">हिं</button>
          </div>
          <button type="button" class="ao-btn ghost sm icon" (click)="theme.cycle()" [attr.aria-label]="i18n.t('theme.toggle')" [title]="i18n.t('theme.toggle')">
            <ao-icon [name]="isDark() ? 'sun' : 'moon'" [size]="20" /></button>
          @if (showHelp) {
            <button type="button" class="ao-btn secondary sm" (click)="help.emit()" [attr.aria-label]="i18n.t('common.help')"><ao-icon name="help" [size]="18" /><span class="help-txt">{{ i18n.t('common.help') }}</span></button>
          }
          @if (session.isApplicant()) {
            <button type="button" class="ao-btn ghost sm" (click)="signOut()" aria-label="Save and sign out" title="Save and sign out"><ao-icon name="logout" [size]="18" /><span class="help-txt">Sign out</span></button>
          }
        </div>
      </div>
      @if (total > 0) {
        <div class="bar" role="progressbar" aria-label="Application progress" [attr.aria-valuenow]="current" aria-valuemin="0" [attr.aria-valuemax]="total"
             [attr.aria-valuetext]="i18n.t('header.step', { n: current, t: total, name: stepName })">
          <span [style.width.%]="(current - 1) / total * 100 + 100 / total / 2"></span>
        </div>
      }
      @if (mock) { <div class="mock-banner" role="note">DEMO · some checks use mock providers (KYC registry, exchanges, depositories) — not a real account</div> }
      @if (assisted) { <div class="ao-alert info small" role="note" style="border-radius:0;justify-content:center;border-width:0 0 1px">Assisted mode · an RM is helping with your consent. Every action is recorded.</div> }
    </header>`,
    styles: [`
    .jh { background: var(--ao-surface); border-bottom: 1px solid var(--ao-line-soft); position: sticky; top: 0; z-index: 20; }
    .in { display: flex; align-items: center; gap: 16px; padding: 8px 24px; min-height: var(--ao-header-h); }
    .divider { width: 1px; height: 28px; background: var(--ao-line); }
    .ctx { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
    .ctx b { font-size: .9375rem; } .ctx span { font-size: .8rem; color: var(--ao-muted); }
    .right { margin-left: auto; display: flex; align-items: center; gap: 10px; }
    .saved { color: var(--ao-success-text); display: inline-flex; gap: 6px; align-items: center; }
    .left { color: var(--ao-muted); display: inline-flex; gap: 6px; align-items: center; }
    .lang { display: inline-flex; border: 1px solid var(--ao-line); border-radius: 8px; overflow: hidden; }
    .lang button { min-width: 44px; min-height: 36px; border: 0; background: var(--ao-surface); cursor: pointer; font-weight: 600; font-size: .8125rem; }
    .lang button.on { background: var(--ao-brand); color: var(--ao-on-brand); }
    .icon { min-width: 44px; }
    .bar { height: 4px; background: var(--ao-line-soft); }
    .bar span { display: block; height: 100%; background: linear-gradient(90deg, var(--ao-logo-green), var(--ao-logo-teal)); transition: width .4s ease; }
    @media (max-width: 899px) { .in { padding: 8px 14px; gap: 10px; } .divider, .left { display: none; } .brand-logo { height: 36px; } }
    @media (max-width: 560px) { .ctx, .saved .txt, .help-txt { display: none; } .right { gap: 6px; } }
  `]
})
export class JourneyHeaderComponent implements OnInit, OnDestroy {
  readonly i18n = inject(I18n);
  readonly theme = inject(ThemeService);
  readonly session = inject(SessionService);
  private readonly router = inject(Router);
  @Input() current = 0;
  @Input() total = 0;
  @Input() stepName = '';
  @Input() minutesLeft: number | null = null;
  @Input() savedAt?: string | null;
  @Input() showHelp = true;
  @Input() mock = false;
  @Input() assisted = false;
  /** Short context next to the logo, e.g. "Trading + Demat account" and the application number. */
  @Input() context?: string;
  @Input() sub?: string;
  @Output() help = new EventEmitter<void>();
  @Output() langChange = new EventEmitter<'en' | 'hi'>();
  private readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;
  readonly isDark = computed(() => {
    const t = this.theme.theme();
    return t === 'dark' || (t === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  });
  readonly savedLabel = computed(() => {
    this.now();
    if (!this.savedAt) return '';
    const s = Math.max(0, Math.round((Date.now() - new Date(this.savedAt).getTime()) / 1000));
    const ago = s < 5 ? this.i18n.t('common.justNow') : s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
    return this.i18n.t('common.savedAgo', { s: ago });
  });

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(Date.now()), 5000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  /** Everything is already saved on the server step by step; signing out revokes the refresh cookie. */
  signOut(): void {
    this.session.logout('applicant').subscribe(() => this.router.navigate(['/'], { state: { signedOut: true } }));
  }

  setLang(l: 'en' | 'hi'): void {
    this.i18n.lang.set(l);
    this.langChange.emit(l);
  }
}
