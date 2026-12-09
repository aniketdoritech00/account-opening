import { Component, ElementRef, EventEmitter, Input, OnChanges, Output, QueryList, ViewChildren, inject } from '@angular/core';
import { I18n } from '../core/i18n';

/** Six-box OTP input: numeric keypad, paste fills all boxes, WebOTP/SMS autofill via one-time-code, arrow keys. */
@Component({
  selector: 'ao-otp-input',
  standalone: true,
  template: `
    <fieldset [attr.aria-describedby]="describedBy">
      <legend class="ao-label">{{ label }}</legend>
      <div class="otp-boxes" [class.invalid]="invalid" [class.verified]="verified">
        @for (d of digits; track $index) {
          <input #box type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1"
                 [attr.autocomplete]="$index === 0 ? 'one-time-code' : 'off'"
                 [attr.aria-label]="i18n.t('otp.digit', { n: $index + 1 })"
                 [attr.aria-invalid]="invalid"
                 [value]="d" [disabled]="disabled"
                 (input)="onInput($index, $event)" (keydown)="onKey($index, $event)" (paste)="onPaste($event)" (focus)="select($event)" />
        }
      </div>
    </fieldset>`,
})
export class OtpInputComponent implements OnChanges {
  readonly i18n = inject(I18n);
  @Input() label = 'Enter 6-digit OTP';
  @Input() invalid = false;
  @Input() verified = false;
  @Input() disabled = false;
  @Input() describedBy?: string;
  @Input() reset = 0;
  @Output() completed = new EventEmitter<string>();
  @Output() changed = new EventEmitter<string>();
  @ViewChildren('box') boxes!: QueryList<ElementRef<HTMLInputElement>>;
  digits = ['', '', '', '', '', ''];
  private readonly host = inject(ElementRef);

  ngOnChanges(): void {
    if (this.reset) {
      this.digits = ['', '', '', '', '', ''];
      setTimeout(() => this.focus(0));
    }
  }

  focus(i: number): void {
    this.boxes?.get(i)?.nativeElement.focus();
  }

  select(e: FocusEvent): void {
    (e.target as HTMLInputElement).select();
  }

  onInput(i: number, e: Event): void {
    const el = e.target as HTMLInputElement;
    const v = el.value.replace(/\D/g, '');
    if (v.length > 1) {
      this.fill(v);
      return;
    }
    this.digits[i] = v;
    el.value = v;
    if (v && i < 5) this.focus(i + 1);
    this.emit();
  }

  onKey(i: number, e: KeyboardEvent): void {
    if (e.key === 'Backspace' && !this.digits[i] && i > 0) {
      this.digits[i - 1] = '';
      this.focus(i - 1);
      this.emit();
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && i > 0) {
      this.focus(i - 1);
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && i < 5) {
      this.focus(i + 1);
      e.preventDefault();
    }
  }

  onPaste(e: ClipboardEvent): void {
    const text = e.clipboardData?.getData('text') ?? '';
    e.preventDefault();
    this.fill(text.replace(/\D/g, ''));
  }

  private fill(v: string): void {
    const chars = v.slice(0, 6).split('');
    this.digits = [0, 1, 2, 3, 4, 5].map(i => chars[i] ?? '');
    this.boxes.forEach((b, i) => (b.nativeElement.value = this.digits[i]));
    this.focus(Math.min(chars.length, 5));
    this.emit();
  }

  private emit(): void {
    const value = this.digits.join('');
    this.changed.emit(value);
    if (value.length === 6) this.completed.emit(value);
  }
}
