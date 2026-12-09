import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OtpInputComponent } from './otp-input.component';

describe('OtpInputComponent', () => {
  let fixture: ComponentFixture<OtpInputComponent>;
  let boxes: HTMLInputElement[];

  beforeEach(() => {
    fixture = TestBed.createComponent(OtpInputComponent);
    fixture.detectChanges();
    boxes = Array.from(fixture.nativeElement.querySelectorAll('input'));
  });

  it('renders six labelled numeric boxes with one-time-code autofill on the first', () => {
    expect(boxes.length).toBe(6);
    expect(boxes[0].getAttribute('autocomplete')).toBe('one-time-code');
    expect(boxes[0].getAttribute('inputmode')).toBe('numeric');
    expect(boxes[3].getAttribute('aria-label')).toBe('Digit 4 of 6');
  });

  it('fills all boxes from a pasted code and emits completed', () => {
    let done = '';
    fixture.componentInstance.completed.subscribe(v => (done = v));
    const data = new DataTransfer();
    data.setData('text', 'OTP: 482 519');
    boxes[0].dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
    expect(done).toBe('482519');
    expect(boxes.map(b => b.value).join('')).toBe('482519');
  });

  it('ignores non-digits typed into a box', () => {
    boxes[0].value = 'a';
    boxes[0].dispatchEvent(new Event('input'));
    expect(boxes[0].value).toBe('');
  });
});
