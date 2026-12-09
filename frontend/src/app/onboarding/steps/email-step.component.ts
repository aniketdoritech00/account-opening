import { Component, inject, signal } from '@angular/core';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiService, apiError } from '../../core/api.service';
import { I18n, TranslatePipe } from '../../core/i18n';
import { Journey, OtpChallenge } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';
import { OtpPanelComponent } from '../../shared/otp-panel.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';

@Component({
    selector: 'ao-email-step',
    imports: [BackButtonComponent, FormsModule, ReactiveFormsModule, TranslatePipe, OtpPanelComponent, IconComponent],
    template: `
    <section class="ao-stack">
      <div class="ao-alert success" role="status"><span class="icon">✓</span><span>Mobile verified · {{ store.journey()?.mobileMasked }}</span></div>
      <div class="ao-page-head">
        <h1>{{ 'email.title' | t }}</h1>
        <p>{{ store.journey()?.clientType === 'NON_IND' ? 'Use the official email of the contact person. Contract notes and statements will be sent here.' : ('email.subtitle' | t) }}</p>
      </div>
      @if (store.journey()?.emailVerified && !changing()) {
        <div class="ao-card" role="status">
          <div class="ao-result"><span class="big"><ao-icon name="check" [size]="26" /></span>
            <div><h2>Email verified</h2><span class="small muted">{{ store.journey()?.emailMasked }}</span></div></div>
        </div>
        <div class="ao-sticky-actions"><ao-back />
          <button type="button" class="ao-btn ghost" (click)="changing.set(true)">Use a different email</button>
          <button type="button" class="ao-btn" (click)="store.continueHere()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else if (!challenge()) {
        <form class="ao-stack" (ngSubmit)="send()" novalidate>
          <div class="ao-card"><div class="ao-field">
            <label for="email">{{ 'email.label' | t }}</label>
            <input id="email" type="email" class="ao-input" [formControl]="email" autocomplete="email" inputmode="email"
                   [attr.aria-invalid]="showError()" aria-describedby="email-err" />
            @if (showError()) { <p id="email-err" class="ao-error-text">Enter a valid email address</p> }
          </div></div>
          @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
          <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) { <span class="spinner" aria-hidden="true"></span> Sending OTP… } @else { {{ 'mobile.send' | t }} }</button></div>
        </form>
      } @else {
        <div class="ao-card"><ao-otp-panel [challenge]="challenge()!" [error]="error()" [busy]="busy()" (verify)="verify($event)" (resend)="resend()"
                      (editDestination)="challenge.set(null); error.set(null)" /></div>
        <p class="small muted">Didn't get it? Check spam or promotions.</p>
      }
    </section>`
})
export class EmailStepComponent {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly i18n = inject(I18n);
  readonly email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(160)] });
  readonly challenge = signal<OtpChallenge | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** Back on an already verified email: show it, unless the applicant chooses to change it. */
  readonly changing = signal(false);
  private submitted = false;

  showError(): boolean {
    return this.email.invalid && (this.email.touched || this.submitted);
  }

  send(): void {
    this.submitted = true;
    if (this.email.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.post<OtpChallenge>(`${this.store.base()}/email-otp/send`, { email: this.email.value.trim() }).subscribe({
      next: c => { this.challenge.set(c); this.busy.set(false); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  resend(): void {
    this.api.post<OtpChallenge>(`${this.store.base()}/email-otp/resend`, { challengeId: this.challenge()!.challengeId, email: this.email.value.trim() })
      .subscribe({ next: c => this.challenge.set(c), error: e => this.error.set(apiError(e).message) });
  }

  verify(otp: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<Journey>(`${this.store.base()}/email-otp/verify`, { challengeId: this.challenge()!.challengeId, otp, email: this.email.value.trim() })
      .subscribe({
        next: j => this.store.advance(j),
        error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
      });
  }
}
