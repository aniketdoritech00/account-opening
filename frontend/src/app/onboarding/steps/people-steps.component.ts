import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { ApiService, apiError } from '../../core/api.service';
import { JourneyConfigService } from '../../core/journey-config.service';
import { TranslatePipe } from '../../core/i18n';
import { Journey, NominationView, PersonView, PersonsView, PreferenceView } from '../../core/models';
import { GUARDIAN_ID_TYPES, GUARDIAN_RELATIONSHIPS, INDIAN_STATES, NOMINEE_ID_TYPES, NOMINEE_RELATIONSHIPS } from '../../core/reference-lists';
import { IndianDateTimePipe, LabelPipe } from '../../core/ui';
import { IconComponent } from '../../shared/icon.component';
import { BackButtonComponent } from '../back-button.component';
import { JourneyStore } from '../journey.store';

const ENTITY_ROLES = [['DIRECTOR', 'Director'], ['PARTNER', 'Partner'], ['KARTA', 'Karta'], ['TRUSTEE', 'Trustee'],
  ['AUTH_SIGNATORY', 'Authorised signatory'], ['UBO', 'Beneficial owner (UBO)']];

function statusChip(s: string): string {
  return s === 'COMPLETED' ? 'success' : s === 'IN_PROGRESS' ? 'info' : s === 'INVITED' ? 'brand' : s === 'EXPIRED' ? 'error' : 'outline';
}

