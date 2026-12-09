import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface MapView { id: number; externalCode: string; externalLabel?: string; sourceDoc?: string; effectiveFrom: string; effectiveTo?: string; createdBy: string; closedBy?: string; }
interface ValueRow { internalValue: string; label: string; active: boolean; current: Record<string, MapView>; aliases: string[]; }
interface CodeSetView { codeSet: string; description: string; ourSource: string; values: ValueRow[]; }
interface Overview { targets: string[]; knownTargets: string[]; codeSets: CodeSetView[]; }
interface Missing { missingPerTarget: Record<string, number>; mappedPerTarget: Record<string, number>; items: { target: string; codeSet: string; internalValue: string; label: string }[]; targetsWithoutAnyMapping: string[]; }
interface Draft { target: string; codeSet: string; value: string; label: string; current?: MapView; externalCode: string; externalLabel: string; remove: boolean; reason: string; }

/** Code masters: our canonical values and the code each target (NSDL, CDSL, KRA, exchanges) expects. */
@Component({
  selector: 'ao-code-masters',
  imports: [FormsModule, RouterLink, IndianDateTimePipe],
  template: `
  <h1 class="mb-0">Code masters</h1>
  <p class="small mb-0">PIN code to district for CVL KRA: <a routerLink="/admin/kra-districts">KRA district master</a></p>
  <p class="muted">Every coded field we send to a depository, KRA or exchange. The journey stores our values (left); each target's code is looked up here,
    so a new CDSL code or a changed NSDL code is a data change, not a code release. Changes need a second admin's approval under
    <a routerLink="/admin/config">Configuration</a>, and earlier codes stay in the history.</p>

  @if (ov(); as o) {
    <div class="ao-row wrap mt-8" style="align-items:flex-end">
      <div class="ao-field"><label for="cs">Code set</label>
        <select id="cs" class="ao-select" [ngModel]="set()" (ngModelChange)="set.set($event)">
          @for (s of o.codeSets; track s.codeSet) { <option [value]="s.codeSet">{{ s.description }} ({{ s.codeSet }})</option> }
        </select></div>
      <fieldset class="ao-row wrap" style="border:0;padding:0"><legend class="small">Targets shown</legend>
        @for (t of o.targets; track t) { <label class="ao-row small"><input type="checkbox" [checked]="shown().includes(t)" (change)="toggle(t)" /> {{ t }}</label> }
      </fieldset>
    </div>
    @if (current(); as c) {
      <p class="small muted mt-8 mb-0">Our value comes from: <span class="mono">{{ c.ourSource }}</span></p>
      <div class="table-wrap mt-8" tabindex="0" role="region" [attr.aria-label]="c.description">
        <table class="ao-table small"><thead><tr><th scope="col">Our value</th><th scope="col">Also accepted</th>
          @for (t of shown(); track t) { <th scope="col">{{ t }} code</th> }</tr></thead>
          <tbody>@for (v of c.values; track v.internalValue) {
            <tr><td><strong class="mono">{{ v.internalValue }}</strong><br /><span class="muted">{{ v.label }}</span></td>
              <td class="muted">{{ v.aliases.join(', ') || '—' }}</td>
              @for (t of shown(); track t) {
                <td>@if (v.current[t]; as m) {
                    <button type="button" class="linkish mono" (click)="showHistory(t, c.codeSet, v.internalValue)" [attr.aria-label]="t + ' code history for ' + v.internalValue"><strong>{{ m.externalCode }}</strong></button>
                    <br /><span class="muted">{{ m.externalLabel }}</span>
                  } @else { <span class="chip warning">none</span> }
                  @if (canManage()) { <br /><button type="button" class="ao-btn ghost sm" (click)="edit(t, c.codeSet, v)">Change</button> }</td>
              }</tr>
          }</tbody></table></div>
    }
    @if (hist(); as h) {
      <section class="ao-card ao-stack tight mt-16" aria-labelledby="hh"><div class="ao-row between"><h2 id="hh" class="h mb-0">History · {{ h.title }}</h2>
        <button class="ao-btn ghost sm" (click)="hist.set(null)">Close</button></div>
        <ul class="plain small">@for (m of h.rows; track m.id) {
          <li><strong class="mono">{{ m.externalCode }}</strong> {{ m.externalLabel }} · from {{ m.effectiveFrom | inDateTime }} ({{ m.createdBy }})
            @if (m.effectiveTo) { · until {{ m.effectiveTo | inDateTime }} ({{ m.closedBy }}) } @else { · <span class="chip success">in force</span> }
            @if (m.sourceDoc) { <br /><span class="muted">{{ m.sourceDoc }}</span> }</li>
        }</ul></section>
    }
    @if (draft(); as d) {
      <form class="ao-card ao-stack tight mt-16" (ngSubmit)="submit()" aria-labelledby="dh">
        <h2 id="dh" class="h mb-0">Change {{ d.target }} code · {{ d.codeSet }} · {{ d.value }}</h2>
        <p class="small mb-0">In force now: @if (d.current) { <strong class="mono">{{ d.current.externalCode }}</strong> {{ d.current.externalLabel }} } @else { none }</p>
        <label class="ao-row small"><input type="checkbox" name="rm" [(ngModel)]="d.remove" [disabled]="!d.current" /> Remove the code (the value then cannot be sent to {{ d.target }})</label>
        @if (!d.remove) {
          <div class="ao-row wrap">
            <div class="ao-field"><label for="ec">{{ d.target }} code</label><input id="ec" class="ao-input mono" name="ec" maxlength="40" [(ngModel)]="d.externalCode" style="max-width:140px" /></div>
            <div class="ao-field" style="flex:1"><label for="el">{{ d.target }} description</label><input id="el" class="ao-input" name="el" maxlength="200" [(ngModel)]="d.externalLabel" /></div>
          </div>
        }
        <div class="ao-field"><label for="er">Reason / source (e.g. spec version and page)</label><input id="er" class="ao-input" name="er" maxlength="500" [(ngModel)]="d.reason" /></div>
        <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || d.reason.trim().length < 5 || (!d.remove && !d.externalCode.trim())">Send for approval</button>
          <button class="ao-btn ghost sm" type="button" (click)="draft.set(null)">Cancel</button></div>
      </form>
    }

    <div class="ao-row wrap mt-16" style="align-items:flex-start;gap:16px">
      <section class="ao-card ao-stack tight" style="flex:1;min-width:300px" aria-labelledby="mh">
        <h2 id="mh" class="h mb-0">Missing codes</h2>
        @if (miss(); as m) {
          <p class="small mb-0">@for (k of keys(m.missingPerTarget); track k) { <span [class]="'chip ' + (m.missingPerTarget[k] ? 'warning' : 'success')">{{ k }}: {{ m.missingPerTarget[k] }} missing of {{ m.mappedPerTarget[k] + m.missingPerTarget[k] }}</span> }</p>
          @if (m.targetsWithoutAnyMapping.length) { <p class="small muted mb-0">No codes loaded yet: {{ m.targetsWithoutAnyMapping.join(', ') }}. Nothing is sent to these until their codes are entered.</p> }
          <ul class="plain small">@for (i of m.items; track i.target + i.codeSet + i.internalValue) { <li>{{ i.target }} · {{ i.codeSet }} · <span class="mono">{{ i.internalValue }}</span> ({{ i.label }})</li> }</ul>
        }
      </section>
      <form class="ao-card ao-stack tight" style="flex:1;min-width:300px" (ngSubmit)="test()" aria-labelledby="th">
        <h2 id="th" class="h mb-0">Which code is sent?</h2>
        <div class="ao-row wrap">
          <div class="ao-field"><label for="tt">Target</label><select id="tt" class="ao-select" name="tt" [(ngModel)]="t.target">@for (x of o.targets; track x) { <option [value]="x">{{ x }}</option> }</select></div>
          <div class="ao-field"><label for="tv">Value (as received, e.g. "Orissa")</label><input id="tv" class="ao-input" name="tv" [(ngModel)]="t.value" /></div>
          <button class="ao-btn ghost sm" type="submit" [disabled]="!t.value.trim()">Check</button>
        </div>
        @if (tr(); as r) { <p class="small mb-0">{{ set() }} "{{ r['value'] }}" → our value <strong class="mono">{{ r['canonical'] }}</strong> → {{ t.target }} code
          <strong class="mono">{{ r['code'] }}</strong> @if (!r['ok']) { <span class="chip error">would not be sent</span> }</p> }
      </form>
    </div>
  }
  `,
  styles: [`.linkish { background: none; border: 0; padding: 0; color: var(--ao-brand); cursor: pointer; text-decoration: underline; }`],
})
export class CodeMastersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly ov = signal<Overview | null>(null);
  readonly miss = signal<Missing | null>(null);
  readonly set = signal('STATE');
  readonly shown = signal<string[]>(['NSDL', 'CDSL']);
  readonly hist = signal<{ title: string; rows: MapView[] } | null>(null);
  readonly draft = signal<Draft | null>(null);
  readonly tr = signal<Record<string, unknown> | null>(null);
  readonly busy = signal(false);
  readonly current = computed(() => this.ov()?.codeSets.find(c => c.codeSet === this.set()) ?? null);
  t = { target: 'NSDL', value: '' };

  canManage(): boolean { return this.session.hasPermission('CODE_MASTER_MANAGE'); }
  keys(o: Record<string, number>): string[] { return Object.keys(o); }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.get<Overview>('/admin/code-masters').subscribe({ next: o => this.ov.set(o), error: e => this.toast.error(apiError(e).message) });
    this.api.get<Missing>('/admin/code-masters/missing').subscribe({ next: m => this.miss.set(m), error: e => this.toast.error(apiError(e).message) });
  }

  toggle(t: string): void {
    const s = this.shown();
    this.shown.set(s.includes(t) ? s.filter(x => x !== t) : [...s, t].sort());
  }

  showHistory(target: string, codeSet: string, value: string): void {
    this.api.get<MapView[]>('/admin/code-masters/history', { target, codeSet, value }).subscribe({
      next: rows => this.hist.set({ title: `${target} · ${codeSet} · ${value}`, rows }), error: e => this.toast.error(apiError(e).message),
    });
  }

  edit(target: string, codeSet: string, v: ValueRow): void {
    const cur = v.current[target];
    this.draft.set({ target, codeSet, value: v.internalValue, label: v.label, current: cur, externalCode: cur?.externalCode ?? '',
      externalLabel: cur?.externalLabel ?? '', remove: false, reason: '' });
  }

  submit(): void {
    const d = this.draft();
    if (!d) return;
    this.busy.set(true);
    this.api.post('/admin/code-masters/requests', { target: d.target, codeSet: d.codeSet, value: d.value, externalCode: d.externalCode.trim(),
      externalLabel: d.externalLabel.trim(), remove: d.remove, reason: d.reason.trim() }).subscribe({
      next: () => { this.busy.set(false); this.draft.set(null); this.toast.show('Sent for approval: a second admin approves it under Configuration'); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  test(): void {
    this.api.get<Record<string, unknown>>('/admin/code-masters/resolve', { target: this.t.target, codeSet: this.set(), value: this.t.value.trim() })
      .subscribe({ next: r => this.tr.set(r), error: e => this.toast.error(apiError(e).message) });
  }
}
