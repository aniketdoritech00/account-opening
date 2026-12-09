import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService, apiError } from '../../core/api.service';
import { JourneyConfigService } from '../../core/journey-config.service';
import { TranslatePipe } from '../../core/i18n';
import { ApiError, EntityView } from '../../core/models';
import { IndianDatePipe, LabelPipe } from '../../core/ui';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';

@Component({
    selector: 'ao-entity-pan-step',
    imports: [BackButtonComponent, ReactiveFormsModule, TranslatePipe, LabelPipe, IconComponent, IndianDatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>Entity PAN</h1><p>Enter the PAN of the {{ store.journey()?.subType | label }} and its date of incorporation or formation.</p></div>
      @if (verified(); as v) {
        <div class="ao-card" role="status">
          <div class="ao-result"><span class="big"><ao-icon name="check" [size]="26" /></span><div><h2>PAN verified</h2>
            @if (v.entityName) { <span class="small muted">{{ v.entityName }}</span> }</div></div>
          <dl class="ao-dl mt-8"><dt>PAN</dt><dd class="mono">{{ v.panMasked }}</dd>
            @if (v.incorporationDate) { <dt>Incorporated on</dt><dd>{{ v.incorporationDate | inDate }}</dd> }</dl>
        </div>
        <div class="ao-sticky-actions"><ao-back /><button type="button" class="ao-btn" (click)="store.continueHere()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else {
      <form [formGroup]="form" class="ao-stack" (ngSubmit)="verify()" novalidate>
        <div class="ao-card ao-grid-2">
        <div class="ao-field"><label for="epan">Entity PAN</label>
          <input id="epan" class="ao-input upper mono" formControlName="pan" maxlength="10" (input)="upper()" autocomplete="off" [attr.aria-invalid]="bad('pan')" aria-describedby="epan-hint" />
          <p id="epan-hint" class="ao-hint">The 4th letter shows the holder type: C company, F firm/LLP, H HUF, T trust, A society/AOP</p></div>
        <div class="ao-field"><label for="inc">Date of incorporation / formation</label>
          <input id="inc" type="date" class="ao-input" formControlName="incorporationDate" [max]="yesterday" [attr.aria-invalid]="bad('incorporationDate')" /></div>
        </div>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy()">{{ 'common.verify' | t }} PAN</button></div>
      </form>
      }
    </section>`
})
export class EntityPanStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  /** Set when the entity PAN is already verified (coming back with Back). */
  readonly verified = signal<EntityView | null>(null);

  ngOnInit(): void {
    this.api.get<EntityView>(`${this.store.base()}/entity`).subscribe(e => { if (e.panMasked) this.verified.set(e); });
  }
  /** The backend requires a date in the past. */
  readonly yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private submitted = false;
  readonly form = inject(FormBuilder).nonNullable.group({
    pan: ['', [Validators.required, Validators.pattern(/^[A-Z]{5}[0-9]{4}[A-Z]$/)]],
    incorporationDate: ['', Validators.required],
  });

  upper(): void {
    const c = this.form.controls.pan;
    c.setValue(c.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), { emitEvent: false });
  }

  bad(n: 'pan' | 'incorporationDate'): boolean {
    const c = this.form.controls[n];
    return c.invalid && (c.touched || this.submitted);
  }

  verify(): void {
    this.submitted = true;
    if (this.form.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.post<EntityView>(`${this.store.base()}/entity/pan/verify`, this.form.getRawValue()).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

@Component({
    selector: 'ao-registry-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, TranslatePipe, IndianDatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ company() ? 'Company details' : 'Registration details' }}</h1>
        <p>{{ company() ? 'Enter the CIN or LLPIN. We fetch the rest from the MCA registry and GST.' : 'Enter the registration number of the deed or certificate.' }}</p></div>
      @if (entity(); as e) {
        @if (e.registryStatus) {
          <div class="ao-card"><div class="ao-result"><span class="big"><ao-icon name="check" [size]="26" /></span><h2>{{ e.registryStatus === 'ACTIVE' ? 'Active in MCA registry' : 'Recorded' }}</h2></div>
            <dl class="ao-dl mt-8"><dt>Name</dt><dd>{{ e.entityName }}</dd><dt>PAN</dt><dd class="mono">{{ e.panMasked }}</dd>
              <dt>Incorporated</dt><dd>{{ e.incorporationDate | inDate }}</dd><dt>CIN / LLPIN</dt><dd class="mono">{{ e.cinLlpin }}</dd>
              @if (e.registeredAddress; as a) { <dt>Registered address</dt><dd>{{ a.line1 }}, {{ a.line2 }}, {{ a.city }} – {{ a.pincode }}</dd> }
              @if (e.directors.length) { <dt>Directors</dt><dd>@for (d of e.directors; track d.din) { {{ d.name }} (DIN {{ d.din }})<br /> }</dd> }
            </dl></div>
          <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="store.advance()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
        }
      }
      @if (!entity()?.registryStatus) {
        <form [formGroup]="form" class="ao-stack" (ngSubmit)="fetch()" novalidate>
          <div class="ao-card ao-grid-2">
          <div class="ao-field"><label for="cin">{{ company() ? 'CIN (or LLPIN for an LLP)' : 'Registration number' }}</label>
            <input id="cin" class="ao-input upper mono" formControlName="cinLlpin" maxlength="25" autocomplete="off" aria-describedby="cin-hint" />
            <p id="cin-hint" class="ao-hint">{{ company() ? 'CIN e.g. U74999MH2016PTC123456 · LLPIN e.g. AAB-1234' : 'As printed on the deed / certificate' }}</p></div>
          <div class="ao-field"><label for="gst">GSTIN <span class="muted small">(optional)</span></label>
            <input id="gst" class="ao-input upper mono" formControlName="gstin" maxlength="15" autocomplete="off" /></div>
          </div>
          @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
          <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy()">@if (busy()) { <span class="spinner" aria-hidden="true"></span> } Fetch details</button></div>
        </form>
      }
    </section>`
})
export class RegistryStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly entity = signal<EntityView | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly company = () => ['PVT_LTD', 'PUBLIC_LTD', 'LLP'].includes(this.store.journey()?.subType ?? '');
  readonly form = inject(FormBuilder).nonNullable.group({ cinLlpin: ['', Validators.required], gstin: [''] });

  ngOnInit(): void {
    this.api.get<EntityView>(`${this.store.base()}/entity`).subscribe(e => this.entity.set(e));
  }

  fetch(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.api.post<EntityView>(`${this.store.base()}/entity/registry-fetch`, { cinLlpin: v.cinLlpin.toUpperCase(), gstin: v.gstin ? v.gstin.toUpperCase() : null })
      .subscribe({ next: e => { this.entity.set(e); this.busy.set(false); this.store.markSaved(); }, error: e => { this.error.set(apiError(e).message); this.busy.set(false); } });
  }
}

