import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { EMPTY, Subject, Subscription, catchError, debounceTime, switchMap } from 'rxjs';
import { ApiService, apiError } from '../core/api.service';
import { TemplatePreview, TemplateView } from '../core/models';
import { ToastService } from '../core/ui';

/** Friendly names for template codes, and the placeholders each sender fills in. */
export const TEMPLATE_INFO: Record<string, { name: string; vars: string[] }> = {
  OTP: { name: 'One-time password (OTP)', vars: ['otp', 'minutes'] },
  KYC_INVITE: { name: 'KYC invite to a co-applicant / director', vars: ['inviter', 'role', 'appNo', 'link'] },
  ACCOUNT_ACTIVE: { name: 'Account activated', vars: ['clientCode', 'boId'] },
  ASSISTED_CONSENT: { name: 'Assisted mode consent OTP', vars: ['otp', 'minutes', 'rmName', 'appNo'] },
  RETURNED_TO_APPLICANT: { name: 'Returned to applicant by reviewer', vars: ['appNo', 'step', 'note', 'link'] },
  RESUME_NUDGE: { name: 'Resume reminder', vars: ['step', 'appNo', 'link'] },
  APP_SUBMITTED: { name: 'Application submitted', vars: ['appNo'] },
  QUERY_RAISED: { name: 'Query raised to applicant', vars: ['appNo'] },
  SLA_ESCALATION: { name: 'SLA escalation (staff)', vars: ['appNo', 'step'] },
  JOB_FAILED: { name: 'Backoffice job failed (staff)', vars: ['job', 'appNo', 'attempts'] },
};

/**
 * Edits one notification template with a live preview of the branded email. Templates are plain text with
 * {{placeholders}}; the server wraps them in the layout. Saving raises one four-eyes change request per changed field.
 */
