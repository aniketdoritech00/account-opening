import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, apiError } from '../core/api.service';
import { IndianDateTimePipe, ToastService } from '../core/ui';

interface Found { appNo: string; applicationId: string; status: string; clientType: string; currentStep: string; createdAt?: string; role?: string;
  rows: Record<string, number>; files: number; }
interface Purged { appNo: string; rows: number; files: number; clientIdsReleased: number; clientIdsVoided: number; }

/** Developer tools (dev / test servers only): delete a test application completely to repeat the journey. */
@Component({
  selector: 'ao-dev-tools',
  imports: [FormsModule, IndianDateTimePipe],
  template: `
  <h1 class="mb-0">Developer tools</h1>
  @if (enabled() === false) {
    <div class="ao-alert info mt-8"><span class="icon">i</span>Developer tools are switched off on this server (only dev / test servers have them).</div>
  } @else {
    <div class="ao-alert warning mt-8"><span class="icon" aria-hidden="true">!</span>
      <span>Deletes a test application <strong>completely and permanently</strong>: every record, every uploaded or generated file, the mobile / email
        claims, so the same mobile, email and PAN can go through the journey again. There is no undo. Only on this test server.</span></div>
    <form class="ao-row wrap mt-16" style="align-items:flex-end" (ngSubmit)="search()">
      <div class="ao-field"><label for="m">Mobile number</label><input id="m" class="ao-input" name="m" [(ngModel)]="mobile" inputmode="numeric" maxlength="13" /></div>
      <div class="ao-field"><label for="a">or application number</label><input id="a" class="ao-input mono" name="a" [(ngModel)]="appNo" placeholder="AO-…" /></div>
      <button class="ao-btn sm" type="submit" [disabled]="busy()">Find</button>
    </form>
    @if (found(); as list) {
      @for (f of list; track f.appNo) {
        <section class="ao-card ao-stack tight mt-16">
          <h2 class="h mb-0 mono">{{ f.appNo }}</h2>
          <p class="small mb-0">{{ f.clientType }} · {{ f.status }} · step {{ f.currentStep }} · created {{ f.createdAt | inDateTime }}@if (f.role) { · this mobile is the {{ f.role.toLowerCase() }} }</p>
          <p class="small muted mb-0">Will delete {{ total(f) }} records in {{ tables(f).length }} tables and {{ f.files }} stored file(s):
            {{ tables(f).join(', ') }}</p>
          <div class="ao-row wrap" style="align-items:flex-end">
            <div class="ao-field"><label [for]="'c' + f.appNo">Type {{ f.appNo }} to confirm</label>
              <input [id]="'c' + f.appNo" class="ao-input mono" [name]="'c' + f.appNo" [(ngModel)]="confirm[f.appNo]" autocomplete="off" /></div>
            <button class="ao-btn sm danger" type="button" (click)="purge(f)" [disabled]="busy() || (confirm[f.appNo] || '').trim().toUpperCase() !== f.appNo">Delete permanently</button>
          </div>
        </section>
      } @empty { <p class="muted mt-16">No application found.</p> }
    }
  }`,
})
export class DevToolsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  readonly enabled = signal<boolean | null>(null);
  readonly found = signal<Found[] | null>(null);
  readonly busy = signal(false);
  mobile = '';
  appNo = '';
  confirm: Record<string, string> = {};

  ngOnInit(): void {
    this.api.get<{ purgeEnabled: boolean }>('/admin/dev/status').subscribe({ next: s => this.enabled.set(s.purgeEnabled), error: () => this.enabled.set(false) });
  }

  tables(f: Found): string[] { return Object.keys(f.rows); }
  total(f: Found): number { return Object.values(f.rows).reduce((a, b) => a + b, 0); }

  search(): void {
    const p: Record<string, string> = {};
    if (this.mobile.trim()) p['mobile'] = this.mobile.trim();
    if (this.appNo.trim()) p['appNo'] = this.appNo.trim();
    if (!Object.keys(p).length) { this.toast.error('Give a mobile number or an application number'); return; }
    this.busy.set(true);
    this.api.get<Found[]>('/admin/dev/applications', p).subscribe({
      next: f => { this.busy.set(false); this.found.set(f); this.confirm = {}; },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  purge(f: Found): void {
    this.busy.set(true);
    this.api.post<Purged>('/admin/dev/applications/purge', { appNo: f.appNo, confirm: this.confirm[f.appNo] }).subscribe({
      next: r => {
        this.busy.set(false);
        this.toast.show(`${r.appNo} deleted: ${r.rows} records, ${r.files} files`);
        this.search();
      },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }
}