@Component({
    selector: 'ao-entity-details-step',
    imports: [BackButtonComponent, ReactiveFormsModule, TranslatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>Entity details</h1><p>Pre-filled from the registry where available. Financials in rupees.</p></div>
      <form [formGroup]="form" class="ao-stack" (ngSubmit)="save()" novalidate>
        <section class="ao-section"><header><span class="num">1</span><h2>Entity</h2></header><div class="body">
        <div class="ao-field"><label for="en">Registered name</label><input id="en" class="ao-input upper" formControlName="entityName" /></div>
        <div class="ao-field"><label for="bn">Nature of business</label><input id="bn" class="ao-input" formControlName="businessNature" /></div>
        </div></section>
        <section class="ao-section"><header><span class="num">2</span><h2>Financials</h2></header><div class="body">
        <div class="ao-grid-2">
          <div class="ao-field"><label for="gai">Gross annual income (₹)</label><input id="gai" type="number" min="0" step="1" class="ao-input" formControlName="grossAnnualIncome" inputmode="decimal" /></div>
          <div class="ao-field"><label for="nw">Net worth (₹)</label><input id="nw" type="number" min="0" step="1" class="ao-input" formControlName="netWorth" inputmode="decimal" /></div>
        </div>
        <div class="ao-field"><label for="nwd">Net worth as on</label><input id="nwd" type="date" class="ao-input" formControlName="netWorthDate" [max]="today" /></div>
        </div></section>
        <section class="ao-section"><header><span class="num">3</span><h2>Registered address</h2></header><div class="body">
        <fieldset formGroupName="registeredAddress" class="ao-stack tight"><legend class="sr-only">Registered address</legend>
          <div class="ao-field"><label for="ra1">Address line 1</label><input id="ra1" class="ao-input" formControlName="line1" /></div>
          <div class="ao-field"><label for="ra2">Address line 2</label><input id="ra2" class="ao-input" formControlName="line2" /></div>
          <div class="ao-grid-2">
            <div class="ao-field"><label for="rac">City</label><input id="rac" class="ao-input" formControlName="city" maxlength="36" /></div>
            <div class="ao-field"><label for="rap">PIN code</label><input id="rap" class="ao-input" formControlName="pincode" inputmode="numeric" maxlength="6" /></div>
          </div>
          <div class="ao-field"><label for="ras">State</label><input id="ras" class="ao-input" formControlName="state" /></div>
        </fieldset>
        </div></section>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn primary-action" type="submit" [disabled]="busy()">{{ 'common.continue' | t }}</button></div>
      </form>
    </section>`
})
export class EntityDetailsStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly today = new Date().toISOString().slice(0, 10);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.group({
    entityName: ['', Validators.required], businessNature: ['', Validators.required],
    grossAnnualIncome: [0, [Validators.required, Validators.min(0)]], netWorth: [0, [Validators.required, Validators.min(0)]],
    netWorthDate: ['', Validators.required],
    registeredAddress: this.fb.group({ line1: ['', Validators.required], line2: [''], city: ['', Validators.required], state: ['', Validators.required],
      pincode: ['', [Validators.required, Validators.pattern(/^[1-9]\d{5}$/)]] }),
  });

  ngOnInit(): void {
    this.api.get<EntityView>(`${this.store.base()}/entity`).subscribe(e => this.form.patchValue({
      entityName: e.entityName ?? '', businessNature: e.businessNature ?? '', grossAnnualIncome: e.grossAnnualIncome ?? 0, netWorth: e.netWorth ?? 0,
      netWorthDate: e.netWorthDate ?? '', registeredAddress: e.registeredAddress ? { line1: e.registeredAddress.line1, line2: e.registeredAddress.line2 ?? '',
        city: e.registeredAddress.city, state: e.registeredAddress.state, pincode: e.registeredAddress.pincode } : undefined,
    }));
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); this.error.set('Fill in every field, including the registered address'); return; }
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    this.api.put(`${this.store.base()}/entity/details`, { ...v, grossAnnualIncome: Number(v.grossAnnualIncome).toFixed(2), netWorth: Number(v.netWorth).toFixed(2),
      registeredAddress: { ...v.registeredAddress, country: 'India' }, correspondenceSameAsRegistered: true }).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(fieldMessage(apiError(e))); this.busy.set(false); },
    });
  }
}

const ENTITY_FIELD_LABELS: Record<string, string> = {
  entityName: 'Registered name', businessNature: 'Nature of business', grossAnnualIncome: 'Gross annual income',
  netWorth: 'Net worth', netWorthDate: 'Net worth as on', 'registeredAddress.line1': 'Address line 1',
  'registeredAddress.line2': 'Address line 2', 'registeredAddress.city': 'City', 'registeredAddress.state': 'State',
  'registeredAddress.pincode': 'PIN code',
};

/** The server's message plus which fields it rejected, so "correct the highlighted fields" names them. */
function fieldMessage(err: ApiError): string {
  const f = err.fieldErrors ?? [];
  if (!f.length) return err.message;
  return f.map(x => `${ENTITY_FIELD_LABELS[x.field] ?? x.field}: ${x.message}`).join(' · ');
}

@Component({
    selector: 'ao-fatca-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, TranslatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>FATCA / CRS self-certification</h1><p>Required for every entity account under Indian tax rules.</p></div>
      <form [formGroup]="form" class="ao-stack" (ngSubmit)="save()" novalidate>
        <fieldset class="choice-grid two"><legend>Entity classification</legend>
          @for (c of classes; track c[0]) {
            <label class="choice-card"><input type="radio" formControlName="entityClass" [value]="c[0]" class="sr-only" />
              <span><span class="title">{{ c[1] }}</span><br /><span class="desc">{{ c[2] }}</span></span></label>
          }
        </fieldset>
        <div class="ao-field"><label for="trc">Country of tax residence</label><input id="trc" class="ao-input" formControlName="taxResidenceCountry" /></div>
        @if (form.value.entityClass === 'FINANCIAL_INSTITUTION') {
          <div class="ao-field"><label for="giin">GIIN</label><input id="giin" class="ao-input upper mono" formControlName="giin" /></div>
        }
        <div class="ao-consent"><label class="ao-check"><input type="checkbox" formControlName="declarationAccepted" /><span>I certify that the information is true and complete and I will inform you of any change within 30 days</span></label></div>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      </form>
    </section>`
})
export class FatcaStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly journeyConfig = inject(JourneyConfigService);

  /**
   * Prefill what was saved before (coming back with Back). Nothing saved yet: Active NFE and India are pre-selected
   * only with ENABLE_DEFAULT_SELECTION; otherwise the entity makes the classification and country declaration itself.
   */
  ngOnInit(): void {
    forkJoin([this.journeyConfig.load(), this.api.get<EntityView>(`${this.store.base()}/entity`)]).subscribe(([pre, e]) => {
      if (e.fatcaEntityClass) {
        this.form.patchValue({ entityClass: e.fatcaEntityClass, taxResidenceCountry: e.fatcaCountry ?? (pre ? 'India' : ''), giin: e.giin ?? '', declarationAccepted: true });
      } else if (pre && !this.form.dirty) {
        this.form.patchValue({ entityClass: 'ACTIVE_NFE', taxResidenceCountry: 'India' });
      }
    });
  }
  readonly classes = [['ACTIVE_NFE', 'Active non-financial entity', 'Most trading or operating businesses'],
    ['PASSIVE_NFE', 'Passive non-financial entity', 'Mainly earns investment income'],
    ['FINANCIAL_INSTITUTION', 'Financial institution', 'Banks, funds, custodians (GIIN required)'], ['EXEMPT', 'Exempt entity', 'Government or listed entities']];
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = inject(FormBuilder).nonNullable.group({ entityClass: ['', Validators.required], taxResidenceCountry: ['', Validators.required], giin: [''], declarationAccepted: [false] });

  save(): void {
    if (!this.form.value.entityClass) { this.error.set('Choose the entity classification'); return; }
    if (!this.form.value.taxResidenceCountry?.trim()) { this.error.set('Enter the country of tax residence'); return; }
    if (!this.form.value.declarationAccepted) { this.error.set('Please confirm the self-certification'); return; }
    this.busy.set(true);
    this.error.set(null);
    const v = this.form.getRawValue();
    this.api.put(`${this.store.base()}/entity/fatca`, { ...v, giin: v.giin || null }).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}
