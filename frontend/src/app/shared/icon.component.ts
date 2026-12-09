import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** One 2px-stroke line-icon set used instead of emoji. Always decorative: meaning is carried by the text next to it. */
const PATHS: Record<string, string> = {
  check: 'M5 12l5 5L20 7', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', help: 'M12 18h.01M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4',
  info: 'M12 21a9 9 0 110-18 9 9 0 010 18zM12 11v5M12 8h.01', alert: 'M12 3l9.5 17h-19zM12 10v4M12 17h.01',
  phone: 'M8 2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2',
  mail: 'M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1zM3 7l9 6 9-6',
  id: 'M3 5h18v14H3zM7 10h4M7 14h6M15 9h3v4h-3z', bank: 'M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0', building: 'M4 21V5l8-3v19M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2',
  doc: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7', camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z',
  sign: 'M3 17c3 0 4-8 7-8s1 8 4 8 3-4 7-4M3 21h18', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  clock: 'M12 7v5l3 2M12 21a9 9 0 110-18 9 9 0 010 18z', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', chart: 'M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2 20a7 7 0 0114 0M16 4a3.5 3.5 0 010 7M18 20a7 7 0 00-3-5.7',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.5-7 10-7 10z', search: 'M11 18a7 7 0 110-14 7 7 0 010 14zM21 21l-5-5',
  x: 'M6 6l12 12M18 6L6 18', home: 'M3 11l9-7 9 7v9H3z', refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7', download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', plus: 'M12 5v14M5 12h14', arrowR: 'M5 12h14M13 6l6 6-6 6', arrowL: 'M19 12H5M11 6l-6 6 6 6',
  pdf: 'M6 3h9l4 4v14H6zM14 3v5h5M8 14h2a1.5 1.5 0 010 3H8v-5M13 12v5M13 12h2.5M13 14.5h2',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  board: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-1-3-2 .2-1.3-1.3L17 5l-3-1-1 2h-2L10 4 7 5l.2 2L6 8.3 4 8l-1 3 2 1v0l-2 1 1 3 2-.2L7.3 17 7 19l3 1 1-2h2l1 2 3-1-.2-2 1.3-1.3 2 .3 1-3z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
};

@Component({
  selector: 'ao-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg class="ao-ic" [attr.width]="size" [attr.height]="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path [attr.d]="d" /></svg>`,
  styles: [`:host { display: inline-flex; flex: none; line-height: 0; }`],
})
export class IconComponent {
  @Input() size = 20;
  d = PATHS['info'];
  @Input() set name(n: string) {
    this.d = PATHS[n] ?? PATHS['info'];
  }
}
