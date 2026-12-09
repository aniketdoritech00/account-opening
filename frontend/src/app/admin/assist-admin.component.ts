import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Guidance { id: number; stepCode: string; errorCode: string; lang: string; title: string; guidance: string; nextSteps: string[]; escalate: boolean; active: boolean; updatedBy: string; updatedAt: string; versions: number; }
interface History { id: number; oldTitle: string; oldGuidance: string; oldNextSteps?: string; oldEscalate: boolean; oldActive: boolean; changedBy: string; changedAt: string; }
interface CodeRow { stepCode: string; errorCode: string; sessions: number; voice: number; helpful: number; notHelpful: number; escalated: number; matched: boolean; }
interface Report { from: string; to: string; sessions: number; matched: number; unmatched: number; voicePlayed: number; voiceUnavailable: number; voiceInput: number; helpful: number; notHelpful: number; escalated: number; byLang: Record<string, number>; byCode: CodeRow[]; missingGuidance: CodeRow[]; }
interface Draft { stepCode: string; errorCode: string; lang: string; title: string; guidance: string; nextSteps: string; escalate: boolean; active: boolean; isNew: boolean; }

/** AI assistant administration: the approved texts it may say, and how customers use it. */
@Component({
  selector: 'ao-assist-admin',
  imports: [FormsModule, IndianDateTimePipe],
  template: `
  <h1 class="mb-0">AI assistant</h1>
  <p class="muted">The assistant explains onboarding errors only with the approved texts below (English and Hindi; more languages through the setting
    <span class="mono">assist.languages</span>). It receives only the step and error code, never customer data, and cannot change data or skip checks.
    Voice uses the customer's browser; the microphone is used only when the customer presses it and allows it.</p>
  <nav class="ao-row wrap" aria-label="Assistant sections">
    <button class="ao-btn sm" [class.secondary]="tab() !== 'texts'" [attr.aria-pressed]="tab() === 'texts'" (click)="tab.set('texts')">Approved texts</button>
    <button class="ao-btn sm" [class.secondary]="tab() !== 'usage'" [attr.aria-pressed]="tab() === 'usage'" (click)="tab.set('usage'); loadReport()">Usage</button>
  </nav>

  @if (tab() === 'texts') {
    @if (draft(); as d) {
      <form class="ao-card ao-stack tight mt-16" (ngSubmit)="save()" aria-labelledby="ed">
        <h2 id="ed" class="h mb-0">{{ d.isNew ? 'New text' : 'Edit text' }} · <span class="mono">{{ d.stepCode }} / {{ d.errorCode }} / {{ d.lang }}</span></h2>
        @if (d.isNew) {
          <div class="ao-row wrap">
            <div class="ao-field"><label for="ns">Step code (* = any step)</label><input id="ns" class="ao-input mono" name="ns" [(ngModel)]="d.stepCode" /></div>
            <div class="ao-field"><label for="ne">Error code</label><input id="ne" class="ao-input mono" name="ne" [(ngModel)]="d.errorCode" /></div>
            <div class="ao-field"><label for="nl">Language</label><input id="nl" class="ao-input mono" name="nl" maxlength="2" [(ngModel)]="d.lang" style="max-width:70px" /></div>
          </div>
        }
        <div class="ao-field"><label for="tt">Title</label><input id="tt" class="ao-input" name="tt" maxlength="120" [(ngModel)]="d.title" /></div>
        <div class="ao-field"><label for="tg">Explanation (simple, non-technical)</label><textarea id="tg" class="ao-textarea" name="tg" maxlength="1500" [(ngModel)]="d.guidance"></textarea></div>
        <div class="ao-field"><label for="tn">What the customer can do (one per line)</label><textarea id="tn" class="ao-textarea" name="tn" maxlength="800" [(ngModel)]="d.nextSteps"></textarea></div>
        <label class="ao-row small"><input type="checkbox" name="te" [(ngModel)]="d.escalate" /> Offer human support prominently</label>
        <label class="ao-row small"><input type="checkbox" name="ta" [(ngModel)]="d.active" /> Active</label>
        <p class="small muted mb-0">Never promise a bypass of a check, never give regulatory or investment advice, and never ask for PAN, Aadhaar, OTP or passwords.</p>
        <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy()">Save</button><button class="ao-btn ghost sm" type="button" (click)="draft.set(null)">Cancel</button></div>
      </form>
    }
    <div class="ao-row wrap mt-16" style="align-items:flex-end">
      <div class="ao-field"><label for="fq">Search</label><input id="fq" class="ao-input" name="fq" [(ngModel)]="q" (ngModelChange)="query.set($event)" placeholder="Error code or words" /></div>
      <div class="ao-field"><label for="fl">Language</label><select id="fl" class="ao-select" [ngModel]="langFilter()" (ngModelChange)="langFilter.set($event)"><option value="">All</option>@for (l of langs(); track l) { <option [value]="l">{{ l }}</option> }</select></div>
      @if (canManage()) { <button class="ao-btn sm" type="button" (click)="newText('*', '', 'en')">New text</button> }
    </div>
    <div class="table-wrap mt-8" tabindex="0" role="region" aria-label="Approved texts">
      <table class="ao-table small"><thead><tr><th scope="col">Error / step</th><th scope="col">Lang</th><th scope="col">Text</th><th scope="col">Updated</th><th scope="col"></th></tr></thead>
        <tbody>@for (g of filtered(); track g.id) {
          <tr [class.inactive]="!g.active"><td class="mono">{{ g.errorCode }}<br /><span class="muted">{{ g.stepCode === '*' ? 'any step' : g.stepCode }}</span></td><td>{{ g.lang }}</td>
            <td [attr.lang]="g.lang"><strong>{{ g.title }}</strong>@if (g.escalate) { <span class="chip info">support</span> }@if (!g.active) { <span class="chip outline">inactive</span> }<br />{{ g.guidance }}
              @if (g.nextSteps.length) { <ol class="mb-0">@for (s of g.nextSteps; track $index) { <li>{{ s }}</li> }</ol> }</td>
            <td>{{ g.updatedBy }}<br /><span class="muted">{{ g.updatedAt | inDateTime }}</span>@if (g.versions) { <br /><button class="ao-btn ghost sm" (click)="showHistory(g)">{{ g.versions }} earlier</button> }</td>
            <td>@if (canManage()) { <button class="ao-btn ghost sm" (click)="edit(g)">Edit</button> }</td></tr>
          @if (historyOf() === g.id) {
            <tr><td colspan="5"><ul class="plain">@for (h of history(); track h.id) { <li class="small">{{ h.changedAt | inDateTime }} · {{ h.changedBy }} · <strong>{{ h.oldTitle }}</strong>: {{ h.oldGuidance }}</li> }</ul></td></tr>
          }
        }</tbody></table></div>
  } @else if (report(); as r) {
    <div class="kpis mt-16">
      <div class="ao-card"><div class="small muted">Opened</div><div class="big">{{ r.sessions }}</div><div class="small muted">{{ r.matched }} with own text · {{ r.unmatched }} fallback</div></div>
      <div class="ao-card"><div class="small muted">Voice played</div><div class="big">{{ r.voicePlayed }}</div><div class="small muted">{{ r.voiceUnavailable }} without voice · {{ r.voiceInput }} mic</div></div>
      <div class="ao-card"><div class="small muted">Helpful / not helpful</div><div class="big">{{ r.helpful }} / {{ r.notHelpful }}</div></div>
      <div class="ao-card"><div class="small muted">Asked for human support</div><div class="big">{{ r.escalated }}</div></div>
    </div>
    @if (r.missingGuidance.length) {
      <section class="ao-card mt-16"><h2 class="h">Errors without their own text</h2>
        <ul class="plain small">@for (m of r.missingGuidance; track m.stepCode + m.errorCode) {
          <li class="ao-row between"><span class="mono">{{ m.errorCode }} · {{ m.stepCode }}</span><span>{{ m.sessions }}× @if (canManage()) { <button class="ao-btn ghost sm" (click)="tab.set('texts'); newText('*', m.errorCode, 'en')">Write text</button> }</span></li>
        }</ul></section>
    }
    <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Usage by error">
      <table class="ao-table small"><caption class="small" style="text-align:left;padding:8px 12px">By error and step · languages: @for (k of keys(r.byLang); track k) { {{ k }} {{ r.byLang[k] }} }</caption>
        <thead><tr><th scope="col">Error</th><th scope="col">Step</th><th scope="col" class="num">Opened</th><th scope="col" class="num">Voice</th><th scope="col" class="num">👍</th><th scope="col" class="num">👎</th><th scope="col" class="num">Support</th></tr></thead>
        <tbody>@for (c of r.byCode; track c.stepCode + c.errorCode) { <tr><td class="mono">{{ c.errorCode }}</td><td class="mono">{{ c.stepCode }}</td><td class="num">{{ c.sessions }}</td><td class="num">{{ c.voice }}</td><td class="num">{{ c.helpful }}</td><td class="num">{{ c.notHelpful }}</td><td class="num">{{ c.escalated }}</td></tr> }
          @empty { <tr><td colspan="7" class="muted">No use in the last 30 days.</td></tr> }</tbody></table></div>
  }
  `,
  styles: [`.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; } .kpis .big { font-size: 1.4rem; font-weight: 700; } tr.inactive td { opacity: .6; }`],
})
export class AssistAdminComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly tab = signal<'texts' | 'usage'>('texts');
  readonly items = signal<Guidance[]>([]);
  readonly report = signal<Report | null>(null);
  readonly draft = signal<Draft | null>(null);
  readonly history = signal<History[]>([]);
  readonly historyOf = signal<number | null>(null);
  readonly busy = signal(false);
  readonly query = signal('');
  readonly langFilter = signal('');
  q = '';
  readonly langs = computed(() => [...new Set(this.items().map(g => g.lang))]);
  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const l = this.langFilter();
    return this.items().filter(g => (!l || g.lang === l) && (!q || (g.errorCode + ' ' + g.title + ' ' + g.guidance).toLowerCase().includes(q)));
  });

  canManage(): boolean { return this.session.hasPermission('ASSIST_MANAGE'); }
  keys(o: Record<string, number>): string[] { return Object.keys(o); }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.api.get<Guidance[]>('/admin/assist/guidance').subscribe({ next: g => this.items.set(g), error: e => this.toast.error(apiError(e).message) });
  }

  loadReport(): void {
    this.api.get<Report>('/admin/assist/report').subscribe({ next: r => this.report.set(r), error: e => this.toast.error(apiError(e).message) });
  }

  edit(g: Guidance): void {
    this.draft.set({ stepCode: g.stepCode, errorCode: g.errorCode, lang: g.lang, title: g.title, guidance: g.guidance, nextSteps: g.nextSteps.join('\n'),
      escalate: g.escalate, active: g.active, isNew: false });
  }

  newText(step: string, code: string, lang: string): void {
    this.draft.set({ stepCode: step, errorCode: code, lang, title: '', guidance: '', nextSteps: '', escalate: false, active: true, isNew: true });
  }

  save(): void {
    const d = this.draft();
    if (!d) return;
    this.busy.set(true);
    this.api.put<Guidance>('/admin/assist/guidance', { stepCode: d.stepCode.trim() || '*', errorCode: d.errorCode.trim(), lang: d.lang.trim(), title: d.title,
      guidance: d.guidance, nextSteps: d.nextSteps.split('\n'), escalate: d.escalate, active: d.active }).subscribe({
      next: () => { this.busy.set(false); this.draft.set(null); this.toast.show('Saved'); this.load(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  showHistory(g: Guidance): void {
    if (this.historyOf() === g.id) { this.historyOf.set(null); return; }
    this.api.get<History[]>(`/admin/assist/guidance/${g.id}/history`).subscribe({ next: h => { this.history.set(h); this.historyOf.set(g.id); }, error: e => this.toast.error(apiError(e).message) });
  }
}
