import { LiveAnnouncer } from '@angular/cdk/a11y';
import { Component, Injectable, Pipe, PipeTransform, effect, inject, signal } from '@angular/core';

export interface Toast { id: number; text: string; kind: 'info' | 'error'; action?: { label: string; run: () => void }; title?: string; }

/** Toasts are also announced to screen readers (polite for info, assertive for errors). */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private readonly announcer = inject(LiveAnnouncer);
  private next = 1;

  show(text: string, kind: 'info' | 'error' = 'info', action?: Toast['action'], ms = 6000, title?: string): void {
    const t: Toast = { id: this.next++, text, kind, action, title };
    this.toasts.update(list => [...list.slice(-2), t]);
    this.announcer.announce(title ? title + '. ' + text : text, kind === 'error' ? 'assertive' : 'polite');
    if (ms > 0) setTimeout(() => this.dismiss(t.id), ms);
  }

  error(text: string): void {
    this.show(text, 'error');
  }

  dismiss(id: number): void {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}

@Component({
  selector: 'ao-toasts',
  standalone: true,
  template: `
    <div class="toast-stack">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast" [class.error]="t.kind === 'error'" [class.rich]="!!t.title || !!t.action" role="status">
          <div class="toast-msg">
            @if (t.title) { <strong class="toast-title">{{ t.title }}</strong> }
            <span>{{ t.text }}</span>
          </div>
          @if (t.action) {
            <button type="button" class="ao-btn secondary sm toast-action" (click)="t.action.run(); toasts.dismiss(t.id)">{{ t.action.label }}</button>
          }
          <button type="button" class="ao-btn ghost sm toast-close" (click)="toasts.dismiss(t.id)" aria-label="Dismiss notification">✕</button>
        </div>
      }
    </div>`,
})
export class ToastsComponent {
  readonly toasts = inject(ToastService);
}

export type Theme = 'system' | 'light' | 'dark';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(read());

  constructor() {
    effect(() => {
      const t = this.theme();
      if (t === 'system') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', t);
      try { localStorage.setItem('ao.theme', t); } catch { /* storage unavailable */ }
    });
  }

  cycle(): void {
    const dark = this.theme() === 'dark' || (this.theme() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    this.theme.set(dark ? 'light' : 'dark');
  }
}

function read(): Theme {
  try {
    const v = localStorage.getItem('ao.theme');
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch { /* storage unavailable */ }
  return 'system';
}

const IST = 'Asia/Kolkata';

/** DD-MM-YYYY in IST. */
@Pipe({ name: 'inDate', standalone: true })
export class IndianDatePipe implements PipeTransform {
  transform(v?: string | null): string {
    if (!v) return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split('-');
      return `${d}-${m}-${y}`;
    }
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: IST, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(new Date(v));
    const g = (t: string) => p.find(x => x.type === t)?.value ?? '';
    return `${g('day')}-${g('month')}-${g('year')}`;
  }
}

/** DD-MM-YYYY, hh:mm AM/PM in IST. */
@Pipe({ name: 'inDateTime', standalone: true })
export class IndianDateTimePipe implements PipeTransform {
  transform(v?: string | null): string {
    if (!v) return '—';
    const d = new Date(v);
    const date = new IndianDatePipe().transform(v);
    const time = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
    return `${date}, ${time.toUpperCase()}`;
  }
}

/** 0 → 00:00, 462 → 07:42, 3700 → 1h 01m */
@Pipe({ name: 'duration', standalone: true })
export class DurationPipe implements PipeTransform {
  transform(sec?: number | null): string {
    if (sec === null || sec === undefined) return '—';
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
}

/** Indian grouping: 1250000 → ₹12,50,000 */
@Pipe({ name: 'inr', standalone: true })
export class InrPipe implements PipeTransform {
  transform(v?: number | string | null, decimals = 0): string {
    if (v === null || v === undefined || v === '') return '—';
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(Number(v));
  }
}

/** Human labels for enum codes: SALARIED → Salaried, 5L_10L → ₹5 L – 10 L */
@Pipe({ name: 'label', standalone: true })
export class LabelPipe implements PipeTransform {
  transform(v?: string | null): string {
    if (!v) return '—';
    const ranges: Record<string, string> = {
      BELOW_1L: 'Below ₹1 L', '1L_5L': '₹1 L – 5 L', '5L_10L': '₹5 L – 10 L', '10L_25L': '₹10 L – 25 L', '25L_1CR': '₹25 L – 1 Cr', ABOVE_1CR: 'Above ₹1 Cr',
      NON_IND: 'Non-individual', IND: 'Individual', PVT_LTD: 'Private Limited', PUBLIC_LTD: 'Public Limited', AUTH_SIGNATORY: 'Authorised signatory',
      UBO: 'Beneficial owner',
    };
    if (ranges[v]) return ranges[v];
    const s = v.replace(/_/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
