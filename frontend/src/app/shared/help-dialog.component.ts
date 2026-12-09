import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { A11yModule } from '@angular/cdk/a11y';
import { IconComponent } from './icon.component';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, apiError } from '../core/api.service';
import { I18n } from '../core/i18n';

/** "Need help?" dialog: help request or call-back. Focus is trapped while open and restored on close (CDK). */
@Component({
    selector: 'ao-help-dialog',
    imports: [IconComponent, FormsModule, A11yModule],
    template: `
    <div class="ao-dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" cdkTrapFocus cdkTrapFocusAutoCapture>
      <h2 id="help-title">{{ i18n.t('help.title') }}</h2>
      @if (!done()) {
        <form class="ao-stack" (ngSubmit)="send()">
          <fieldset>
            <legend>How should we help?</legend>
            <div class="ao-segmented">
              <label><input type="radio" name="type" value="CALLBACK" [(ngModel)]="type" /><span class="ao-row" style="gap:6px;justify-content:center"><ao-icon name="phone" [size]="18" /> Call me back</span></label>
              <label><input type="radio" name="type" value="HELP" [(ngModel)]="type" /><span class="ao-row" style="gap:6px;justify-content:center"><ao-icon name="mail" [size]="18" /> Message</span></label>
            </div>
          </fieldset>
          @if (type === 'CALLBACK') {
            <div class="ao-field">
              <label for="slot">Preferred time</label>
              <select id="slot" class="ao-select" name="slot" [(ngModel)]="slot">
                <option value="ASAP">As soon as possible</option><option value="10-13">10 AM – 1 PM</option>
                <option value="13-16">1 PM – 4 PM</option><option value="16-19">4 PM – 7 PM</option>
              </select>
            </div>
          }
          <div class="ao-field">
            <label for="msg">{{ i18n.t('help.message') }} <span class="muted small">({{ i18n.t('common.optional') }})</span></label>
            <textarea id="msg" class="ao-textarea" name="msg" maxlength="500" [(ngModel)]="message"></textarea>
          </div>
          @if (error()) { <p class="ao-error-text" role="alert">{{ error() }}</p> }
          <div class="ao-actions">
            <button type="button" class="ao-btn secondary" (click)="ref.close()">{{ i18n.t('common.cancel') }}</button>
            <button type="submit" class="ao-btn block" [disabled]="busy()">Send request</button>
          </div>
        </form>
      } @else {
        <div class="ao-alert success" role="status"><span class="icon">✓</span><span>Request received. Our team will contact you shortly; your progress is saved.</span></div>
        <div class="ao-actions"><button type="button" class="ao-btn block" (click)="ref.close()">{{ i18n.t('common.close') }}</button></div>
      }
    </div>`
})
export class HelpDialogComponent {
  readonly ref = inject(DialogRef);
  readonly data = inject<{ url: string }>(DIALOG_DATA);
  readonly i18n = inject(I18n);
  private readonly api = inject(ApiService);
  type: 'CALLBACK' | 'HELP' = 'CALLBACK';
  slot = 'ASAP';
  message = '';
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  send(): void {
    this.busy.set(true);
    this.api.post(this.data.url, { type: this.type, message: this.message || null, preferredSlot: this.type === 'CALLBACK' ? this.slot : null })
      .subscribe({ next: () => { this.done.set(true); this.busy.set(false); }, error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
  }
}
