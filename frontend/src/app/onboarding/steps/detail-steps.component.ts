import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService, apiError } from '../../core/api.service';
import { JourneyConfigService } from '../../core/journey-config.service';
import { AssistService } from '../../core/assist.service';
import { TranslatePipe } from '../../core/i18n';
import { BankView, IfscView, PREFERENCE_CHOICES, PersonalDetails, PreferenceView, SegmentsView } from '../../core/models';

/** yyyy-MM-dd in the browser's own time zone (for date inputs). */
function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
import { InrPipe } from '../../core/ui';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';
import { FAMILY_OWNER, INDIAN_STATES } from '../../core/reference-lists';

const STATES = INDIAN_STATES;
const RANGES = [['BELOW_1L', 'Below ₹1 L'], ['1L_5L', '₹1 L – 5 L'], ['5L_10L', '₹5 L – 10 L'], ['10L_25L', '₹10 L – 25 L'], ['25L_1CR', '₹25 L – 1 Cr'], ['ABOVE_1CR', 'Above ₹1 Cr']];
const OCCUPATIONS = [['SALARIED', 'Salaried'], ['SELF_EMPLOYED', 'Self-employed'], ['BUSINESS', 'Business'], ['PROFESSIONAL', 'Professional'],
  ['STUDENT', 'Student'], ['RETIRED', 'Retired'], ['HOMEMAKER', 'Homemaker / housewife'], ['LANDLORD', 'Landlord (rental income)'], ['AGRICULTURE', 'Agriculture'], ['OTHER', 'Other']];

