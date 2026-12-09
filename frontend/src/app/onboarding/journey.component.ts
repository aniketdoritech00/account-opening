import { Dialog } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import { Component, Input, OnChanges, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../core/api.service';
import { I18n } from '../core/i18n';
import { ToastService } from '../core/ui';
import { HelpDialogComponent } from '../shared/help-dialog.component';
import { AssistComponent } from '../shared/assist.component';
import { IconComponent } from '../shared/icon.component';
import { JourneyHeaderComponent } from '../shared/journey-header.component';
import { JourneyStore } from './journey.store';
import { DEFAULT_SECURE, PHASES, RAIL_ALIAS, STEP_HELP, StepHelp } from './step-help';
import { EmailStepComponent } from './steps/email-step.component';
import { DigiLockerStepComponent, KycStepComponent, PanStepComponent } from './steps/kyc-steps.component';
import { BankStepComponent, PersonalStepComponent, SegmentsStepComponent } from './steps/detail-steps.component';
import { DocumentsStepComponent, SelfieStepComponent } from './steps/doc-steps.component';
import { NominationStepComponent, PersonsStepComponent, RelatedKycStepComponent } from './steps/people-steps.component';
import { EntityDetailsStepComponent, EntityPanStepComponent, FatcaStepComponent, RegistryStepComponent } from './steps/entity-steps.component';
import { ReviewStepComponent, StatusViewComponent } from './steps/final-steps.component';

const AVG_MINUTES: Record<string, number> = { EMAIL_OTP: 1, PAN_VERIFY: 1, KRA_CKYC_FETCH: 1, AADHAAR_DIGILOCKER: 2, PERSONAL_DETAILS: 2,
  BANK_VERIFY: 1, SEGMENT_SELECT: 1, DOC_UPLOAD: 2, SELFIE_IPV: 1, JOINT_HOLDERS: 1, NOMINATION: 1, REVIEW_ESIGN: 2 };

/**
 * Journey shell: step rail (left), the current step (centre) and "Why we ask" help (right). The backend decides the
 * current step; deep links to steps that have not started redirect to it. Sends a heartbeat every 30 s and offers
 * help after 3 minutes without input.
 */
@Component({
    selector: 'ao-journey',
    imports: [AssistComponent, NgTemplateOutlet, JourneyHeaderComponent, IconComponent, EmailStepComponent, PanStepComponent, KycStepComponent, DigiLockerStepComponent,
        PersonalStepComponent, BankStepComponent, SegmentsStepComponent, DocumentsStepComponent, SelfieStepComponent,
        PersonsStepComponent, RelatedKycStepComponent, NominationStepComponent, EntityPanStepComponent, RegistryStepComponent,
        EntityDetailsStepComponent, FatcaStepComponent, ReviewStepComponent, StatusViewComponent],
    template: `
    @if (store.journey(); as j) {
      <ao-journey-header [current]="position()" [total]="rail().length" [stepName]="stepTitle()"
        [minutesLeft]="editable() ? minutesLeft() : null" [savedAt]="editable() ? store.savedAt() : null"
        [context]="j.clientType === 'NON_IND' ? 'Non-individual account' : 'Trading + Demat account'" [sub]="'Application ' + j.appNo"
        [mock]="j.mockProviders" [assisted]="j.assisted" (help)="openHelp()" (langChange)="setLang($event)" />
      @if (!editable()) {
        <main id="main" class="ao-focus-page"><div class="ao-container" style="max-width:760px"><ao-status-view /></div></main>
      } @else {
        <div class="jx-shell">
          <nav class="jx-rail" aria-label="Application steps">
            <ng-container [ngTemplateOutlet]="railTpl" />
            <div class="rail-foot small muted"><span class="ao-row" style="gap:6px"><ao-icon name="shield" [size]="16" /> Saved as you go</span>
              <button type="button" class="ao-btn ghost sm" style="padding:0;margin-top:4px" (click)="openHelp()">Request a call-back</button></div>
          </nav>
          <main id="main" class="jx-main"><div class="jx-col">
            <details class="jx-mobile-steps">
              <summary><span class="ring" [style.--p]="pct()" aria-hidden="true"><span>{{ position() }}/{{ rail().length }}</span></span>
                <span><b>{{ stepTitle() }}</b><br /><span class="small muted">Step {{ position() }} of {{ rail().length }} · tap to see all steps</span></span></summary>
              <div class="inner"><ng-container [ngTemplateOutlet]="railTpl" /></div>
            </details>
            <p class="eyebrow-line">Step {{ position() }} of {{ rail().length }} · {{ phase() }}</p>
            @if (store.journey()?.returnedStep; as rs) {
              <div class="ao-alert warning" role="alert"><span class="icon">!</span><span>
                @if (rs === step()) { <strong>Our verification team asked you to redo this step.</strong> }
                @else { <strong>Our verification team asked you to redo "{{ stepName(rs) }}".</strong> }
                {{ store.journey()?.returnedNote }}
                @if (rs !== step()) { <br /><button type="button" class="ao-btn ghost sm" style="padding:0" (click)="store.goTo(rs)">Go to that step</button> }
                @else { <br /><span class="small">After this, review and e-Sign the form again.</span> }</span></div>
            }
            @switch (step()) {
              @case ('EMAIL_OTP') { <ao-email-step /> }
              @case ('ENTITY_CONTACT_OTP') { <ao-email-step /> }
              @case ('PAN_VERIFY') { <ao-pan-step /> }
              @case ('KRA_CKYC_FETCH') { <ao-kyc-step /> }
              @case ('AADHAAR_DIGILOCKER') { <ao-digilocker-step /> }
              @case ('PERSONAL_DETAILS') { <ao-personal-step /> }
              @case ('BANK_VERIFY') { <ao-bank-step /> }
              @case ('ENTITY_BANK_VERIFY') { <ao-bank-step /> }
              @case ('SEGMENT_SELECT') { <ao-segments-step /> }
              @case ('DOC_UPLOAD') { <ao-documents-step /> }
              @case ('ENTITY_DOCS') { <ao-documents-step /> }
              @case ('SELFIE_IPV') { <ao-selfie-step /> }
              @case ('JOINT_HOLDERS') { <ao-persons-step /> }
              @case ('RELATED_PERSONS') { <ao-persons-step /> }
              @case ('RELATED_PERSON_KYC') { <ao-related-kyc-step /> }
              @case ('NOMINATION') { <ao-nomination-step /> }
              @case ('ENTITY_PAN_VERIFY') { <ao-entity-pan-step /> }
              @case ('ENTITY_REGISTRY_FETCH') { <ao-registry-step /> }
              @case ('ENTITY_DETAILS') { <ao-entity-details-step /> }
              @case ('FATCA_CRS') { <ao-fatca-step /> }
              @case ('REVIEW_ESIGN') { <ao-review-step /> }
              @case ('ESIGN_ALL') { <ao-review-step /> }
              @default { <ao-status-view /> }
            }
            <ao-assist [step]="step()" (escalate)="openHelp()" />
            @if (help(); as h) {
              <details class="jx-why-inline ao-help-card mt-16"><summary><ao-icon name="info" [size]="18" /> Why we ask for this</summary><p class="mt-8">{{ h.why }}</p></details>
            }
          </div></main>
          <aside class="jx-aside" aria-label="Help for this step">
            @if (help(); as h) {
              <div class="ao-help-card"><h3><ao-icon name="info" [size]="18" /> Why we ask</h3><p>{{ h.why }}</p></div>
              @if (h.ready) { <div class="ao-help-card"><h3><ao-icon name="doc" [size]="18" /> Keep ready</h3><ul>@for (r of h.ready; track r) { <li>{{ r }}</li> }</ul></div> }
            }
            <div class="ao-help-card secure"><h3><ao-icon name="shield" [size]="18" /> Your data is protected</h3><p>{{ help()?.secure || secure }}</p></div>
            <div class="ao-help-card"><h3><ao-icon name="phone" [size]="18" /> Stuck on this step?</h3><p>Our team can call you back.</p>
              <button type="button" class="ao-btn secondary sm mt-8" (click)="openHelp()">Request a call-back</button></div>
          </aside>
        </div>
      }
      <ng-template #railTpl>
        <ol class="stepper">
          @for (s of rail(); track s.code; let i = $index) {
            @if (i === 0 || phaseOf(s.code) !== phaseOf(rail()[i - 1].code)) { <li class="phase" aria-hidden="true">{{ phaseOf(s.code) }}</li> }
            <li class="st" [class.done]="s.status === 'COMPLETED' && s.code !== railCode()" [class.current]="s.code === railCode()" [attr.aria-current]="s.code === railCode() ? 'step' : null">
              <span class="dot" aria-hidden="true">@if (s.status === 'COMPLETED' && s.code !== railCode()) { <ao-icon name="check" [size]="16" /> } @else { {{ i + 1 }} }</span>
              <span class="lbl">{{ title(s) }}
                <span class="sr-only">{{ s.code === railCode() ? ', current step' : s.status === 'COMPLETED' ? ', completed' : ', not started' }}</span>
                @if (s.code === railCode()) { <span class="sub">In progress</span> }</span>
            </li>
          }
        </ol>
      </ng-template>
    } @else {
      <main id="main" class="ao-container ao-stack" style="padding-top:40px" aria-busy="true">
        <div class="skeleton" style="height:28px;width:60%"></div><div class="skeleton" style="height:120px"></div>
        <span class="sr-only" role="status">Loading your application…</span>
      </main>
    }`,
    styles: [`
    .stepper { list-style: none; margin: 0; padding: 0; }
    .phase { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--ao-muted); margin: 16px 0 6px 2px; }
    .phase:first-child { margin-top: 0; }
    .st { display: flex; gap: 12px; align-items: flex-start; padding: 7px 8px; border-radius: 8px; font-size: .875rem; color: var(--ao-ink-2); }
    .st .dot { flex: none; width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--ao-line); background: var(--ao-surface);
      display: grid; place-items: center; font-size: .7rem; font-weight: 700; color: var(--ao-muted); }
    .st.done .dot { background: var(--ao-secondary); border-color: var(--ao-secondary); color: #fff; }
    .st.current { background: var(--ao-brand-soft); color: var(--ao-ink); font-weight: 600; }
    .st.current .dot { border-color: var(--ao-brand); color: var(--ao-brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ao-brand) 15%, transparent); }
    .st .sub { display: block; font-size: .75rem; color: var(--ao-muted); font-weight: 400; }
    .rail-foot { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--ao-line-soft); }
    .eyebrow-line { font-size: .78rem; font-weight: 600; color: var(--ao-brand); margin: 0 0 6px; }
    .jx-mobile-steps { background: var(--ao-surface); border: 1px solid var(--ao-line-soft); border-radius: var(--ao-radius); }
    .jx-mobile-steps summary { list-style: none; cursor: pointer; padding: 10px 14px; display: flex; align-items: center; gap: 12px; min-height: 52px; font-size: .875rem; }
    .jx-mobile-steps summary::-webkit-details-marker { display: none; }
    .jx-mobile-steps .inner { padding: 4px 12px 12px; }
    .ring { --p: 0; flex: none; width: 40px; height: 40px; border-radius: 50%; background: conic-gradient(var(--ao-brand) calc(var(--p) * 1%), var(--ao-line-soft) 0); display: grid; place-items: center; }
    .ring span { width: 31px; height: 31px; border-radius: 50%; background: var(--ao-surface); display: grid; place-items: center; font-size: .66rem; font-weight: 700; }
    .jx-why-inline summary { cursor: pointer; font-weight: 600; display: flex; gap: 8px; align-items: center; min-height: 32px; }
  `]
})
export class JourneyComponent implements OnInit, OnChanges, OnDestroy {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly dialog = inject(Dialog);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18n);
  @Input() stepParam?: string;
  readonly requested = signal<string | null>(null);
  readonly secure = DEFAULT_SECURE;
  private heartbeat?: ReturnType<typeof setInterval>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private readonly resetIdle = () => this.armIdle();

  readonly editable = computed(() => {
    const s = this.store.journey()?.status;
    return s === 'DRAFT' || s === 'IN_PROGRESS';
  });
  readonly step = computed(() => {
    const j = this.store.journey();
    if (!j) return '';
    const r = this.requested();
    if (r) {
      const st = j.steps.find(s => s.code === r);
      if (st && st.userFacing && st.status !== 'NOT_STARTED') return r;
    }
    return j.currentStep;
  });
  readonly rail = computed(() => this.store.railSteps());
  readonly railCode = computed(() => RAIL_ALIAS[this.step()] ?? this.step());
  readonly position = computed(() => {
    const idx = this.rail().findIndex(s => s.code === this.railCode());
    return idx < 0 ? this.rail().length : idx + 1;
  });
  readonly pct = computed(() => Math.round(this.position() / Math.max(1, this.rail().length) * 100));
  readonly phase = computed(() => PHASES[this.railCode()] ?? '');
  readonly help = computed<StepHelp | null>(() => STEP_HELP[this.step()] ?? STEP_HELP[this.railCode()] ?? null);
  readonly stepTitle = computed(() => {
    const s = this.store.journey()?.steps.find(x => x.code === this.railCode());
    return s ? this.title(s) : '';
  });
  stepName(code: string): string {
    const s = this.store.journey()?.steps.find(x => x.code === code);
    return s ? this.title(s) : code;
  }

  readonly minutesLeft = computed(() => {
    const steps = this.store.userSteps();
    const idx = steps.findIndex(s => s.code === this.step());
    return Math.max(1, steps.slice(Math.max(0, idx)).reduce((m, s) => m + (AVG_MINUTES[s.code] ?? 2), 0));
  });

  constructor() {
    effect(() => this.store.viewing.set(this.step()));
  }

  phaseOf(code: string): string {
    return PHASES[code] ?? '';
  }

  title(s: { titleEn: string; titleHi: string }): string {
    return this.i18n.lang() === 'hi' ? s.titleHi : s.titleEn;
  }

  ngOnInit(): void {
    this.store.load().subscribe({
      next: j => {
        if (j.lang === 'hi' || j.lang === 'en') this.i18n.lang.set(j.lang);
        if (this.stepParam && this.step() !== this.stepParam.toUpperCase()) {
          this.router.navigate(['/application', this.step().toLowerCase()], { replaceUrl: true });
        }
      },
    });
    this.heartbeat = setInterval(() => {
      if (document.visibilityState === 'visible' && this.editable()) this.api.post(`${this.store.base()}/heartbeat`).subscribe({ error: () => undefined });
    }, 30_000);
    ['keydown', 'pointerdown', 'input'].forEach(e => document.addEventListener(e, this.resetIdle, { passive: true }));
    this.armIdle();
  }

  ngOnChanges(): void {
    this.requested.set(this.stepParam ? this.stepParam.toUpperCase() : null);
  }

  ngOnDestroy(): void {
    clearInterval(this.heartbeat);
    clearTimeout(this.idleTimer);
    ['keydown', 'pointerdown', 'input'].forEach(e => document.removeEventListener(e, this.resetIdle));
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.editable()) this.toast.show(this.i18n.t('idle.body'), 'info', { label: this.i18n.t('help.callback'), run: () => this.openHelp() }, 15000, this.i18n.t('idle.title'));
    }, 180_000);
  }

  openHelp(): void {
    this.dialog.open(HelpDialogComponent, { data: { url: `${this.store.base()}/help` }, ariaLabelledBy: 'help-title' });
  }

  setLang(l: 'en' | 'hi'): void {
    this.api.put(`${this.store.base()}/language`, { lang: l }).subscribe({ error: () => undefined });
  }
}
