import { Component, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ToastsComponent } from './core/ui';
import { I18n } from './core/i18n';

@Component({
    selector: 'app-root',
    imports: [RouterOutlet, ToastsComponent],
    template: `
    <a class="skip-link" href="#main" (click)="skip($event)">{{ i18n.t('header.skip') }}</a>
    <router-outlet />
    <ao-toasts />
  `
})
export class AppComponent {
  readonly i18n = inject(I18n);

  constructor() {
    // Move focus to the main region after navigation so screen-reader users hear the new page
    inject(Router).events.pipe(filter(e => e instanceof NavigationEnd)).subscribe(() => {
      setTimeout(() => {
        const main = document.getElementById('main');
        const h1 = main?.querySelector('h1') as HTMLElement | null;
        (h1 ?? main)?.setAttribute('tabindex', '-1');
        (h1 ?? main)?.focus({ preventScroll: true });
      });
    });
  }

  skip(e: Event): void {
    e.preventDefault();
    const main = document.getElementById('main');
    main?.setAttribute('tabindex', '-1');
    main?.focus();
  }
}
