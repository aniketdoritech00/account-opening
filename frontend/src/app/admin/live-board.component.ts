import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription, debounceTime } from 'rxjs';
import { ApiService } from '../core/api.service';
import { BoardCard, LiveBoard } from '../core/models';
import { DurationPipe } from '../core/ui';
import { LiveFeed } from './admin-shell.component';

@Component({
    selector: 'ao-live-board',
    imports: [FormsModule, RouterLink, DurationPipe, DecimalPipe],
    template: `
    <div class="ao-row between">
      <div class="ao-row"><h1 class="mb-0">Live Board</h1>
        @if (feed.connected() && !paused()) { <span class="chip success">● Live</span> } @else if (paused()) { <span class="chip warning">❚❚ Paused</span> } @else { <span class="chip outline">Reconnecting…</span> }</div>
      <div class="ao-row">
        <label class="sr-only" for="q">Search applications</label>
        <input id="q" class="ao-input" style="min-height:40px;width:260px" placeholder="App no, PAN last 4, mobile last 4" [(ngModel)]="q" (keyup.enter)="search()" />
        <button class="ao-btn secondary sm" (click)="togglePause()">{{ paused() ? '▶ Resume feed' : '❚❚ Pause feed' }}</button>
      </div>
    </div>
    @if (board(); as b) {
      <section class="kpis mt-16" aria-label="Key figures">
        <div class="ao-card kpi"><span class="small muted">Started today</span><strong>{{ b.kpis.startedToday }}</strong></div>
        <div class="ao-card kpi"><span class="small muted">In progress</span><strong>{{ b.kpis.inProgress }}</strong></div>
        <div class="ao-card kpi"><span class="small muted">Submitted (e-Signed) today</span><strong>{{ b.kpis.submittedToday }}</strong><span class="small muted">{{ b.kpis.conversionPct }}% conversion</span></div>
        <div class="ao-card kpi" [class.bad]="b.kpis.stuckNow > 0"><span class="small muted">Stuck now (&gt; SLA)</span><strong>{{ b.kpis.stuckNow }}</strong><span class="small">{{ b.kpis.criticalNow }} at 2× SLA</span></div>
        <div class="ao-card kpi"><span class="small muted">Avg time to submit (7d)</span><strong>{{ b.kpis.avgCompletionSeconds | duration }}</strong></div>
      </section>
      <form class="ao-row mt-16 filters" (change)="load()" aria-label="Filters">
        <select class="ao-select" name="ct" [(ngModel)]="clientType" aria-label="Client type"><option value="">All client types</option><option value="IND">Individual</option><option value="NON_IND">Non-individual</option></select>
        <select class="ao-select" name="dp" [(ngModel)]="dp" aria-label="Depository"><option value="">NSDL + CDSL</option><option value="NSDL">NSDL</option><option value="CDSL">CDSL</option></select>
        <select class="ao-select" name="src" [(ngModel)]="source" aria-label="Source"><option value="">All sources</option><option>WEB</option><option>APP</option><option>RM</option><option>PARTNER</option></select>
        <select class="ao-select" name="rm" [(ngModel)]="rm" aria-label="RM"><option value="">All RMs</option>@for (r of b.rms; track r.id) { <option [value]="r.id">{{ r.name }}</option> }</select>
        <input type="date" class="ao-input" name="from" [(ngModel)]="from" aria-label="Created from" />
        <span class="ao-spacer"></span>
        <span class="small legend"><span class="chip success">✓ Within SLA</span> <span class="chip warning">◷ SLA crossed</span> <span class="chip error">▲ 2× SLA</span></span>
      </form>
      <div class="board mt-16" role="region" aria-label="Applications by step" tabindex="0">
        @for (col of b.columns; track col.stepCode) {
          <section class="col" [attr.aria-labelledby]="'col-' + col.stepCode">
            <header class="ao-row between"><h2 [id]="'col-' + col.stepCode">{{ col.title }}</h2>
              <span class="small muted">@if (col.slaSeconds) { SLA {{ col.slaSeconds / 60 | number }}m } <span class="count">{{ col.cards.length }}</span></span></header>
            <ul>
              @for (c of col.cards; track c.applicationId) {
                <li>
                  <a class="card" [class]="'card ' + c.slaState.toLowerCase()" [routerLink]="['/admin/applications', c.applicationId]">
                    <span class="sr-only">{{ c.appNo }}, {{ slaText(c) }}, </span>
                    <span class="ao-row between"><strong>{{ c.name }}</strong><span class="small muted mono">••{{ c.mobileLast4 }}</span></span>
                    <span class="ao-row" style="gap:4px">
                      <span class="chip" [class.dark]="c.clientType === 'NON_IND'">{{ c.clientType === 'NON_IND' ? 'NON-IND' : 'IND' }}</span>
                      @if (c.dpType) { <span class="chip brand">{{ c.dpType }}</span> }
                      @if (c.inactive) { <span class="chip outline">Inactive</span> }
                      @if (c.struggling) { <span class="chip error">Struggling</span> }
                      @if (c.helpRequested) { <span class="chip info">☎ Help</span> }
                    </span>
                    <span class="ao-row between small">
                      <span class="sla">{{ c.slaState === 'WITHIN' ? '✓' : c.slaState === 'CROSSED' ? '◷' : '▲' }} {{ c.onStepSeconds | duration }}
                        @if (c.slaState === 'CRITICAL') { · 2× SLA } @else if (c.slaState === 'CROSSED') { · over SLA }</span>
                      <span class="rm" [attr.title]="c.rmName || 'Unassigned'">{{ c.rmInitials || '+' }}</span>
                    </span>
                  </a>
                </li>
              } @empty { <li class="small muted empty">No one here</li> }
            </ul>
          </section>
        }
      </div>
    } @else { <div class="skeleton mt-16" style="height:300px"></div> }`,
    styles: [`
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .kpi { display: flex; flex-direction: column; gap: 2px; } .kpi strong { font-size: 1.625rem; }
    .kpi.bad { border-color: var(--ao-error); background: var(--ao-error-soft); } .kpi.bad strong { color: var(--ao-error-text); }
    .filters .ao-select, .filters .ao-input { width: auto; min-height: 40px; }
    .board { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 8px; align-items: flex-start; }
    .col { background: var(--ao-surface-2); border-radius: var(--ao-radius); padding: 10px; min-width: 240px; width: 240px; flex: none; }
    .col h2 { font-size: .875rem; margin: 0; } .count { background: var(--ao-surface); border-radius: 999px; padding: 0 8px; font-weight: 600; margin-left: 4px; }
    .col ul { list-style: none; padding: 0; margin: 8px 0 0; display: flex; flex-direction: column; gap: 8px; min-height: 60px; }
    .card { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 10px; background: var(--ao-surface); border: 2px solid var(--ao-success); text-decoration: none; color: var(--ao-ink); animation: pop .4s ease; }
    .card.crossed { border-color: var(--ao-warning); } .card.crossed .sla { color: var(--ao-warning-text); }
    .card.critical { border-color: var(--ao-error); } .card.critical .sla { color: var(--ao-error-text); font-weight: 600; }
    .card.within .sla { color: var(--ao-success-text); }
    .card:hover { box-shadow: var(--ao-shadow); }
    .rm { width: 26px; height: 26px; border-radius: 50%; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; font-weight: 700; font-size: .6875rem; }
    .empty { padding: 8px; }
    /* Movement only: fading would briefly drop text below WCAG contrast */
    @keyframes pop { from { transform: scale(.96); } to { transform: none; } }
  `]
})
export class LiveBoardComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly feed = inject(LiveFeed);
  readonly board = signal<LiveBoard | null>(null);
  readonly paused = signal(false);
  clientType = '';
  dp = '';
  source = '';
  rm = '';
  from = '';
  q = '';
  private sub?: Subscription;
  private tick?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.load();
    this.feed.start();
    this.sub = this.feed.events.pipe(debounceTime(800)).subscribe(e => { if (e.type !== 'ping' && !this.paused()) this.load(); });
    // Timers on cards keep moving between events
    this.tick = setInterval(() => { if (!this.paused()) this.board.update(b => b && { ...b, columns: b.columns.map(c => ({ ...c, cards: c.cards.map(x => ({ ...x, onStepSeconds: x.onStepSeconds + 5 })) })) }); }, 5000);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    clearInterval(this.tick);
  }

  load(): void {
    this.api.get<LiveBoard>('/admin/live-board', { clientType: this.clientType, dp: this.dp, source: this.source, rm: this.rm, from: this.from })
      .subscribe(b => this.board.set(b));
  }

  togglePause(): void {
    this.paused.update(p => !p);
    if (!this.paused()) this.load();
  }

  search(): void {
    this.router.navigate(['/admin/applications'], { queryParams: { q: this.q } });
  }

  slaText(c: BoardCard): string {
    return c.slaState === 'WITHIN' ? 'within SLA' : c.slaState === 'CROSSED' ? 'SLA crossed' : 'twice SLA';
  }
}
