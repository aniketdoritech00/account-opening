import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, inject, signal } from '@angular/core';
import { I18n } from '../core/i18n';
import { OtpChallenge } from '../core/models';
import { OtpInputComponent } from './otp-input.component';

/** OTP entry with destination, resend countdown, error and development hint. Parent performs verify/resend calls. */
@Component({
    selector: 'ao-otp-panel',
    imports: [OtpInputComponent],
    template: `
    <div class="ao-card soft ao-row between">
      <div><div class="small muted">{{ i18n.t('otp.sentTo') }}</div><strong>{{ challenge?.destinationMasked }}</strong></div>
      <button type="button" class="ao-btn ghost sm" (click)="editDestination.emit()">{{ i18n.t('common.change') }}</button>
    </div>
    <ao-otp-input [label]="i18n.t('otp.enter')" [invalid]="!!error" [disabled]="busy" [reset]="resetCount"
                  describedBy="otp-status" (completed)="verify.emit($event)" />
    <div id="otp-status" aria-live="polite">
      @if (error) { <p class="ao-error-text">{{ error }}</p> }
    </div>
    <div class="ao-row between small">
      @if (left() > 0) {
        <span class="muted">{{ i18n.t('otp.resendIn', { s: left() }) }}</span>
      } @else {
        <button type="button" class="ao-btn ghost sm" (click)="resend.emit()" [disabled]="busy">{{ i18n.t('otp.resend') }}</button>
      }
      @if (busy) { <span class="spinner" aria-hidden="true"></span> }
    </div>
    @if (challenge?.devFixedOtp) {
      <div class="ao-alert warning small" role="note"><span class="icon">DEV</span>{{ i18n.t('otp.devHint') }}</div>
    }`
})
export class OtpPanelComponent implements OnChanges, OnDestroy {
  readonly i18n = inject(I18n);
  @Input() challenge?: OtpChallenge;
  @Input() error?: string | null;
  @Input() busy = false;
  @Output() verify = new EventEmitter<string>();
  @Output() resend = new EventEmitter<void>();
  /** Not named "change": that would also catch native change events bubbling from the inputs. */
  @Output() editDestination = new EventEmitter<void>();
  readonly left = signal(0);
  resetCount = 0;
  private timer?: ReturnType<typeof setInterval>;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['challenge'] && this.challenge) {
      this.left.set(this.challenge.resendAfterSeconds);
      clearInterval(this.timer);
      this.timer = setInterval(() => this.left.update(v => (v > 0 ? v - 1 : 0)), 1000);
    }
    if (changes['error'] && this.error) this.resetCount++;
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }
}
