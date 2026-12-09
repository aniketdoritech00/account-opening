import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n, TranslatePipe } from '../core/i18n';
import { IconComponent } from '../shared/icon.component';
import { JourneyHeaderComponent } from '../shared/journey-header.component';

@Component({
    selector: 'ao-landing',
    imports: [TranslatePipe, RouterLink, JourneyHeaderComponent, IconComponent],
    template: `
    <ao-journey-header [showHelp]="false" />
    <main id="main" class="landing">
      <section class="hero" aria-labelledby="hero-title">
        <span class="chip success" style="align-self:flex-start"><ao-icon name="check" [size]="16" /> {{ 'landing.badge' | t }}</span>
        <h1 id="hero-title">{{ 'landing.title' | t }}</h1>
        <p class="lead">{{ 'landing.subtitle' | t }}</p>
        <div class="trust">
          <div><b>KYC in minutes</b>From KRA, CKYC or DigiLocker</div>
          <div><b>NSDL &amp; CDSL</b>Choose your depository</div>
          <div><b>Save &amp; resume</b>Pick up where you left off</div>
        </div>
        <p class="small muted risk">Stock broker and depository participant. Investments in securities market are subject to market risks.<br />
          Available to customers in India.<br />
          Powered by <a href="https://doritech.in/" target="_blank" rel="noopener"><b>Doritech</b></a></p>
      </section>
      <section class="pick ao-stack" aria-label="Start your application">
        @if (signedOut) {
          <div class="ao-alert success" role="status"><span class="icon"><ao-icon name="check" [size]="14" /></span>
            <span>You are signed out. Your progress is saved — <a routerLink="/resume">resume with your mobile number</a> any time.</span></div>
        }
        <fieldset class="ao-stack tight">
          <legend><h2 style="font-size:1.125rem;margin:0">{{ 'landing.who' | t }}</h2></legend>
          <label class="choice-card">
            <input type="radio" name="who" class="sr-only" value="IND" (change)="type.set('IND')" [checked]="type() === 'IND'" />
            <span class="ic"><ao-icon name="user" [size]="24" /></span>
            <span><span class="title">{{ 'landing.individual' | t }}</span><br /><span class="desc">{{ 'landing.individualDesc' | t }}</span></span>
            <span class="tick" aria-hidden="true">@if (type() === 'IND') { <ao-icon name="check" [size]="16" /> }</span>
          </label>
          <label class="choice-card">
            <input type="radio" name="who" class="sr-only" value="NON_IND" (change)="type.set('NON_IND')" [checked]="type() === 'NON_IND'" />
            <span class="ic"><ao-icon name="building" [size]="24" /></span>
            <span><span class="title">{{ 'landing.entity' | t }}</span><br /><span class="desc">{{ 'landing.entityDesc' | t }}</span></span>
            <span class="tick" aria-hidden="true">@if (type() === 'NON_IND') { <ao-icon name="check" [size]="16" /> }</span>
          </label>
        </fieldset>
        <section aria-labelledby="need">
          <h2 id="need" style="font-size:.9375rem">{{ 'landing.need' | t }}</h2>
          <ul class="need">
            <li><span class="ni"><ao-icon name="id" [size]="22" /></span>{{ 'landing.needPan' | t }}</li>
            <li><span class="ni"><ao-icon name="phone" [size]="22" /></span>{{ 'landing.needMobile' | t }}</li>
            <li><span class="ni"><ao-icon name="bank" [size]="22" /></span>{{ 'landing.needBank' | t }}</li>
            <li><span class="ni"><ao-icon name="sign" [size]="22" /></span>{{ 'landing.needSign' | t }}</li>
          </ul>
        </section>
        <button type="button" class="ao-btn block" (click)="go()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button>
        <div class="ao-row between small">
          <a routerLink="/resume">{{ 'landing.resume' | t }}</a>
          <a routerLink="/admin/login" class="muted">{{ 'landing.admin' | t }}</a>
        </div>
      </section>
    </main>`,
    styles: [`
    .landing { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); min-height: calc(100vh - var(--ao-header-h)); }
    .hero { background: var(--ao-hero-bg); padding: 56px clamp(24px, 5vw, 72px); display: flex; flex-direction: column; gap: 20px; border-right: 1px solid var(--ao-line-soft); }
    .hero h1 { font-size: clamp(1.75rem, 3.2vw, 2.5rem); font-weight: 750; letter-spacing: -.02em; line-height: 1.15; max-width: 560px; margin: 0; }
    .lead { font-size: 1.0625rem; color: var(--ao-ink-2); margin: 0; }
    .trust { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; max-width: 600px; }
    .trust div { background: var(--ao-hero-tile); border: 1px solid var(--ao-hero-line); border-radius: 10px; padding: 12px; font-size: .8125rem; color: var(--ao-ink-2); }
    .trust b { display: block; font-size: .875rem; color: var(--ao-ink); }
    .risk { margin-top: auto; }
    .pick { padding: 56px clamp(24px, 5vw, 64px); background: var(--ao-surface); }
    .need { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .need li { background: var(--ao-surface-2); border: 1px solid var(--ao-line-soft); border-radius: 10px; padding: 12px; font-size: .8125rem; color: var(--ao-ink-2); display: flex; flex-direction: column; gap: 8px; }
    .ni { width: 40px; height: 40px; border-radius: 10px; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; }
    @media (max-width: 980px) { .landing { grid-template-columns: 1fr; } .hero { border-right: 0; padding: 28px 20px; } .pick { padding: 24px 20px 32px; }
      .need { grid-template-columns: 1fr 1fr; } .trust { grid-template-columns: 1fr; } }
    `]
})
export class LandingComponent {
  readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  readonly type = signal<'IND' | 'NON_IND'>('IND');
  /** Arrived here from the journey header's Sign out. */
  readonly signedOut = !!(this.router.getCurrentNavigation()?.extras.state as { signedOut?: boolean } | undefined)?.signedOut;

  go(): void {
    this.router.navigate(['/start'], { queryParams: { type: this.type() } });
  }
}
