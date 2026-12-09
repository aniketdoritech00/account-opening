import { HttpEventType } from '@angular/common/http';
import { DecimalPipe, TitleCasePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface District { pincode: string; district: string; stateCode: string; stateName: string; }
interface Upload { id: string; source: string; fileName?: string; sha256: string; rows: number; districts: number; states: number; added: number; removed: number;
  changed: number; status: string; uploadedBy: string; uploadedAt: string; decidedBy?: string; decidedAt?: string; note?: string; }
interface Summary { pincodes: number; districts: number; states: number; current?: Upload; pending?: Upload; }
interface DistrictPage { items: District[]; page: number; size: number; totalItems: number; }

/** CVL's KRA district master: PIN code to district, used in the KYC record sent to CVL and on the forms. */
@Component({
  selector: 'ao-kra-districts',
  imports: [FormsModule, RouterLink, IndianDateTimePipe, DecimalPipe, TitleCasePipe],
  template: `
  <p class="small mb-0"><a routerLink="/admin/code-masters">← Code masters</a></p>
  <h1 class="mb-0">KRA district master</h1>
  <p class="muted">CVL's district list by PIN code. The district of the customer's permanent and correspondence address PIN code goes into the KYC
    record sent to CVL KRA (APP_PERM_DISTRICT / APP_CORR_DISTRICT) and can be printed on the forms. A new edition is uploaded as a CSV and goes live
    when a <strong>second admin</strong> applies it.</p>

  @if (sum(); as s) {
    <div class="ao-row wrap">
      <span class="chip success">{{ s.pincodes | number }} PIN codes</span><span class="chip outline">{{ s.districts | number }} districts</span>
      <span class="chip outline">{{ s.states }} states / UTs</span>
      @if (s.current; as c) { <span class="small muted">Live: {{ c.source === 'BUNDLED' ? 'CVL file bundled with the application' : c.fileName }}
        · applied {{ c.decidedAt | inDateTime }}@if (c.decidedBy && c.source !== 'BUNDLED') { by {{ c.decidedBy }} } · <span class="mono">{{ c.sha256.slice(0, 12) }}</span></span> }
    </div>

    @if (s.pending; as p) {
      <section class="ao-card ao-stack tight mt-16" aria-labelledby="ph">
        <h2 id="ph" class="h mb-0">Waiting to be applied: {{ p.fileName }}</h2>
        <p class="small mb-0">Uploaded by {{ p.uploadedBy }} {{ p.uploadedAt | inDateTime }} · {{ p.rows | number }} PIN codes, {{ p.districts | number }} districts
          · <span class="mono">{{ p.sha256.slice(0, 12) }}</span></p>
        <p class="small mb-0">Compared with the live master: <span class="chip success">+{{ p.added }} new</span> <span class="chip error">−{{ p.removed }} removed</span>
          <span class="chip warning">{{ p.changed }} changed</span></p>
        @if (canManage()) {
          <div class="ao-row wrap" style="align-items:flex-end">
            <button class="ao-btn sm" type="button" (click)="apply(p)" [disabled]="busy()">Apply (replaces the live master)</button>
            <div class="ao-field"><label for="rn">Reason to reject</label><input id="rn" class="ao-input" [(ngModel)]="rejectNote" name="rn" /></div>
            <button class="ao-btn ghost sm" type="button" (click)="reject(p)" [disabled]="busy() || rejectNote.trim().length < 3">Reject</button>
          </div>
          <p class="small muted mb-0">The admin who uploaded the file cannot apply it.</p>
        }
      </section>
    }
  }

  <section class="ao-card ao-stack tight mt-16" aria-labelledby="sh">
    <h2 id="sh" class="h mb-0">Look up</h2>
    <form class="ao-row wrap" style="align-items:flex-end" (ngSubmit)="search(0)">
      <div class="ao-field"><label for="q">PIN code or district</label><input id="q" class="ao-input" name="q" [(ngModel)]="q" placeholder="e.g. 400052 or Pune" /></div>
      <div class="ao-field"><label for="st">State code</label><input id="st" class="ao-input" name="st" [(ngModel)]="state" placeholder="e.g. MH" maxlength="4" style="width:6rem" /></div>
      <button class="ao-btn sm" type="submit">Search</button>
    </form>
    @if (page(); as pg) {
      <p class="small muted mb-0">{{ pg.totalItems | number }} match(es)</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Districts">
        <table class="ao-table small"><thead><tr><th scope="col">PIN code</th><th scope="col">District</th><th scope="col">State code</th><th scope="col">State</th></tr></thead>
          <tbody>@for (d of pg.items; track d.pincode) { <tr><td class="mono">{{ d.pincode }}</td><td>{{ d.district }}</td><td>{{ d.stateCode }}</td><td>{{ d.stateName }}</td></tr> }
            @empty { <tr><td colspan="4" class="muted">Nothing found</td></tr> }</tbody></table>
      </div>
      <div class="ao-row">
        <button class="ao-btn ghost sm" type="button" (click)="search(pg.page - 1)" [disabled]="pg.page === 0">Previous</button>
        <button class="ao-btn ghost sm" type="button" (click)="search(pg.page + 1)" [disabled]="(pg.page + 1) * pg.size >= pg.totalItems">Next</button>
      </div>
    }
  </section>

  @if (canManage()) {
    <details class="ao-card mt-16"><summary><strong>Upload a new edition (CSV)</strong></summary>
      <form class="ao-row wrap mt-8" style="align-items:flex-end" (ngSubmit)="uploadFile()">
        <div class="ao-field"><label for="fl">CSV file (up to 10 MB)</label><input id="fl" type="file" accept=".csv,text/csv" class="ao-input" (change)="pick($event)" /></div>
        <button class="ao-btn sm" type="submit" [disabled]="busy() || !file">Check and stage</button>
      </form>
      <p class="small muted mb-0">Columns as in CVL's file: id, district, district_code (state code), pincode, state. Every row is checked (6-digit PIN code, no
        duplicates); nothing changes until a second admin applies it.</p>
    </details>
  }

  @if (history().length) {
    <h2 class="h mt-16" style="font-size:1rem">Files</h2>
    <div class="table-wrap" tabindex="0" role="region" aria-label="District master files">
      <table class="ao-table small"><thead><tr><th scope="col">File</th><th scope="col">Status</th><th scope="col">Rows</th><th scope="col">Differences</th><th scope="col">Uploaded</th><th scope="col">Decided</th></tr></thead>
        <tbody>@for (u of history(); track u.id) {
          <tr><td>{{ u.source === 'BUNDLED' ? 'Bundled CVL file' : u.fileName }}<br /><span class="mono muted">{{ u.sha256.slice(0, 12) }}</span></td>
            <td><span [class]="'chip ' + (u.status === 'APPLIED' ? 'success' : u.status === 'STAGED' ? 'warning' : u.status === 'REJECTED' ? 'error' : 'outline')">{{ u.status | titlecase }}</span></td>
            <td>{{ u.rows | number }}</td><td>@if (u.source === 'UPLOAD') { +{{ u.added }} −{{ u.removed }} ~{{ u.changed }} }</td>
            <td>{{ u.uploadedBy }}<br />{{ u.uploadedAt | inDateTime }}</td>
            <td>@if (u.decidedAt) { {{ u.decidedBy }}<br />{{ u.decidedAt | inDateTime }} } @if (u.note) { <br /><span class="muted">{{ u.note }}</span> }</td></tr>
        }</tbody></table>
    </div>
  }`,
})
export class KraDistrictsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly sum = signal<Summary | null>(null);
  readonly page = signal<DistrictPage | null>(null);
  readonly history = signal<Upload[]>([]);
  readonly busy = signal(false);
  q = '';
  state = '';
  rejectNote = '';
  file: File | null = null;

  canManage(): boolean { return this.session.hasPermission('CODE_MASTER_MANAGE'); }

  ngOnInit(): void { this.load(); this.search(0); }

  load(): void {
    this.api.get<Summary>('/admin/kra-districts/summary').subscribe({ next: s => this.sum.set(s), error: e => this.toast.error(apiError(e).message) });
    this.api.get<Upload[]>('/admin/kra-districts/uploads').subscribe({ next: h => this.history.set(h), error: e => this.toast.error(apiError(e).message) });
  }

  search(p: number): void {
    const params: Record<string, string | number> = { page: Math.max(0, p), size: 50 };
    if (this.q.trim()) params['q'] = this.q.trim();
    if (this.state.trim()) params['state'] = this.state.trim();
    this.api.get<DistrictPage>('/admin/kra-districts', params).subscribe({ next: x => this.page.set(x), error: e => this.toast.error(apiError(e).message) });
  }

  pick(ev: Event): void { this.file = (ev.target as HTMLInputElement).files?.[0] ?? null; }

  uploadFile(): void {
    if (!this.file) return;
    const form = new FormData();
    form.append('file', this.file);
    this.busy.set(true);
    this.api.upload<Upload>('/admin/kra-districts/uploads', form).subscribe({
      next: ev => {
        if (ev.type === HttpEventType.Response) {
          this.busy.set(false);
          const u = ev.body!;
          this.toast.show(`Staged: ${u.rows} PIN codes (+${u.added} −${u.removed} ~${u.changed}). A second admin applies it.`);
          this.file = null;
          this.load();
        }
      },
      error: e => {
        this.busy.set(false);
        const err = apiError(e) as { message: string; details?: { problems?: string[] } };
        this.toast.error(err.details?.problems?.length ? `${err.message} (${err.details.problems.length} problem(s): ${err.details.problems.slice(1, 3).join('; ')})` : err.message);
      },
    });
  }

  apply(p: Upload): void { this.decide(`/admin/kra-districts/uploads/${p.id}/apply`, {}, 'District master replaced'); }

  reject(p: Upload): void { this.decide(`/admin/kra-districts/uploads/${p.id}/reject`, { note: this.rejectNote.trim() }, 'File rejected'); }

  private decide(url: string, body: object, ok: string): void {
    this.busy.set(true);
    this.api.post<Upload>(url, body).subscribe({
      next: () => { this.busy.set(false); this.rejectNote = ''; this.toast.show(ok); this.load(); this.search(0); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }
}