@Component({
  selector: 'ao-template-editor',
  imports: [FormsModule],
  template: `
    <section class="ao-card ed" aria-labelledby="ted">
      <div class="ao-row between">
        <h2 id="ted" class="h">{{ info().name }} <span class="chip">{{ t.channel }}</span> <span class="chip">{{ t.lang === 'hi' ? 'हिन्दी' : 'English' }}</span></h2>
        <button type="button" class="ao-btn ghost sm" (click)="closed.emit()">Close</button>
      </div>
      <div class="grid">
        <form class="ao-stack tight" (ngSubmit)="submit()">
          @if (email) {
            <div class="ao-field"><label for="ts">Subject</label><input id="ts" class="ao-input" name="ts" [(ngModel)]="subject" (ngModelChange)="changed()" maxlength="200" [readonly]="!canEdit" /></div>
            <div class="ao-field"><label for="th">Heading <span class="muted small">(optional)</span></label><input id="th" class="ao-input" name="th" [(ngModel)]="heading" (ngModelChange)="changed()" maxlength="200" [readonly]="!canEdit" /></div>
          }
          <div class="ao-field"><label for="tb">Message</label>
            <textarea id="tb" class="ao-textarea" name="tb" rows="10" [(ngModel)]="body" (ngModelChange)="changed()" maxlength="2000" [readonly]="!canEdit" aria-describedby="tb-hint"></textarea>
            <p id="tb-hint" class="ao-hint">Plain text. Leave an empty line between paragraphs.
              @if (email) { Put <code>{{ ph('otp') }}</code> on its own line for a large code; <code>{{ ph('link') }}</code> becomes a button. }
              Placeholders: @for (v of info().vars; track v) { <code>{{ ph(v) }}</code> }</p></div>
          @if (email && info().vars.includes('link')) {
            <div class="ao-field"><label for="tc">Button text</label><input id="tc" class="ao-input" name="tc" [(ngModel)]="cta" (ngModelChange)="changed()" maxlength="60" [readonly]="!canEdit" /></div>
          }
          @if (canEdit) {
            <div class="ao-field"><label for="tr">Reason for the change</label><input id="tr" class="ao-input" name="tr" [(ngModel)]="reason" minlength="5" maxlength="500" placeholder="e.g. Friendlier OTP wording" /></div>
            @if (error()) { <p class="ao-error-text" role="alert">{{ error() }}</p> }
            <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || !dirty() || reason.trim().length < 5">Submit for approval</button>
              <span class="small muted">A second admin approves before it goes live.</span></div>
          }
        </form>
        <div class="prev">
          <p class="small muted mb-0">Preview with sample values @if (preview()?.subject) { · <strong>Subject:</strong> {{ preview()?.subject }} }</p>
          @if (preview()?.html) {
            <iframe title="Email preview" sandbox="" [srcdoc]="previewHtml()"></iframe>
          } @else if (preview()) {
            <div class="sms">{{ preview()!.text }}</div>
          }
          @if (previewError()) { <p class="ao-error-text">{{ previewError() }}</p> }
        </div>
      </div>
    </section>`,
  styles: [`
    .ed { border-color: var(--ao-brand); }
    .h { font-size: 1rem; margin: 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 20px; margin-top: 12px; }
    .prev { display: flex; flex-direction: column; gap: 8px; }
    iframe { width: 100%; height: 620px; border: 1px solid var(--ao-line); border-radius: 10px; background: #eef2f5; }
    .sms { white-space: pre-wrap; background: var(--ao-surface-2); border: 1px solid var(--ao-line-soft); border-radius: 14px; padding: 14px; max-width: 360px; }
    code { font-size: .8rem; background: var(--ao-surface-2); padding: 1px 4px; border-radius: 4px; margin-right: 4px; }
    @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
  `],
})
export class TemplateEditorComponent implements OnChanges, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  @Input({ required: true }) t!: TemplateView;
  @Input() canEdit = false;
  @Output() closed = new EventEmitter<void>();
  @Output() submitted = new EventEmitter<void>();
  subject = '';
  heading = '';
  body = '';
  cta = '';
  reason = '';
  email = true;
  readonly preview = signal<TemplatePreview | null>(null);
  readonly previewError = signal<string | null>(null);
  /** Server-rendered with every template text and value HTML-escaped; shown in a sandboxed iframe (no scripts). */
  readonly previewHtml = computed<SafeHtml>(() => this.sanitizer.bypassSecurityTrustHtml(this.preview()?.html ?? ''));
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly edits = new Subject<void>();
  private readonly sub: Subscription;

  constructor() {
    this.sub = this.edits.pipe(debounceTime(300), switchMap(() => this.api.post<TemplatePreview>('/admin/config/templates/preview', {
      code: this.t.code, channel: this.t.channel, subject: this.subject || null, heading: this.heading || null, body: this.body || ' ', ctaLabel: this.cta || null,
    }).pipe(catchError(e => { this.previewError.set(apiError(e).message); return EMPTY; }))))
      .subscribe(p => { this.preview.set(p); this.previewError.set(null); });
  }


  ph(name: string): string {
    return '{{' + name + '}}';
  }

  info() {
    return TEMPLATE_INFO[this.t.code] ?? { name: this.t.code, vars: [] };
  }

  ngOnChanges(): void {
    this.email = this.t.channel === 'EMAIL';
    this.subject = this.t.subject ?? '';
    this.heading = this.t.heading ?? '';
    this.body = this.t.body;
    this.cta = this.t.ctaLabel ?? '';
    this.reason = '';
    this.error.set(null);
    this.changed();
  }

  changed(): void {
    this.edits.next();
  }

  dirty(): boolean {
    return this.changes().length > 0;
  }

  /** [targetType, newValue] for every field that differs from what is live. */
  private changes(): [string, string][] {
    const out: [string, string][] = [];
    if (this.body.trim() !== this.t.body.trim()) out.push(['TEMPLATE_BODY', this.body.trim()]);
    if (this.email) {
      if (this.subject.trim() !== (this.t.subject ?? '').trim()) out.push(['TEMPLATE_SUBJECT', this.subject.trim()]);
      if (this.heading.trim() !== (this.t.heading ?? '').trim()) out.push(['TEMPLATE_HEADING', this.heading.trim() || '-']);
      if (this.cta.trim() !== (this.t.ctaLabel ?? '').trim()) out.push(['TEMPLATE_CTA', this.cta.trim() || '-']);
    }
    return out;
  }

  submit(): void {
    const list = this.changes();
    if (!list.length) return;
    const key = `${this.t.code}:${this.t.channel}:${this.t.lang}`;
    this.busy.set(true);
    this.error.set(null);
    const next = (i: number): void => {
      if (i >= list.length) {
        this.busy.set(false);
        this.toast.show(list.length === 1 ? 'Change submitted for approval' : `${list.length} changes submitted for approval`);
        this.submitted.emit();
        return;
      }
      this.api.post('/admin/config/change-requests', { targetType: list[i][0], targetKey: key, newValue: list[i][1], reason: this.reason.trim() })
        .subscribe({ next: () => next(i + 1), error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
    };
    next(0);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