@Component({
    selector: 'ao-persons-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, FormsModule, TranslatePipe, LabelPipe, IndianDateTimePipe],
    template: `
    <section class="ao-stack">
      @if (joint()) {
        <div class="ao-page-head"><h1>{{ 'joint.title' | t }}</h1><p>Your demat account can have up to {{ view()?.maxPersons ?? 2 }} joint holders.
          Each one completes their own KYC and e-Sign from a link on their phone.</p></div>
      } @else {
        <div class="ao-page-head"><h1>Directors, signatories & owners</h1><p>Add everyone who manages or owns the entity. Each person completes a
          short KYC from a link on their phone. You can track them here.</p></div>
      }
      @if (view(); as v) {
        @if (!joint()) {
          <div class="ao-row small">
            @for (c of ['COMPLETED','IN_PROGRESS','INVITED','NOT_INVITED']; track c) { <span class="chip" [class]="'chip ' + chip(c)">{{ v.counts[c] || 0 }} {{ c | label }}</span> }
          </div>
        }
        <ul class="ao-stack tight" style="list-style:none;padding:0;margin:0" aria-label="People on this application">
          @for (p of v.persons; track p.id) {
            <li class="ao-card flat ao-row" style="align-items:flex-start">
              <span class="avatar" aria-hidden="true">{{ initials(p.fullName) }}</span>
              <div style="flex:1;min-width:0">
                <strong>{{ p.fullName }}</strong> <span class="chip outline">{{ p.role | label }}</span><br />
                <span class="small muted">{{ p.mobileMasked }} @if (p.invitedAt) { · invited {{ p.invitedAt | inDateTime }} }</span><br />
                <span [class]="'chip ' + chip(p.inviteStatus)">{{ p.inviteStatus | label }}</span>
                @if (p.panMasked) { <span class="chip success">PAN verified</span> }
                @if (p.selfieStatus) { <span class="chip success">Selfie {{ p.selfieStatus | label }}</span> }
              </div>
              <div class="ao-stack tight">
                @if (p.inviteStatus !== 'COMPLETED') {
                  <button type="button" class="ao-btn secondary sm" (click)="invite(p)">{{ p.inviteStatus === 'NOT_INVITED' ? 'Send link' : 'Resend link' }}</button>
                  <button type="button" class="ao-btn ghost sm" (click)="remove(p)" [attr.aria-label]="'Remove ' + p.fullName">Remove</button>
                }
              </div>
            </li>
          } @empty { <li class="empty">No one added yet.</li> }
        </ul>
        @if (v.persons.length < v.maxPersons) {
          <details class="ao-card" [open]="adding()" (toggle)="adding.set($any($event.target).open)">
            <summary><strong class="ao-row" style="gap:8px;color:var(--ao-brand)"><ao-icon name="plus" [size]="18" /> Add {{ joint() ? 'joint holder' : 'person' }}</strong></summary>
            <form [formGroup]="form" class="ao-stack mt-16" (ngSubmit)="add()" novalidate>
              @if (!joint()) {
                <div class="ao-field"><label for="role">Role</label>
                  <select id="role" class="ao-select" formControlName="role">@if (!form.value.role) { <option value="">Choose…</option> }@for (r of roles; track r[0]) { <option [value]="r[0]">{{ r[1] }}</option> }</select>
                  @if (form.value.role === 'UBO') { <p class="ao-hint">Beneficial owners hold more than the ownership threshold for your entity type (10% for companies, 15% for partnerships and trusts).</p> }
                </div>
              }
              <div class="ao-field"><label for="pname">Full name as per PAN</label><input id="pname" class="ao-input" formControlName="fullName" autocomplete="off" /></div>
              <div class="ao-field"><label for="pmob">Mobile number</label><input id="pmob" class="ao-input" formControlName="mobile" inputmode="numeric" maxlength="10" autocomplete="off" /></div>
              <div class="ao-field"><label for="pem">Email <span class="muted small">(optional)</span></label><input id="pem" type="email" class="ao-input" formControlName="email" autocomplete="off" /></div>
              @if (formError()) { <p class="ao-error-text" role="alert">{{ formError() }}</p> }
              <button type="submit" class="ao-btn">Add and send KYC link</button>
            </form>
          </details>
        }
        @if (joint() && v.persons.length && pref(); as p) {
          <section class="ao-card ao-stack tight" aria-labelledby="jm">
            <h2 id="jm" class="h mb-0">How the joint account works</h2>
            <div class="ao-grid-2">
              <div class="ao-field"><label for="jmode">Mode of operation</label>
                <select id="jmode" class="ao-select" name="jmode" [(ngModel)]="p.jointMode">
                  @if (p.jointMode == null) { <option [ngValue]="null" disabled>Choose…</option> }
                  <option value="JOINTLY">Jointly (all holders sign)</option>
                  <option value="ANYONE_OR_SURVIVOR">Any one of the holders or survivor</option>
                  <option value="FIRST_HOLDER">First holder only</option></select></div>
              <div class="ao-field"><label for="jcom">Statements and notices go to</label>
                <select id="jcom" class="ao-select" name="jcom" [(ngModel)]="p.jointCommunication">
                  @if (p.jointCommunication == null) { <option [ngValue]="null" disabled>Choose…</option> }
                  <option value="FIRST_HOLDER">First holder (you)</option><option value="ALL_HOLDERS">All joint holders</option></select></div>
            </div>
          </section>
        }
        @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
        <div class="ao-sticky-actions"><ao-back />
          <button class="ao-btn primary-action" (click)="complete()" [disabled]="busy()">
            {{ joint() ? (v.persons.length ? 'Continue' : 'Skip – no joint holders') : 'Continue' }} <ao-icon name="arrowR" [size]="18" /></button>
        </div>
      }
    </section>`,
    styles: [`.avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; font-weight: 700; flex: none; }
            summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; }`]
})
export class PersonsStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly roles = ENTITY_ROLES;
  readonly chip = statusChip;
  readonly view = signal<PersonsView | null>(null);
  readonly adding = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly formError = signal<string | null>(null);
  readonly joint = computed(() => this.store.journey()?.clientType === 'IND');
  readonly pref = signal<PreferenceView | null>(null);
  private readonly journeyConfig = inject(JourneyConfigService);
  /** Role a new related person starts with: Authorised signatory, or none without ENABLE_DEFAULT_SELECTION. */
  private defaultRole = '';
  readonly form = inject(FormBuilder).nonNullable.group({
    role: [''],
    fullName: ['', [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
    mobile: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    email: ['', Validators.email],
  });

  ngOnInit(): void {
    this.load();
    if (this.joint()) this.api.get<PreferenceView>(`${this.store.base()}/preferences`).subscribe({
      next: p => this.pref.set({ ...p, jointMode: p.jointMode ?? null, jointCommunication: p.jointCommunication ?? null }), error: () => {},
    });
    // related persons of an entity: no role is pre-selected without ENABLE_DEFAULT_SELECTION
    if (!this.joint()) this.journeyConfig.load().subscribe(pre => {
      this.defaultRole = pre ? 'AUTH_SIGNATORY' : '';
      if (!this.form.controls.role.dirty) this.form.patchValue({ role: this.defaultRole });
    });
  }

  load(): void {
    this.api.get<PersonsView>(`${this.store.base()}/persons`).subscribe(v => this.view.set(v));
  }

  initials(n: string): string {
    return n.split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join('');
  }

  add(): void {
    this.formError.set(null);
    if (!this.joint() && !this.form.value.role) { this.formError.set('Choose the role of this person'); return; }
    if (this.form.invalid) { this.formError.set('Enter the name (letters only) and a valid 10-digit mobile number'); return; }
    const v = this.form.getRawValue();
    this.api.post(`${this.store.base()}/persons`, { role: this.joint() ? 'JOINT' : v.role, fullName: v.fullName, mobile: v.mobile, email: v.email || null })
      .subscribe({ next: () => { this.form.reset({ role: this.defaultRole }); this.adding.set(false); this.load(); this.store.markSaved(); },
        error: e => this.formError.set(apiError(e).message) });
  }

  invite(p: PersonView): void {
    this.api.post(`${this.store.base()}/persons/${p.id}/invite`).subscribe({ next: () => this.load(), error: e => this.error.set(apiError(e).message) });
  }

  remove(p: PersonView): void {
    if (!confirm(`Remove ${p.fullName}?`)) return;
    this.api.delete(`${this.store.base()}/persons/${p.id}`).subscribe({ next: () => this.load(), error: e => this.error.set(apiError(e).message) });
  }

  complete(): void {
    this.busy.set(true);
    this.error.set(null);
    const url = this.joint() ? '/joint-holders/complete' : '/related-persons/complete';
    const done = () => this.api.post<Journey>(this.store.base() + url).subscribe({
      next: j => this.store.advance(j), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
    const p = this.pref();
    if (!this.joint() || !p || !this.view()?.persons.length) { done(); return; }
    if (p.jointMode == null || p.jointCommunication == null) {
      this.error.set('Choose the mode of operation and who receives statements and notices');
      this.busy.set(false);
      return;
    }
    this.api.put(`${this.store.base()}/preferences`, { jointMode: p.jointMode, jointCommunication: p.jointCommunication }).subscribe({
      next: () => done(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}

@Component({
    selector: 'ao-related-kyc-step',
    imports: [IconComponent, BackButtonComponent, LabelPipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>Waiting for KYC from related persons</h1><p>Each person completes PAN, KYC and a selfie from their link. This page updates automatically.</p></div>
      <ul class="ao-stack tight" style="list-style:none;padding:0;margin:0" aria-live="polite">
        @for (p of persons(); track p.id) {
          <li class="ao-card flat ao-row between"><span><strong>{{ p.fullName }}</strong> · {{ p.role | label }}</span>
            <span [class]="'chip ' + chip(p.inviteStatus)">{{ p.inviteStatus === 'COMPLETED' ? '✓ ' : '' }}{{ p.inviteStatus | label }}</span></li>
        }
      </ul>
      <div class="ao-sticky-actions"><ao-back /><button class="ao-btn" (click)="check()"><ao-icon name="refresh" [size]="18" /> Check again</button></div>
    </section>`
})
export class RelatedKycStepComponent implements OnInit, OnDestroy {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  readonly chip = statusChip;
  readonly persons = signal<PersonView[]>([]);
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.check();
    this.timer = setInterval(() => this.check(), 15000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  check(): void {
    this.api.get<PersonsView>(`${this.store.base()}/persons`).subscribe(v => this.persons.set(v.persons));
    this.api.post<Journey>(`${this.store.base()}/related-persons/kyc-status`).subscribe(j => {
      if (j.currentStep !== 'RELATED_PERSON_KYC') this.store.advance(j);
    });
  }
}

@Component({
    selector: 'ao-nomination-step',
    imports: [IconComponent, BackButtonComponent, ReactiveFormsModule, TranslatePipe],
    template: `
    <section class="ao-stack">
      <div class="ao-page-head"><h1>{{ 'nominee.title' | t }}</h1><p>Your nominees receive your holdings if something happens to you. Add up to {{ max() }}.</p></div>
      <div class="ao-segmented" role="group" aria-label="Nomination choice">
        <button type="button" class="seg" [class.on]="optOut() === false" [attr.aria-pressed]="optOut() === false" (click)="optOut.set(false)">Add nominees</button>
        <button type="button" class="seg" [class.on]="optOut() === true" [attr.aria-pressed]="optOut() === true" (click)="optOut.set(true)">Don't nominate</button>
      </div>
      @if (optOut() === null) {
        <p class="ao-hint">Choose whether to add nominees or not to nominate.</p>
      } @else if (optOut() === false) {
        <form [formGroup]="form" class="ao-stack" novalidate>
          <div formArrayName="nominees" class="ao-stack">
            @for (g of nominees.controls; track g; let i = $index) {
              <fieldset class="ao-card ao-stack tight" [formGroupName]="i">
                <legend class="ao-row between" style="width:100%"><strong>Nominee {{ i + 1 }}</strong>
                  @if (nominees.length > 1) { <button type="button" class="ao-btn ghost sm" (click)="removeNominee(i)">Remove</button> }</legend>
                <div class="ao-field"><label [for]="'n' + i">Full name</label><input [id]="'n' + i" class="ao-input" formControlName="fullName" autocomplete="off" /></div>
                <div class="ao-grid-2">
                  <div class="ao-field"><label [for]="'r' + i">Relationship</label>
                    <select [id]="'r' + i" class="ao-select" formControlName="relationship">
                      @if (!g.value.relationship) { <option value="">Choose…</option> }
                      @if (g.value.relationship === 'GRANDCHILD') { <option value="GRANDCHILD">Grandchild</option> }
                      @for (r of relationships; track r[0]) { <option [value]="r[0]">{{ r[1] }}</option> }</select></div>
                  <div class="ao-field"><label [for]="'d' + i">Date of birth</label><input [id]="'d' + i" type="date" class="ao-input" formControlName="dob" [max]="today" /></div>
                </div>
                <div class="ao-field">
                  <label [for]="'s' + i">Share (%)</label>
                  <div class="ao-row" style="flex-wrap:nowrap">
                    <input type="range" min="1" max="100" step="1" formControlName="sharePct" aria-hidden="true" tabindex="-1" style="flex:1" />
                    <input [id]="'s' + i" type="number" min="0.01" max="100" step="0.01" class="ao-input" style="width:110px" formControlName="sharePct" inputmode="decimal" />
                  </div>
                </div>
                <div class="ao-field"><label [for]="'a' + i">Address line 1 <span class="muted small">(house / flat, building)</span></label><input [id]="'a' + i" class="ao-input" formControlName="addressLine" maxlength="200" /></div>
                <div class="ao-grid-2">
                  <div class="ao-field"><label [for]="'a2' + i">Address line 2 <span class="muted small">(optional)</span></label><input [id]="'a2' + i" class="ao-input" formControlName="addressLine2" maxlength="55" /></div>
                  <div class="ao-field"><label [for]="'a3' + i">Area / landmark <span class="muted small">(optional)</span></label><input [id]="'a3' + i" class="ao-input" formControlName="addressLine3" maxlength="55" /></div>
                </div>
                <div class="ao-grid-2">
                  <div class="ao-field"><label [for]="'c' + i">City</label><input [id]="'c' + i" class="ao-input" formControlName="city" maxlength="36" /></div>
                  <div class="ao-field"><label [for]="'p' + i">PIN code</label><input [id]="'p' + i" class="ao-input" formControlName="pincode" inputmode="numeric" maxlength="6" /></div>
                </div>
                <div class="ao-field"><label [for]="'st' + i">State</label>
                  <select [id]="'st' + i" class="ao-select" formControlName="state"><option value="">Choose…</option>
                    @if (g.value.state && !states.includes(g.value.state)) { <option [value]="g.value.state">{{ g.value.state }}</option> }
                    @for (s of states; track s) { <option [value]="s">{{ s }}</option> }</select></div>
                <div class="ao-grid-2">
                  <div class="ao-field"><label [for]="'it' + i">Nominee's ID proof</label>
                    <select [id]="'it' + i" class="ao-select" formControlName="idType" [attr.aria-invalid]="idBad(g)">
                      @if (!g.value.idType) { <option value="">Choose…</option> }
                      @for (t of idTypes; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }</select></div>
                  <div class="ao-field"><label [for]="'in' + i">{{ g.value.idType === 'AADHAAR' ? 'Aadhaar: last 4 digits only' : 'ID number' }}</label>
                    @if (g.value.idType === 'AADHAAR') {
                      <!-- Aadhaar (UIDAI) is masked: only the last 4 digits are asked for, shown and kept -->
                      <div class="ao-row" style="flex-wrap:nowrap;gap:8px">
                        <span class="ao-input mono" style="width:auto;flex:none;display:flex;align-items:center" aria-hidden="true">XXXX XXXX</span>
                        <input [id]="'in' + i" class="ao-input mono" formControlName="idNumber" maxlength="4" inputmode="numeric" autocomplete="off"
                               [attr.aria-invalid]="idBad(g)" [placeholder]="g.value.idLast4 || '1234'" />
                      </div>
                    } @else {
                      <input [id]="'in' + i" class="ao-input mono upper" formControlName="idNumber" maxlength="20" autocomplete="off" [attr.aria-invalid]="idBad(g)" />
                    }
                    @if (idBad(g)) { <p class="ao-error-text">{{ idProblem(g) }}</p> }</div>
                </div>
                <details class="nom-more" [open]="hasContact(g)">
                  <summary class="small"><strong>Nominee's contact</strong> <span class="muted">(optional, helps the depository reach them)</span></summary>
                  <div class="ao-stack tight mt-8">
                    <div class="ao-grid-2">
                      <div class="ao-field"><label [for]="'m' + i">Mobile</label><input [id]="'m' + i" class="ao-input" formControlName="mobile" inputmode="numeric" maxlength="10" autocomplete="off" /></div>
                      <div class="ao-field"><label [for]="'e' + i">Email</label><input [id]="'e' + i" type="email" class="ao-input" formControlName="email" maxlength="100" autocomplete="off" /></div>
                    </div>
                  </div>
                </details>
                @if (isMinor(g)) {
                  <div class="ao-alert info"><span class="icon">i</span>Nominee is a minor (under 18). Add guardian details.</div>
                  <div class="ao-grid-2">
                    <div class="ao-field"><label [for]="'g' + i">Guardian's name</label><input [id]="'g' + i" class="ao-input" formControlName="guardianName" /></div>
                    <div class="ao-field"><label [for]="'gr' + i">Guardian's relationship (to the nominee)</label>
                      <select [id]="'gr' + i" class="ao-select" formControlName="guardianRelationship"><option value="">Choose…</option>
                        @for (r of guardianRelationships; track r[0]) { <option [value]="r[0]">{{ r[1] }}</option> }</select></div>
                  </div>
                  <label class="ao-check"><input type="checkbox" formControlName="guardianSameAddress" /><span>Guardian lives at the nominee's address</span></label>
                  @if (!g.value.guardianSameAddress) {
                    <div class="ao-field"><label [for]="'ga' + i">Guardian's address line 1</label><input [id]="'ga' + i" class="ao-input" formControlName="guardianAddressLine1" maxlength="200" /></div>
                    <div class="ao-field"><label [for]="'ga2' + i">Address line 2 <span class="muted small">(optional)</span></label><input [id]="'ga2' + i" class="ao-input" formControlName="guardianAddressLine2" maxlength="55" /></div>
                    <div class="ao-grid-2">
                      <div class="ao-field"><label [for]="'gc' + i">City</label><input [id]="'gc' + i" class="ao-input" formControlName="guardianCity" maxlength="36" /></div>
                      <div class="ao-field"><label [for]="'gp' + i">PIN code</label><input [id]="'gp' + i" class="ao-input" formControlName="guardianPincode" inputmode="numeric" maxlength="6" /></div>
                    </div>
                    <div class="ao-field"><label [for]="'gs' + i">State</label>
                      <select [id]="'gs' + i" class="ao-select" formControlName="guardianState"><option value="">Choose…</option>
                        @for (s of states; track s) { <option [value]="s">{{ s }}</option> }</select></div>
                  }
                  <details class="nom-more">
                    <summary class="small"><strong>Guardian's contact and ID</strong> <span class="muted">(optional)</span></summary>
                    <div class="ao-stack tight mt-8">
                      <div class="ao-grid-2">
                        <div class="ao-field"><label [for]="'gm' + i">Mobile</label><input [id]="'gm' + i" class="ao-input" formControlName="guardianMobile" inputmode="numeric" maxlength="10" autocomplete="off" /></div>
                        <div class="ao-field"><label [for]="'ge' + i">Email</label><input [id]="'ge' + i" type="email" class="ao-input" formControlName="guardianEmail" maxlength="100" autocomplete="off" /></div>
                      </div>
                      <div class="ao-grid-2">
                        <div class="ao-field"><label [for]="'git' + i">ID type</label>
                          <select [id]="'git' + i" class="ao-select" formControlName="guardianIdType"><option value="">None</option>
                            @for (t of guardianIdTypes; track t[0]) { <option [value]="t[0]">{{ t[1] }}</option> }</select></div>
                        <div class="ao-field"><label [for]="'gin' + i">{{ g.value.guardianIdType === 'AADHAAR' ? 'Last 4 digits of Aadhaar' : 'ID number' }}</label>
                          <input [id]="'gin' + i" class="ao-input mono" formControlName="guardianIdNumber" [attr.maxlength]="g.value.guardianIdType === 'AADHAAR' ? 4 : 20" autocomplete="off" /></div>
                      </div>
                    </div>
                  </details>
                }
              </fieldset>
            }
          </div>
          <div class="ao-card ao-row between" aria-live="polite" style="padding:14px 20px">
            <span>Total share: <strong [style.color]="total() === 100 ? 'var(--ao-success-text)' : 'var(--ao-error-text)'">{{ total() }}%</strong>
              {{ total() === 100 ? '✓' : '· must be exactly 100%' }}</span>
            @if (nominees.length < max()) { <button type="button" class="ao-btn secondary sm" (click)="addNominee()">+ Add nominee</button> }
          </div>
        </form>
      } @else {
        <div class="ao-card soft"><p class="mb-0">I/We do not wish to nominate any person for this demat and trading account. I understand that, in the absence of a
          nominee, my legal heirs will have to complete the transmission process with more documents.</p></div>
      }
      @if (optOut() !== null) {
      <div class="ao-consent"><label class="ao-check"><input type="checkbox" [checked]="declared()" (change)="declared.set(!declared())" />
        <span>{{ optOut() ? 'I confirm the opt-out declaration above' : 'I confirm the nomination details are correct' }}</span></label></div>
      }
      @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
      <div class="ao-sticky-actions"><ao-back /><button class="ao-btn primary-action" (click)="save()" [disabled]="busy() || !declared() || optOut() === null">{{ 'common.continue' | t }} <ao-icon name="arrowR" [size]="18" /></button></div>
    </section>`,
    styles: [`.nom-more summary { cursor: pointer; min-height: 40px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }`]
})
export class NominationStepComponent implements OnInit {
  readonly store = inject(JourneyStore);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly relationships = NOMINEE_RELATIONSHIPS;
  readonly guardianRelationships = GUARDIAN_RELATIONSHIPS;
  readonly idTypes = NOMINEE_ID_TYPES;
  readonly guardianIdTypes = GUARDIAN_ID_TYPES;
  readonly states = INDIAN_STATES;
  readonly today = new Date().toISOString().slice(0, 10);
  /** null: not chosen yet (only without ENABLE_DEFAULT_SELECTION; otherwise "Add nominees" is pre-selected). */
  readonly optOut = signal<boolean | null>(null);
  readonly declared = signal(false);
  private readonly journeyConfig = inject(JourneyConfigService);
  /** ENABLE_DEFAULT_SELECTION: relationship Spouse and the guardian's address pre-filled for a new nominee. */
  private preselect = false;
  readonly max = signal(10);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly form = this.fb.group({ nominees: this.fb.array<FormGroup>([]) });
  readonly totalSig = signal(0);
  readonly total = computed(() => this.totalSig());

  get nominees(): FormArray<FormGroup> {
    return this.form.controls.nominees;
  }

  ngOnInit(): void {
    this.form.valueChanges.subscribe(() => this.recalc());
    forkJoin([this.journeyConfig.load(), this.api.get<NominationView>(`${this.store.base()}/nominees`)]).subscribe(([pre, v]) => {
      this.preselect = pre;
      this.max.set(v.maxNominees);
      // the saved choice; with nothing saved, "Add nominees" only when defaults are pre-selected
      this.optOut.set(v.optOut === true ? true : v.optOut === false || v.nominees.length || pre ? false : null);
      if (v.nominees.length) v.nominees.forEach(n => this.addNominee(n as unknown as Record<string, unknown>));
      else this.addNominee();
      this.recalc();
    });
  }

  private group(n?: Partial<Record<string, unknown>>): FormGroup {
    const t = (k: string) => String(n?.[k] ?? '');
    const aadhaar = n?.['idType'] === 'AADHAAR';
    return this.fb.group({
      addressLine2: [t('addressLine2')], addressLine3: [t('addressLine3')],
      mobile: [t('mobile'), Validators.pattern(/^[6-9]\d{9}$/)], email: [t('email'), Validators.email],
      idType: [t('idType')], idNumber: [aadhaar ? '' : t('idNumber')], idLast4: [t('idLast4')],
      guardianSameAddress: [n?.['guardianSameAddress'] === undefined || n?.['guardianSameAddress'] === null ? this.preselect : Boolean(n['guardianSameAddress'])],
      guardianAddressLine1: [t('guardianAddressLine1')], guardianAddressLine2: [t('guardianAddressLine2')], guardianCity: [t('guardianCity')],
      guardianState: [t('guardianState')], guardianPincode: [t('guardianPincode'), Validators.pattern(/^[1-9]\d{5}$/)],
      guardianMobile: [t('guardianMobile'), Validators.pattern(/^[6-9]\d{9}$/)], guardianEmail: [t('guardianEmail'), Validators.email],
      guardianIdType: [t('guardianIdType')], guardianIdNumber: [n?.['guardianIdType'] === 'AADHAAR' ? '' : t('guardianIdNumber')],
      fullName: [String(n?.['fullName'] ?? ''), [Validators.required, Validators.pattern(/^[A-Za-z .'-]+$/)]],
      relationship: [String(n?.['relationship'] ?? (this.preselect ? 'SPOUSE' : '')), Validators.required],
      dob: [String(n?.['dob'] ?? ''), Validators.required],
      sharePct: [Number(n?.['sharePct'] ?? 100)],
      guardianName: [String(n?.['guardianName'] ?? '')],
      guardianRelationship: [String(n?.['guardianRelationship'] ?? '')],
      addressLine: [String(n?.['addressLine'] ?? ''), Validators.required],
      city: [String(n?.['city'] ?? ''), Validators.required],
      state: [String(n?.['state'] ?? ''), Validators.required],
      pincode: [String(n?.['pincode'] ?? ''), [Validators.required, Validators.pattern(/^[1-9]\d{5}$/)]],
    });
  }

  addNominee(n?: Partial<Record<string, unknown>>): void {
    const g = this.group(n);
    if (!n && this.nominees.length) {
      // Split shares evenly as a starting point; the applicant adjusts with the slider or number field
      const count = this.nominees.length + 1;
      const each = Math.floor(10000 / count) / 100;
      this.nominees.controls.forEach(c => c.patchValue({ sharePct: each }));
      g.patchValue({ sharePct: Math.round((100 - each * (count - 1)) * 100) / 100 });
    }
    this.nominees.push(g);
  }

  removeNominee(i: number): void {
    this.nominees.removeAt(i);
  }

  hasContact(g: FormGroup): boolean {
    const v = g.value;
    return !!(v.mobile || v.email);
  }

  /** Every nominee gives an ID proof; Aadhaar only as its last 4 digits (a saved one keeps its stored last 4). */
  idProblem(g: FormGroup): string | null {
    const type = String(g.value.idType ?? '');
    const no = String(g.value.idNumber ?? '').trim().toUpperCase();
    if (!type) return 'Choose an ID proof for the nominee';
    if (type === 'AADHAAR') {
      if (!no) return /^\d{4}$/.test(String(g.value.idLast4 ?? '')) ? null : 'Enter the last 4 digits of the Aadhaar';
      return /^\d{4}$/.test(no) ? null : 'Enter only the last 4 digits of the Aadhaar';
    }
    if (!no) return 'Enter the ID number';
    if (type === 'PAN' && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(no)) return 'PAN must look like ABCDE1234F';
    if (type === 'PASSPORT' && !/^[A-Z][0-9]{7}$/.test(no)) return 'Passport number looks like A1234567';
    if (type === 'DL' && (no.length < 8 || no.length > 16)) return 'Driving licence number has 8 to 16 letters and digits';
    return null;
  }

  idBad(g: FormGroup): boolean {
    return this.idChecked && !!this.idProblem(g);
  }

  /** ID errors show after the first Continue. */
  private idChecked = false;

  isMinor(g: FormGroup): boolean {
    const d = g.value.dob as string;
    if (!d) return false;
    const dob = new Date(d);
    const age = (Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000);
    return age < 18;
  }

  private recalc(): void {
    const t = this.nominees.controls.reduce((s, c) => s + Number(c.value.sharePct || 0), 0);
    this.totalSig.set(Math.round(t * 100) / 100);
  }

  save(): void {
    this.error.set(null);
    if (this.optOut() === null) { this.error.set('Choose whether to add nominees or not to nominate'); return; }
    if (!this.optOut()) {
      this.idChecked = true;
      const noId = this.nominees.controls.findIndex(c => !!this.idProblem(c));
      if (noId >= 0) { this.error.set(`Nominee ${noId + 1}: ${this.idProblem(this.nominees.controls[noId])}`); return; }
      if (this.nominees.invalid) {
        this.form.markAllAsTouched();
        this.error.set('Check the nominee details: name, date of birth, address, state and PIN code are needed; mobile, email and PIN codes must be valid');
        return;
      }
      if (this.total() !== 100) { this.error.set('Shares must add up to exactly 100%'); return; }
    }
    this.busy.set(true);
    const nominees = this.optOut() ? [] : this.nominees.controls.map(c => {
      const v = c.getRawValue();
      const blank = (x: unknown) => (x === '' || x === undefined ? null : x);
      const out: Record<string, unknown> = {};
      Object.keys(v).forEach(k => out[k] = blank(v[k]));
      // an unchanged Aadhaar keeps its stored last 4 (the number itself is never shown back)
      if (v['idType'] === 'AADHAAR' && !v['idNumber'] && v['idLast4']) out['idNumber'] = v['idLast4'];
      return { ...out, sharePct: Number(v['sharePct']).toFixed(2), country: 'India', guardianAddress: null,
        guardianSameAddress: !!v['guardianSameAddress'] };
    });
    this.api.put(`${this.store.base()}/nominees`, { optOut: this.optOut(), nominees, declarationAccepted: this.declared() }).subscribe({
      next: () => this.store.advance(), error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}