@Component({
    selector: 'ao-personal-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, TranslatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'personal.title' | t }}</h1><p>{{ 'personal.subtitle' | t }}</p></div>
      <div class="ao-row small"><span class="chip brand source-badge">From KYC</span> pre-filled from your KYC record
        <span class="chip outline source-badge">★ Suggested default</span></div>
      <form [formGroup]="form" class="ao-stack" (ngSubmit)="submit()" novalidate>
        <section class="ao-section"><header><span class="num">1</span><h2>Family</h2></header><div class="body">
        <fieldset class="ao-stack tight">
          <legend>Name of</legend>
          <div class="ao-segmented">
            <label><input type="radio" value="FATHER" formControlName="fatherSpouseType" (change)="autosave()" /><span>Father</span></label>
            <label><input type="radio" value="SPOUSE" formControlName="fatherSpouseType" (change)="autosave()" /><span>Spouse</span></label>
          </div>
          @if (bad('fatherSpouseType')) { <p class="ao-error-text">Choose father or spouse</p> }
        </fieldset>
        <div class="ao-field">
          <label for="fsn">{{ form.value.fatherSpouseType === 'SPOUSE' ? "Spouse's" : "Father's" }} full name
            @if (prefilled()['fatherSpouseName']) { <span class="chip brand source-badge">From {{ prefilled()['fatherSpouseName'] }}</span> }</label>
          <input id="fsn" class="ao-input upper" formControlName="fatherSpouseName" autocomplete="off" (blur)="autosave()"
                 [attr.aria-invalid]="bad('fatherSpouseName')" aria-describedby="fsn-err" />
          @if (bad('fatherSpouseName')) { <p id="fsn-err" class="ao-error-text">Enter the name using letters only</p> }
        </div>
        <div class="ao-field">
          <label for="mn">Mother's full name</label>
          <input id="mn" class="ao-input upper" formControlName="motherName" autocomplete="off" maxlength="120" (blur)="autosave()"
                 [attr.aria-invalid]="bad('motherName')" aria-describedby="mn-err" />
          @if (bad('motherName')) { <p id="mn-err" class="ao-error-text">Enter your mother's name using letters only</p> }
        </div>
        </div></section>
        <section class="ao-section"><header><span class="num">2</span><h2>About you</h2></header><div class="body"><div class="ao-grid-2">
        <fieldset><legend>Marital status</legend>
          <div class="ao-segmented">
            @for (m of [['SINGLE','Single'],['MARRIED','Married'],['OTHER','Other']]; track m[0]) {
              <label><input type="radio" [value]="m[0]" formControlName="maritalStatus" (change)="autosave()" /><span>{{ m[1] }}</span></label>
            }
          </div>
          @if (bad('maritalStatus')) { <p class="ao-error-text">Choose your marital status</p> }
        </fieldset>
        <fieldset><legend>Gender</legend>
          <div class="ao-segmented">
            @for (g of [['F','Female'],['M','Male'],['T','Transgender']]; track g[0]) {
              <label><input type="radio" [value]="g[0]" formControlName="gender" (change)="autosave()" /><span>{{ g[1] }}</span></label>
            }
          </div>
        </fieldset>
        </div></div></section>
        <section class="ao-section"><header><span class="num">3</span><h2>Financial profile</h2></header><div class="body">
        <div class="ao-grid-2">
          <div class="ao-field"><label for="occ">Occupation</label>
            <select id="occ" class="ao-select" formControlName="occupation" (change)="autosave()" [attr.aria-invalid]="bad('occupation')">
              <option value="">Choose…</option>@for (o of occupations; track o[0]) { <option [value]="o[0]">{{ o[1] }}</option> }
            </select></div>
          <div class="ao-field"><label for="inc">Annual income</label>
            <select id="inc" class="ao-select" formControlName="incomeRange" (change)="autosave()" [attr.aria-invalid]="bad('incomeRange')">
              <option value="">Choose…</option>@for (r of ranges; track r[0]) { <option [value]="r[0]">{{ r[1] }}</option> }
            </select></div>
          <div class="ao-field"><label for="incd">Annual income as on</label>
            <input id="incd" type="date" class="ao-input" formControlName="incomeAsOn" [max]="today" [min]="incomeMin" (change)="autosave()"
                   [attr.aria-invalid]="bad('incomeAsOn')" />
            @if (bad('incomeAsOn')) { <p class="ao-error">Give the date of this income (in the last 3 years)</p> }</div>
          <div class="ao-field"><label for="tex">Trading experience</label>
            <select id="tex" class="ao-select" formControlName="tradingExperience" (change)="autosave()" [attr.aria-invalid]="bad('tradingExperience')">
              <option value="">Choose…</option>@for (o of experiences; track o[0]) { <option [value]="o[0]">{{ o[1] }}</option> }
            </select></div>
          <div class="ao-field"><label for="qual">Qualification</label>
            <select id="qual" class="ao-select" formControlName="qualification" (change)="autosave()" [attr.aria-invalid]="bad('qualification')">
              <option value="">Choose…</option>@for (o of qualifications; track o[0]) { <option [value]="o[0]">{{ o[1] }}</option> }
            </select></div>
          <div class="ao-field"><label for="nw">Net worth</label>
            <select id="nw" class="ao-select" formControlName="netWorthRange" (change)="autosave()" [attr.aria-invalid]="bad('netWorthRange')">
              <option value="">Choose…</option>@for (r of ranges; track r[0]) { <option [value]="r[0]">{{ r[1] }}</option> }
            </select></div>
          <div class="ao-field"><label for="res">Residential status</label>
            <select id="res" class="ao-select" formControlName="residentialStatus" (change)="autosave()" [attr.aria-invalid]="bad('residentialStatus')">
              @if (!form.value.residentialStatus) { <option value="">Choose…</option> }
              <option value="RESIDENT">Resident Indian</option><option value="NRI">Non-resident Indian (NRI)</option>
            </select></div>
        </div>
        </div></section>
        <section class="ao-section"><header><span class="num">4</span><h2>Declarations</h2></header><div class="body">
        <fieldset><legend>Are you a politically exposed person (PEP) or related to one?</legend>
          <div class="ao-segmented">
            <label><input type="radio" value="NO" formControlName="pepStatus" (change)="autosave()" /><span>No</span></label>
            <label><input type="radio" value="YES" formControlName="pepStatus" (change)="autosave()" /><span>Yes, I am</span></label>
            <label><input type="radio" value="RELATED" formControlName="pepStatus" (change)="autosave()" /><span>Related</span></label>
          </div>
          @if (bad('pepStatus')) { <p class="ao-error-text">Choose an answer</p> }
        </fieldset>
        <fieldset><legend>Tax residency (FATCA / CRS)</legend>
          <label class="ao-check"><input type="checkbox" formControlName="taxResidentIndiaOnly" (change)="autosave()" />
            <span>I am a tax resident of India only and not of any other country</span></label>
          @if (!form.value.taxResidentIndiaOnly) {
            <div class="ao-grid-2">
              <div class="ao-field"><label for="fc">Other country of tax residence</label><input id="fc" class="ao-input" formControlName="fatcaCountry" (blur)="autosave()" /></div>
              <div class="ao-field"><label for="tin">Tax identification number @if (details()?.fatcaTinOnFile) { <span class="chip success source-badge">On file</span> }</label>
                <input id="tin" class="ao-input mono" formControlName="fatcaTin" autocomplete="off" /></div>
            </div>
          }
        </fieldset>
        </div></section>
        <section class="ao-section"><header><span class="num">5</span><h2>Permanent address</h2></header><div class="body">
        <fieldset formGroupName="permanentAddress" class="ao-stack tight">
          <legend class="sr-only">Permanent address</legend>
          @if (prefilled()['permanentAddress']) { <p class="small mb-0"><span class="chip brand source-badge">From {{ prefilled()['permanentAddress'] }}</span></p> }
          <div class="ao-field"><label for="l1">Address line 1</label><input id="l1" class="ao-input" formControlName="line1" autocomplete="address-line1" (blur)="autosave()" /></div>
          <div class="ao-field"><label for="l2">Address line 2 <span class="muted small">(optional)</span></label><input id="l2" class="ao-input" formControlName="line2" autocomplete="address-line2" (blur)="autosave()" /></div>
          <div class="ao-grid-2">
            <div class="ao-field"><label for="city">City</label><input id="city" class="ao-input" formControlName="city" maxlength="36" autocomplete="address-level2" (blur)="autosave()" /></div>
            <div class="ao-field"><label for="pin">PIN code</label><input id="pin" class="ao-input" formControlName="pincode" inputmode="numeric" maxlength="6" autocomplete="postal-code" (blur)="autosave()" /></div>
          </div>
          <div class="ao-field"><label for="state">State</label>
            <select id="state" class="ao-select" formControlName="state" (change)="autosave()"><option value="">Choose…</option>@for (s of states; track s) { <option [value]="s">{{ s }}</option> }</select></div>
        </fieldset>
        <label class="ao-check"><input type="checkbox" formControlName="correspondenceSameAsPermanent" (change)="corrToggled()" /><span>Correspondence address is the same</span></label>
        @if (!form.value.correspondenceSameAsPermanent) {
          <fieldset formGroupName="correspondenceAddress" class="ao-stack tight">
            <legend class="small" style="font-weight:600">Correspondence address</legend>
            <div class="ao-field"><label for="cl1">Address line 1</label><input id="cl1" class="ao-input" formControlName="line1" autocomplete="shipping address-line1" [attr.aria-invalid]="bad('correspondenceAddress.line1')" (blur)="autosave()" /></div>
            <div class="ao-field"><label for="cl2">Address line 2 <span class="muted small">(optional)</span></label><input id="cl2" class="ao-input" formControlName="line2" autocomplete="shipping address-line2" (blur)="autosave()" /></div>
            <div class="ao-grid-2">
              <div class="ao-field"><label for="ccity">City</label><input id="ccity" class="ao-input" formControlName="city" maxlength="36" autocomplete="shipping address-level2" [attr.aria-invalid]="bad('correspondenceAddress.city')" (blur)="autosave()" /></div>
              <div class="ao-field"><label for="cpin">PIN code</label><input id="cpin" class="ao-input" formControlName="pincode" inputmode="numeric" maxlength="6" autocomplete="shipping postal-code" [attr.aria-invalid]="bad('correspondenceAddress.pincode')" (blur)="autosave()" />
                @if (bad('correspondenceAddress.pincode')) { <p class="ao-error-text">Enter a 6-digit PIN code</p> }</div>
            </div>
            <div class="ao-field"><label for="cstate">State</label>
              <select id="cstate" class="ao-select" formControlName="state" [attr.aria-invalid]="bad('correspondenceAddress.state')" (change)="autosave()"><option value="">Choose…</option>@for (s of states; track s) { <option [value]="s">{{ s }}</option> }</select></div>
          </fieldset>
        }
        </div></section>
        <div class="ao-consent"><label class="ao-check"><input type="checkbox" formControlName="declarationAccepted" />
          <span>I declare that the information above is true, and that my FATCA/CRS and PEP declarations are correct</span></label></div>
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn primary-action" type="submit" [disabled]="busy()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      </form>
    </section>`
})
export class PersonalStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly journeyConfig = inject(JourneyConfigService);
  readonly states = STATES;
  readonly ranges = RANGES;
  readonly occupations = OCCUPATIONS;
  readonly experiences = [['NONE', 'No experience'], ['BELOW_1Y', 'Less than 1 year'], ['1_3Y', '1 to 3 years'], ['3_5Y', '3 to 5 years'],
    ['ABOVE_5Y', 'More than 5 years']];
  readonly qualifications = [['BELOW_SSC', 'Below SSC'], ['SSC', 'SSC / 10th'], ['HSC', 'HSC / 12th'], ['GRADUATE', 'Graduate'],
    ['POST_GRADUATE', 'Post graduate'], ['PROFESSIONAL', 'Professional (CA, CS, doctor, engineer…)'], ['DOCTORATE', 'Doctorate'], ['OTHER', 'Other']];
  readonly today = isoDate(new Date());
  readonly incomeMin = isoDate(new Date(new Date().setFullYear(new Date().getFullYear() - 3)));
  readonly details = signal<PersonalDetails | null>(null);
  readonly prefilled = computed(() => this.details()?.prefilledFrom ?? {});
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private submitted = false;
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    fatherSpouseType: ['', Validators.required],
    fatherSpouseName: ['', [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
    motherName: ['', [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
    maritalStatus: ['', Validators.required],
    gender: ['', Validators.required],
    occupation: ['', Validators.required],
    incomeRange: ['', Validators.required],
    incomeAsOn: ['', Validators.required],
    tradingExperience: ['', Validators.required],
    qualification: ['', Validators.required],
    netWorthRange: ['', Validators.required],
    pepStatus: ['', Validators.required],
    residentialStatus: ['', Validators.required],
    taxResidentIndiaOnly: [false],
    fatcaCountry: [''],
    fatcaTin: [''],
    permanentAddress: this.fb.group({
      line1: ['', Validators.required], line2: [''], city: ['', Validators.required], state: ['', Validators.required],
      pincode: ['', [Validators.required, Validators.pattern(/^[1-9]\d{5}$/)]],
    }),
    correspondenceSameAsPermanent: [false],
    /** Required only while "same as permanent" is unticked (see syncCorr). */
    correspondenceAddress: this.fb.group({
      line1: [''], line2: [''], city: [''], state: [''], pincode: [''],
    }),
    declarationAccepted: [false],
  });

  /** Correspondence fields are validated only when they are shown. */
  private syncCorr(): void {
    const g = this.form.controls.correspondenceAddress.controls;
    const need = !this.form.controls.correspondenceSameAsPermanent.value;
    g.line1.setValidators(need ? [Validators.required] : []);
    g.city.setValidators(need ? [Validators.required] : []);
    g.state.setValidators(need ? [Validators.required] : []);
    g.pincode.setValidators(need ? [Validators.required, Validators.pattern(/^[1-9]\d{5}$/)] : []);
    Object.values(g).forEach(c => c.updateValueAndValidity({ emitEvent: false }));
    this.form.updateValueAndValidity();
  }

  corrToggled(): void {
    this.syncCorr();
    this.autosave();
  }

  ngOnInit(): void {
    // ENABLE_DEFAULT_SELECTION: the usual answers only when the broker keeps default selections; otherwise only what
    // the customer (or their KYC record) gave
    forkJoin([this.journeyConfig.load(), this.api.get<PersonalDetails>(`${this.store.base()}/personal-details`)]).subscribe(([pre, d]) => {
      this.details.set(d);
      this.form.patchValue({
        fatherSpouseType: d.fatherSpouseType ?? (pre ? 'FATHER' : ''), fatherSpouseName: d.fatherSpouseName ?? '', motherName: d.motherName ?? '', maritalStatus: d.maritalStatus ?? '',
        gender: d.gender ?? '', occupation: d.occupation ?? '', incomeRange: d.incomeRange ?? '', netWorthRange: d.netWorthRange ?? '',
        incomeAsOn: d.incomeAsOn ?? '', tradingExperience: d.tradingExperience ?? '', qualification: d.qualification ?? '',
        pepStatus: d.pepStatus ?? (pre ? 'NO' : ''), residentialStatus: d.residentialStatus ?? (pre ? 'RESIDENT' : ''),
        taxResidentIndiaOnly: d.taxResidentIndiaOnly ?? pre,
        fatcaCountry: d.fatcaCountry ?? '', correspondenceSameAsPermanent: d.correspondenceSameAsPermanent ?? pre,
        permanentAddress: d.permanentAddress ? { line1: d.permanentAddress.line1, line2: d.permanentAddress.line2 ?? '', city: d.permanentAddress.city,
          state: d.permanentAddress.state, pincode: d.permanentAddress.pincode } : undefined,
        correspondenceAddress: d.correspondenceAddress ? { line1: d.correspondenceAddress.line1, line2: d.correspondenceAddress.line2 ?? '',
          city: d.correspondenceAddress.city, state: d.correspondenceAddress.state, pincode: d.correspondenceAddress.pincode } : undefined,
      });
      this.syncCorr();
    });
  }

  bad(n: string): boolean {
    const c = this.form.get(n);
    return !!c && c.invalid && (c.touched || this.submitted);
  }

  private payload(): Record<string, unknown> {
    const v = this.form.getRawValue();
    const addrValid = this.form.controls.permanentAddress.valid;
    const corr = this.form.controls.correspondenceAddress;
    const corrValid = !v.correspondenceSameAsPermanent && corr.valid && !!v.correspondenceAddress.line1;
    return {
      fatherSpouseType: v.fatherSpouseType || null, fatherSpouseName: v.fatherSpouseName || null, motherName: v.motherName || null, maritalStatus: v.maritalStatus || null,
      gender: v.gender || null, occupation: v.occupation || null, incomeRange: v.incomeRange || null, netWorthRange: v.netWorthRange || null,
      incomeAsOn: v.incomeAsOn && v.incomeAsOn <= this.today && v.incomeAsOn >= this.incomeMin ? v.incomeAsOn : null,
      tradingExperience: v.tradingExperience || null, qualification: v.qualification || null,
      pepStatus: v.pepStatus || null, residentialStatus: v.residentialStatus || null, taxResidentIndiaOnly: v.taxResidentIndiaOnly,
      fatcaCountry: v.taxResidentIndiaOnly ? null : v.fatcaCountry || null, fatcaTin: v.taxResidentIndiaOnly ? null : v.fatcaTin || null,
      permanentAddress: addrValid ? { ...v.permanentAddress, country: 'India' } : null,
      correspondenceSameAsPermanent: v.correspondenceSameAsPermanent,
      correspondenceAddress: corrValid ? { ...v.correspondenceAddress, country: 'India' } : null,
      declarationAccepted: v.declarationAccepted,
    };
  }

  /** Autosave on blur/change: stores what is valid so far without completing the step. */
  autosave(): void {
    if (this.form.controls.fatherSpouseName.invalid && this.form.controls.fatherSpouseName.value) return;
    if (this.form.controls.motherName.invalid && this.form.controls.motherName.value) return;
    this.api.put(`${this.store.base()}/personal-details`, this.payload(), { complete: false })
      .subscribe({ next: () => this.store.markSaved(), error: () => undefined });
  }

  submit(): void {
    this.submitted = true;
    this.error.set(null);
    if (this.form.invalid || !this.form.value.declarationAccepted) {
      this.form.markAllAsTouched();
      if (this.form.invalid) this.error.set('Please answer the highlighted questions');
      else if (!this.form.value.declarationAccepted) this.error.set('Please confirm the declaration to continue');
      setTimeout(() => (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    this.busy.set(true);
    this.api.put(`${this.store.base()}/personal-details`, this.payload(), { complete: true }).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

@Component({
    selector: 'ao-bank-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, FormsModule, TranslatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'bank.title' | t }}</h1><p>{{ store.journey()?.clientType === 'NON_IND' ? 'Use the entity\\'s current account. The account name must match the entity name.' : ('bank.subtitle' | t) }}</p></div>
      @if (bank()?.status === 'VERIFIED') {
        <div class="ao-card" role="status">
          <div class="ao-result"><span class="big"><ao-icon name="check" [size]="26" /></span><div><h2>Bank account verified</h2>
            @if (bank()!.mock) { <span class="chip warning">MOCK</span> }</div></div>
          <dl class="ao-dl mt-8">
            <dt>Name match</dt><dd><span class="chip success">✓ {{ bank()!.matchScore }}% similarity</span> <span class="small muted">Min. {{ bank()!.threshold }}%</span></dd>
            <dt>Name as per bank</dt><dd>{{ bank()!.nameAtBank }}</dd><dt>Name as per PAN</dt><dd>{{ bank()!.nameAsPerPan }}</dd>
            <dt>Account</dt><dd>{{ bank()!.bankName }} · {{ bank()!.accountType }}<br /><span class="mono">{{ bank()!.accountMasked }}</span> · {{ bank()!.ifsc }}</dd>
          </dl>
        </div>
        <div class="ao-sticky-actions"><ao-back />
          <button type="button" class="ao-btn ghost" (click)="bank.set(null)">Use a different account</button>
          <button class="ao-btn" (click)="store.continueHere()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else if (bank()?.status === 'MISMATCH') {
        <div class="ao-alert warning" role="alert"><span class="icon">!</span><span><strong>Names don't match closely enough.</strong>
          The account was found, but the holder's name differs.</span></div>
        <div class="ao-card"><dl class="ao-dl">
          <dt>Name match</dt><dd><span class="chip warning">⚠ {{ bank()!.matchScore }}% · needs {{ bank()!.threshold }}%</span></dd>
          <dt>Name as per bank</dt><dd>{{ bank()!.nameAtBank }}</dd><dt>Name as per PAN</dt><dd>{{ bank()!.nameAsPerPan }}</dd></dl></div>
        <div class="ao-row"><button class="ao-btn secondary" (click)="bank.set(null)">Use a different account</button>
        <button class="ao-btn" (click)="withProof()">Continue and upload bank proof</button></div>
        <p class="small muted">With bank proof, our team reviews the account before activation.</p>
      } @else if (bank()?.status === 'PROOF_REQUIRED') {
        <div class="ao-card" role="status">
          <div class="ao-result warn"><span class="big"><ao-icon name="doc" [size]="24" /></span><div><h2>Bank account saved · proof needed</h2>
            <span class="small muted">The name at the bank didn't match closely enough. Upload a cancelled cheque or bank statement in Documents; our team will review it.</span></div></div>
          <dl class="ao-dl mt-8">
            <dt>Account</dt><dd>{{ bank()!.bankName }} · {{ bank()!.accountType }}<br /><span class="mono">{{ bank()!.accountMasked }}</span> · {{ bank()!.ifsc }}</dd>
            @if (bank()!.nameAtBank) { <dt>Name as per bank</dt><dd>{{ bank()!.nameAtBank }}</dd> }
            @if (bank()!.nameAsPerPan) { <dt>Name as per PAN</dt><dd>{{ bank()!.nameAsPerPan }}</dd> }
            @if (bank()!.matchScore != null) { <dt>Name match</dt><dd><span class="chip warning">{{ bank()!.matchScore }}% · needs {{ bank()!.threshold }}%</span></dd> }
          </dl>
        </div>
        <div class="ao-sticky-actions"><ao-back />
          <button type="button" class="ao-btn ghost" (click)="bank.set(null)">Use a different account</button>
          <button type="button" class="ao-btn" (click)="store.continueHere()">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else {
        <div class="ao-card ao-stack">
        <div class="ao-segmented" role="tablist" aria-label="Verification method">
          <button type="button" role="tab" class="seg" [attr.aria-selected]="mode() === 'ACCOUNT'" [class.on]="mode() === 'ACCOUNT'" (click)="mode.set('ACCOUNT')">Enter details</button>
          <button type="button" role="tab" class="seg" [attr.aria-selected]="mode() === 'UPI'" [class.on]="mode() === 'UPI'" (click)="mode.set('UPI')">Verify via UPI</button>
        </div>
        @if (mode() === 'ACCOUNT') {
          <form [formGroup]="form" class="ao-stack" (ngSubmit)="verify()" novalidate>
            <div class="ao-field">
              <label for="ifsc">IFSC code</label>
              <input id="ifsc" class="ao-input upper mono" formControlName="ifsc" maxlength="11" (input)="ifscInput()" autocomplete="off"
                     [class.valid]="!!branch()" [attr.aria-invalid]="bad('ifsc') || !!ifscError()" aria-describedby="ifsc-err ifsc-branch" />
              <div id="ifsc-branch" aria-live="polite">
                @if (branch(); as b) { <div class="file-row"><span class="bank-ic"><ao-icon name="bank" [size]="22" /></span><span><strong>{{ b.bankName }}</strong><br /><span class="small muted">{{ b.branch }}, {{ b.city }} · {{ b.state }}</span>@if (b.address) { <br /><span class="small muted">{{ b.address }}@if (b.micr) { · MICR {{ b.micr }} }</span> }</span></div> }
              </div>
              @if (ifscError()) { <p id="ifsc-err" class="ao-error-text">{{ ifscError() }}</p> }
              <details class="small"><summary>Don't know IFSC? Search by bank & branch</summary>
                <div class="ao-grid-2 mt-8">
                  <input class="ao-input" placeholder="Bank name" aria-label="Bank name" [(ngModel)]="qBank" [ngModelOptions]="{standalone:true}" />
                  <input class="ao-input" placeholder="Branch or city" aria-label="Branch or city" [(ngModel)]="qBranch" [ngModelOptions]="{standalone:true}" />
                </div>
                <button type="button" class="ao-btn secondary sm mt-8" (click)="search()">Search</button>
                <ul class="results">@for (r of results(); track r.ifsc) { <li><button type="button" class="ao-btn ghost sm" (click)="pick(r)">{{ r.ifsc }} · {{ r.bankName }}, {{ r.branch }}</button></li> }</ul>
              </details>
            </div>
            <fieldset><legend>Account type</legend>
              <div class="ao-segmented">
                @for (t of accountTypes(); track t) { <label><input type="radio" formControlName="accountType" [value]="t" /><span>{{ t.charAt(0) + t.slice(1).toLowerCase() }}</span></label> }
              </div>
              @if (form.controls.accountType.invalid && submitted) { <p class="ao-error-text">Choose the account type</p> }</fieldset>
            <div class="ao-field"><label for="acc">Account number</label>
              <input id="acc" class="ao-input mono" type="password" formControlName="accountNo" inputmode="numeric" autocomplete="off" [attr.aria-invalid]="bad('accountNo')" aria-describedby="acc-err" />
              @if (bad('accountNo')) { <p id="acc-err" class="ao-error-text">Account number has 9 to 18 digits</p> }</div>
            <div class="ao-field"><label for="acc2">Re-enter account number</label>
              <input id="acc2" class="ao-input mono" formControlName="confirmAccountNo" inputmode="numeric" autocomplete="off"
                     [attr.aria-invalid]="mismatch()" aria-describedby="acc2-msg" [class.valid]="matches()" />
              <div id="acc2-msg" aria-live="polite">
                @if (mismatch()) { <p class="ao-error-text">Account numbers don't match</p> }
                @if (matches()) { <p class="small" style="color:var(--ao-success-text)">✓ Account numbers match</p> }
              </div></div>
            <div class="ao-alert info"><span class="icon">i</span>We'll credit ₹1 to this account to confirm it belongs to you.</div>
            @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
            <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy()">@if (busy()) { <span class="spinner" aria-hidden="true"></span> } Verify bank account</button></div>
          </form>
        } @else {
          <form class="ao-stack" (ngSubmit)="verifyUpi()">
            <div class="ao-field"><label for="vpa">UPI ID</label><input id="vpa" class="ao-input" [(ngModel)]="vpa" name="vpa" placeholder="name@bank" autocomplete="off" /></div>
            <p class="small muted">Pay ₹1 from any UPI app. We fetch your account details automatically.</p>
            @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
            <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" type="submit" [disabled]="busy() || !vpa">Verify via UPI</button></div>
          </form>
        }
        </div>
      }
    </section>`,
    styles: [`.bank-ic { width: 40px; height: 40px; border-radius: 8px; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; flex: none; }
            .results { list-style: none; padding: 0; margin: 8px 0 0; }`]
})
export class BankStepComponent implements OnInit {
  private readonly assistSvc = inject(AssistService);
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly journeyConfig = inject(JourneyConfigService);
  readonly bank = signal<BankView | null>(null);
  readonly branch = signal<IfscView | null>(null);
  readonly ifscError = signal<string | null>(null);
  readonly results = signal<IfscView[]>([]);
  readonly mode = signal<'ACCOUNT' | 'UPI'>('ACCOUNT');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly accountTypes = computed(() => this.store.journey()?.clientType === 'NON_IND' ? ['CURRENT'] : ['SAVINGS', 'CURRENT']);
  qBank = '';
  qBranch = '';
  vpa = '';
  protected submitted = false;
  readonly form = inject(FormBuilder).nonNullable.group({
    ifsc: ['', [Validators.required, Validators.pattern(/^[A-Z]{4}0[A-Z0-9]{6}$/)]],
    accountType: ['', Validators.required],
    accountNo: ['', [Validators.required, Validators.pattern(/^\d{9,18}$/)]],
    confirmAccountNo: ['', Validators.required],
  });
  readonly mismatch = () => !!this.form.value.confirmAccountNo && this.form.value.confirmAccountNo !== this.form.value.accountNo;
  readonly matches = () => !!this.form.value.confirmAccountNo && this.form.value.confirmAccountNo === this.form.value.accountNo;

  ngOnInit(): void {
    // a current account is the only kind for an entity; Savings is pre-selected only with ENABLE_DEFAULT_SELECTION
    if (this.store.journey()?.clientType === 'NON_IND') this.form.patchValue({ accountType: 'CURRENT' });
    else this.journeyConfig.load().subscribe(pre => { if (pre && !this.form.value.accountType) this.form.patchValue({ accountType: 'SAVINGS' }); });
    // Coming back: show the saved account (verified, mismatch or proof needed); after a failed attempt, keep the IFSC.
    this.api.get<BankView>(`${this.store.base()}/bank`).subscribe(b => {
      if (['VERIFIED', 'MISMATCH', 'PROOF_REQUIRED'].includes(b.status)) this.bank.set(b);
      if (b.ifsc) {
        this.form.patchValue({ ifsc: b.ifsc, accountType: b.accountType ?? this.form.value.accountType });
        this.ifscInput();
      }
    });
  }

  bad(n: 'ifsc' | 'accountNo'): boolean {
    const c = this.form.controls[n];
    return c.invalid && (c.touched || this.submitted);
  }

  ifscInput(): void {
    const c = this.form.controls.ifsc;
    c.setValue(c.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), { emitEvent: false });
    this.branch.set(null);
    this.ifscError.set(null);
    if (c.valid) {
      this.api.post<IfscView>(`${this.store.base()}/bank/lookup-ifsc`, { ifsc: c.value }).subscribe({
        next: b => this.branch.set(b), error: e => this.ifscError.set(apiError(e).message),
      });
    } else if (c.value.length === 11) {
      this.ifscError.set('IFSC has 11 characters, e.g. HDFC0001234');
    }
  }

  search(): void {
    this.api.get<IfscView[]>(`${this.store.base()}/bank/search`, { bank: this.qBank, branch: this.qBranch }).subscribe(r => this.results.set(r));
  }

  pick(r: IfscView): void {
    this.form.patchValue({ ifsc: r.ifsc });
    this.branch.set(r);
    this.results.set([]);
  }

  verify(): void {
    this.submitted = true;
    this.error.set(null);
    if (this.form.invalid || this.mismatch()) { this.form.markAllAsTouched(); return; }
    this.busy.set(true);
    this.api.post<BankView>(`${this.store.base()}/bank/verify`, this.form.getRawValue()).subscribe({
      next: b => { this.bank.set(b); if (b.status === 'MISMATCH') this.assistSvc.report('BANK_NAME_MISMATCH'); this.busy.set(false); this.store.markSaved(); if (b.status === 'VERIFIED') this.store.load().subscribe(); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  verifyUpi(): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.post<BankView>(`${this.store.base()}/bank/verify-upi`, { vpa: this.vpa }).subscribe({
      next: b => { this.bank.set(b); this.busy.set(false); },
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }

  withProof(): void {
    this.api.post<BankView>(`${this.store.base()}/bank/continue-with-proof`).subscribe({
      next: () => this.store.advance(), error: e => this.error.set(apiError(e).message),
    });
  }
}

@Component({
    selector: 'ao-segments-step',
    imports: [IconComponent, BackButtonComponent, FormsModule, TranslatePipe, InrPipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'segments.title' | t }}</h1><p>{{ 'segments.subtitle' | t }}</p></div>
      @if (view(); as v) {
        <section class="ao-section"><header><span class="num">1</span><h2>Segments</h2><span class="small muted" style="margin-left:auto">{{ selected().size }} selected</span></header><div class="body">
        <fieldset class="choice-grid two"><legend class="sr-only">Segments</legend>
          @for (s of v.segments; track s.code) {
            <label class="choice-card" [class.disabled]="!s.allowed">
              <span style="flex:1"><span class="title">{{ s.nameEn }}</span><br /><span class="desc">{{ s.description }}</span>
                @if (s.incomeProofRequired) { <br /><span class="chip warning mt-8">Income proof required</span> }
                @if (!s.allowed) { <br /><span class="chip outline mt-8">{{ s.restrictionReason }}</span> }</span>
              <span class="switch"><input type="checkbox" [checked]="selected().has(s.code)" [disabled]="!s.allowed" (change)="toggle(s.code)"
                     [attr.aria-label]="s.nameEn" /><span class="track"></span></span>
            </label>
          }
        </fieldset>
        @if (needsIncome()) { <div class="ao-alert warning"><span class="icon">!</span>F&O and Commodity need income proof. You'll upload it in the documents step.</div> }
        </div></section>
        <section class="ao-section"><header><span class="num">2</span><h2>Brokerage plan</h2></header><div class="body">
        <fieldset class="choice-grid three"><legend class="sr-only">Brokerage plan</legend>
          @for (p of v.plans; track p.code) {
            <label class="choice-card">
              <input type="radio" name="plan" class="sr-only" [value]="p.code" [(ngModel)]="plan" />
              <span style="flex:1"><span class="title">{{ p.name }}</span> @if (p.recommended) { <span class="chip brand">Recommended</span> }<br />
                <span class="desc">{{ p.description }}</span>
                <span class="desc" style="display:block;margin-top:4px">Delivery {{ p.deliveryBrokerage }} · Intraday {{ p.intradayBrokerage }} · F&O {{ p.fnoBrokerage }}</span>
                <span class="desc">Opening fee {{ p.accountOpeningFee | inr }} · AMC {{ p.annualMaintenance | inr }}/yr</span></span>
              <span aria-hidden="true" class="radio-dot" [class.on]="plan === p.code"></span>
            </label>
          }
        </fieldset>
        </div></section>
        <section class="ao-section"><header><span class="num">3</span><h2>Depository (Demat account)</h2></header><div class="body">
        <fieldset><legend class="sr-only">Depository (Demat account)</legend>
          @if ((v.allowedDps ?? ['CDSL', 'NSDL']).length > 1) {
            <div class="ao-segmented">
              @for (d of v.allowedDps ?? ['CDSL', 'NSDL']; track d) { <label><input type="radio" name="dp" [value]="d" [(ngModel)]="dp" /><span>{{ d }}</span></label> }
            </div>
            <p class="ao-hint mt-8">Both are SEBI-registered depositories.@if (preselect()) { Default: {{ v.defaultDp }}. }</p>
          } @else {
            <p class="mb-0">Your demat account will be opened with <strong>{{ v.allowedDps![0] }}</strong>, a SEBI-registered depository.</p>
          }
        </fieldset>
        </div></section>
        @if (pref(); as p) { @if (p.showMore) {
          <details class="ao-card more-prefs" [open]="p.explicitChoices" (toggle)="prefsOpen.set($any($event.target).open)">
            <summary><span style="flex:1"><strong>More account preferences</strong><br />
              <span class="small muted">{{ prefSummary() }}</span></span>
              <span class="small" style="color:var(--ao-brand)">{{ prefsOpen() ? 'Hide' : 'View / change' }}</span></summary>
            <div class="ao-stack tight mt-16">
              @if (p.explicitChoices) { <p class="small muted mb-0">Nothing is pre-selected. Choose an answer for each option below.</p> }
              @else { <p class="small muted mb-0">These are already set to the usual choice. Change them only if you want something different.</p> }
              <fieldset class="pref-row"><legend>Account statement (CAS)</legend>
                <div class="ao-segmented">
                  <label><input type="radio" name="cas" value="E" [(ngModel)]="p.casMode" /><span>By email</span></label>
                  <label><input type="radio" name="cas" value="P" [(ngModel)]="p.casMode" /><span>Physical copy</span></label>
                </div></fieldset>
              <label class="ao-check"><input type="checkbox" name="bsda" [(ngModel)]="p.bsda" />
                <span>Basic Services Demat Account (BSDA) if I am eligible <span class="muted small">— lower charges for small holdings</span></span></label>
              <label class="ao-check"><input type="checkbox" name="gsec" [(ngModel)]="p.gsec" /><span>Allow government securities (G-Sec) in my demat account</span></label>
              <label class="ao-check"><input type="checkbox" name="mfo" [(ngModel)]="p.mfOnly" /><span>Use this demat account for mutual fund units only</span></label>
              <label class="ao-check"><input type="checkbox" name="ddpi" [(ngModel)]="p.ddpi" (ngModelChange)="onDdpi(p)" />
                <span>DDPI: authorise debits / pledges for my sell and margin trades <span class="muted small">— otherwise each sell is approved with a TPIN / OTP</span></span></label>
              @if (p.explicitChoices) {
                <fieldset class="pref-row ddpi-purposes" [disabled]="!p.ddpi"><legend class="small">DDPI is used only for @if (p.ddpi) { <span class="muted">(tick each)</span> }</legend>
                  <label class="ao-check"><input type="checkbox" name="dp1" [(ngModel)]="p.ddpiSettlement" /><span class="small">Transfer of securities for stock exchange deliveries / settlement of my trades through this stock broker</span></label>
                  <label class="ao-check"><input type="checkbox" name="dp2" [(ngModel)]="p.ddpiPledge" /><span class="small">Pledging / re-pledging in favour of the trading member / clearing member for margin on my trades</span></label>
                  <label class="ao-check"><input type="checkbox" name="dp3" [(ngModel)]="p.ddpiMutualFund" /><span class="small">Mutual fund transactions executed on stock exchange order entry platforms</span></label>
                  <label class="ao-check"><input type="checkbox" name="dp4" [(ngModel)]="p.ddpiOpenOffer" /><span class="small">Tendering shares in open offers through stock exchange platforms</span></label>
                </fieldset>
              } @else {
              <fieldset class="pref-row ddpi-purposes" [disabled]="true"><legend class="small">DDPI is used only for</legend>
                <label class="ao-check"><input type="checkbox" [checked]="p.ddpi" /><span class="small">Transfer of securities for stock exchange deliveries / settlement of my trades through this stock broker</span></label>
                <label class="ao-check"><input type="checkbox" [checked]="p.ddpi" /><span class="small">Pledging / re-pledging in favour of the trading member / clearing member for margin on my trades</span></label>
                <label class="ao-check"><input type="checkbox" [checked]="p.ddpi" /><span class="small">Mutual fund transactions executed on stock exchange order entry platforms</span></label>
                <label class="ao-check"><input type="checkbox" [checked]="p.ddpi" /><span class="small">Tendering shares in open offers through stock exchange platforms</span></label>
              </fieldset>
              }
              <fieldset class="pref-row"><legend>Issue a DIS (delivery instruction slip) booklet</legend>
                <div class="ao-segmented">
                  <label><input type="radio" name="dis" [value]="true" [(ngModel)]="p.disBooklet" /><span>Yes</span></label>
                  <label><input type="radio" name="dis" [value]="false" [(ngModel)]="p.disBooklet" [disabled]="!p.ddpi" /><span>No</span></label>
                </div>
                @if (!p.ddpi) { <p class="ao-hint mb-0">Without DDPI a DIS booklet is issued.</p> }
                @if (p.explicitChoices && !p.ddpi && p.disBooklet === false) { <p class="ao-error-text mb-0">Without DDPI choose Yes</p> }</fieldset>
              <div class="ao-grid-2">
                <div class="ao-field"><label for="sf">Account statement frequency</label>
                  <select id="sf" class="ao-select" name="sf" [(ngModel)]="p.statementFrequency">@if (p.statementFrequency == null) { <option [ngValue]="null" disabled>Choose…</option> }<option value="MONTHLY">Monthly</option><option value="QUARTERLY">Quarterly</option></select></div>
                <div class="ao-field"><label for="ar">Annual report</label>
                  <select id="ar" class="ao-select" name="ar" [(ngModel)]="p.annualReport">@if (p.annualReport == null) { <option [ngValue]="null" disabled>Choose…</option> }<option value="ELECTRONIC">Electronic</option><option value="PHYSICAL">Physical</option>
                    <option value="BOTH">Both physical and electronic</option></select></div>
              </div>
              <div class="ao-grid-2">
                <div class="ao-field"><label for="fm">My mobile number belongs to</label>
                  <select id="fm" class="ao-select" name="fm" [(ngModel)]="p.familyMobile">@if (p.familyMobile == null) { <option [ngValue]="null" disabled>Choose…</option> }@for (f of family; track f[0]) { <option [value]="f[0]">{{ f[1] }}</option> }</select></div>
                <div class="ao-field"><label for="fe">My email belongs to</label>
                  <select id="fe" class="ao-select" name="fe" [(ngModel)]="p.familyEmail">@if (p.familyEmail == null) { <option [ngValue]="null" disabled>Choose…</option> }@for (f of family; track f[0]) { <option [value]="f[0]">{{ f[1] }}</option> }</select></div>
              </div>
              @if (p.familyMobile && p.familyMobile !== 'SELF') {
                <div class="ao-grid-2">
                  <div class="ao-field"><label for="fmn">Mobile owner's name</label><input id="fmn" class="ao-input" name="fmn" [(ngModel)]="p.familyMobileName" maxlength="120" /></div>
                  <div class="ao-field"><label for="fmp">or their PAN</label><input id="fmp" class="ao-input mono" name="fmp" [(ngModel)]="p.familyMobilePan" maxlength="10" style="text-transform:uppercase" /></div>
                </div>
              }
              @if (p.familyEmail && p.familyEmail !== 'SELF') {
                <div class="ao-grid-2">
                  <div class="ao-field"><label for="fen">Email owner's name</label><input id="fen" class="ao-input" name="fen" [(ngModel)]="p.familyEmailName" maxlength="120" /></div>
                  <div class="ao-field"><label for="fep">or their PAN</label><input id="fep" class="ao-input mono" name="fep" [(ngModel)]="p.familyEmailPan" maxlength="10" style="text-transform:uppercase" /></div>
                </div>
              }
              <p class="ao-hint mb-0">SEBI allows a family member's mobile or email only for your spouse, dependent children or dependent parents. Give their name or PAN.</p>
              @for (q of yesNo; track q[0]) {
                <fieldset class="pref-row"><legend class="small">{{ q[1] }}</legend>
                  <div class="ao-segmented">
                    <label><input type="radio" [name]="q[0]" [value]="true" [(ngModel)]="$any(p)[q[0]]" /><span>Yes</span></label>
                    <label><input type="radio" [name]="q[0]" [value]="false" [(ngModel)]="$any(p)[q[0]]" [disabled]="q[0] === 'smsAlert' && p.ddpi" /><span>No</span></label>
                  </div>
                  @if (q[0] === 'smsAlert' && p.ddpi) { <p class="ao-hint mb-0">Mandatory with DDPI.</p> }</fieldset>
              }
              <div class="ao-grid-2">
                <div class="ao-field"><label for="cn">Contract note</label>
                  <select id="cn" class="ao-select" name="cn" [(ngModel)]="p.contractNote">@if (p.contractNote == null) { <option [ngValue]="null" disabled>Choose…</option> }<option value="ECN">Electronic contract note (ECN)</option><option value="PHYSICAL">Physical contract note</option></select></div>
                <div class="ao-field"><label for="af">Alerts from the exchange / depository</label>
                  <select id="af" class="ao-select" name="af" [(ngModel)]="p.alertFacility">@if (p.alertFacility == null) { <option [ngValue]="null" disabled>Choose…</option> }<option value="BOTH">SMS and email</option><option value="SMS">SMS alert</option><option value="EMAIL">Email alert</option></select></div>
              </div>
              <fieldset class="pref-row"><legend>Do you provide any of these services?</legend>
                <label class="ao-check"><input type="checkbox" name="svc1" [(ngModel)]="p.svcMoneyChanger" /><span>Foreign exchange / money changer services</span></label>
                <label class="ao-check"><input type="checkbox" name="svc2" [(ngModel)]="p.svcGaming" /><span>Gaming / gambling / lottery services (e.g. casinos, betting syndicates)</span></label>
                <label class="ao-check"><input type="checkbox" name="svc3" [(ngModel)]="p.svcMoneyLending" /><span>Money lending / pawning</span></label>
                <p class="ao-hint mb-0">Leave unticked if none (No).</p></fieldset>
            </div>
          </details>
        } }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back /><button class="ao-btn primary-action" (click)="save()" [disabled]="busy() || !selected().size">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
      } @else { <div class="skeleton" style="height:200px"></div> }
    </section>`,
    styles: [`.radio-dot { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--ao-line); flex: none; }
            .radio-dot.on { border: 7px solid var(--ao-brand); }
            .more-prefs summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; gap: 12px; list-style: none; }
            .more-prefs summary::-webkit-details-marker { display: none; }
            .pref-row { border: 0; padding: 0; margin: 0; } .pref-row legend { font-weight: 600; margin-bottom: 6px; }`]
})
export class SegmentsStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly journeyConfig = inject(JourneyConfigService);
  readonly family = FAMILY_OWNER;
  readonly pref = signal<PreferenceView | null>(null);
  readonly prefsOpen = signal(false);
  readonly view = signal<SegmentsView | null>(null);
  readonly selected = signal(new Set<string>());
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  plan = '';
  dp = '';
  /** ENABLE_DEFAULT_SELECTION: true pre-selects the usual plan and depository, false leaves them to the customer. */
  readonly preselect = signal(true);
  readonly needsIncome = computed(() => (this.view()?.segments ?? []).some(s => s.incomeProofRequired && this.selected().has(s.code)));

  ngOnInit(): void {
    forkJoin([this.journeyConfig.load(), this.api.get<SegmentsView>(`${this.store.base()}/segments`)]).subscribe(([pre, v]) => {
      this.preselect.set(pre);
      this.view.set(v);
      this.selected.set(new Set(v.segments.filter(s => s.selected).map(s => s.code)));
      this.plan = v.plans.find(p => p.selected)?.code ?? (pre ? v.plans[0]?.code ?? '' : '');
      this.dp = v.dpType ?? '';
    });
    this.api.get<PreferenceView>(`${this.store.base()}/preferences`).subscribe({
      // a choice not made yet comes as absent: keep it null so no option shows as chosen
      next: p => { const q = { ...p }; PREFERENCE_CHOICES.forEach(([k]) => ((q as unknown as Record<string, unknown>)[k] ??= null)); this.pref.set(q); },
      error: () => this.pref.set(null),
    });
  }

  /** Yes / no questions of "More account preferences" (field, question). */
  readonly yesNo: [string, string][] = [
    ['ecsDividend', 'I/We wish to receive dividend / interest directly in my bank account through ECS'],
    ['pledgeAutoAccept', 'I/We instruct the DP to accept all pledge instructions in my/our account without any other instruction from my/our end'],
    ['receiveAllCredits', 'I/We instruct the DP to receive each and every credit in my/our account'],
    ['shareEmailRta', 'I/We would like to share the email ID with the RTA'],
    ['etsEmail', 'Send the electronic transaction-cum-holding statement to my email'],
    ['internetTrading', 'I wish to use internet trading / wireless technology'],
    ['electronicCommunication', 'I wish to receive communication from the member in electronic form on my email'],
    ['smsAlert', 'SMS alert facility (see terms and conditions)'],
  ];

  /** DDPI rules: its purposes follow it; with DDPI the SMS alert is on; without DDPI a DIS booklet is issued. */
  onDdpi(p: PreferenceView): void {
    if (p.explicitChoices) {
      // nothing pre-selected: the customer ticks the purposes and answers the booklet / SMS alert themselves
      if (!p.ddpi) p.ddpiSettlement = p.ddpiPledge = p.ddpiMutualFund = p.ddpiOpenOffer = false;
      return;
    }
    p.ddpiSettlement = p.ddpiPledge = p.ddpiMutualFund = p.ddpiOpenOffer = p.ddpi;
    if (p.ddpi) { p.smsAlert = true; p.disBooklet = false; } else { p.disBooklet = true; }
  }

  /** What the customer still has to choose (nothing pre-selected); empty when defaults are pre-selected. */
  missingChoices(p: PreferenceView): string[] {
    if (!p.explicitChoices) return [];
    const out = PREFERENCE_CHOICES.filter(([k]) => p[k] == null).map(([, label]) => label);
    if (p.ddpi && !(p.ddpiSettlement && p.ddpiPledge && p.ddpiMutualFund && p.ddpiOpenOffer)) out.push('each of the four DDPI purposes');
    if (p.ddpi && p.smsAlert === false) out.push('SMS alert (mandatory with DDPI)');
    if (!p.ddpi && p.disBooklet === false) out.push('DIS booklet (required without DDPI)');
    return out;
  }

  /** One line under the collapsed heading, so the customer sees what is set without opening it. */
  prefSummary(): string {
    const p = this.pref();
    if (!p) return '';
    const missing = this.missingChoices(p).length;
    if (missing) return `${missing} choice${missing === 1 ? '' : 's'} to make`;
    const own = (v: string | null) => v === 'SELF' ? 'mine' : 'family';
    return [p.casMode === 'P' ? 'Physical statement' : 'Statement by email', p.bsda ? 'BSDA if eligible' : 'No BSDA',
      p.ddpi ? 'DDPI opted' : 'No DDPI', `mobile & email: ${own(p.familyMobile) === own(p.familyEmail) ? own(p.familyMobile) : 'mixed'}`].join(' · ');
  }

  toggle(code: string): void {
    const s = new Set(this.selected());
    if (s.has(code)) s.delete(code); else s.add(code);
    this.selected.set(s);
  }

  save(): void {
    this.error.set(null);
    const p = this.pref();
    const v = this.view();
    if (!this.plan) { this.error.set('Choose a brokerage plan'); return; }
    if (!this.dp && (v?.allowedDps ?? ['CDSL', 'NSDL']).length > 1) { this.error.set('Choose the depository for your demat account'); return; }
    const missing = p ? this.missingChoices(p) : [];
    if (missing.length) { this.prefsOpen.set(true); this.error.set('Please choose in More account preferences: ' + missing.join(', ')); return; }
    this.busy.set(true);
    const segments = () => this.api.put(`${this.store.base()}/segments`, { segments: [...this.selected()], planCode: this.plan, dpType: this.dp || null }).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
    if (!p?.showMore) { segments(); return; }
    // the preferences (and the family mobile / email declaration) are saved with the step
    const self = (v: string | null) => v === 'SELF';
    this.api.put(`${this.store.base()}/preferences`, { casMode: p.casMode, bsda: p.bsda, mfOnly: p.mfOnly, gsec: p.gsec, ddpi: p.ddpi,
      familyMobile: p.familyMobile, familyEmail: p.familyEmail,
      familyMobileName: self(p.familyMobile) ? '' : p.familyMobileName ?? '', familyMobilePan: self(p.familyMobile) ? '' : (p.familyMobilePan ?? '').toUpperCase(),
      familyEmailName: self(p.familyEmail) ? '' : p.familyEmailName ?? '', familyEmailPan: self(p.familyEmail) ? '' : (p.familyEmailPan ?? '').toUpperCase(),
      statementFrequency: p.statementFrequency, annualReport: p.annualReport, ecsDividend: p.ecsDividend, pledgeAutoAccept: p.pledgeAutoAccept,
      receiveAllCredits: p.receiveAllCredits, shareEmailRta: p.shareEmailRta, etsEmail: p.etsEmail, disBooklet: p.disBooklet, contractNote: p.contractNote,
      internetTrading: p.internetTrading, electronicCommunication: p.electronicCommunication, alertFacility: p.alertFacility, smsAlert: p.smsAlert,
      svcMoneyChanger: p.svcMoneyChanger, svcGaming: p.svcGaming, svcMoneyLending: p.svcMoneyLending,
      ...(p.explicitChoices ? { ddpiSettlement: p.ddpiSettlement, ddpiPledge: p.ddpiPledge, ddpiMutualFund: p.ddpiMutualFund, ddpiOpenOffer: p.ddpiOpenOffer } : {}) }).subscribe({
      next: () => segments(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}
