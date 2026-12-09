import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../core/i18n';
import { IconComponent } from '../shared/icon.component';
import { JourneyStore } from './journey.store';

/** "Back" in a step's action bar: opens the previous started step (the same route the review page's Edit links use).
 *  Renders nothing on the first screen. */
@Component({
  selector: 'ao-back',
  imports: [TranslatePipe, IconComponent],
  template: `@if (store.previous(); as p) {
    <button type="button" class="ao-btn secondary" (click)="store.goTo(p)"><ao-icon name="arrowL" [size]="18" />{{ 'common.back' | t }}</button>
  }`,
  styles: [`:host { display: contents; }`],
})
export class BackButtonComponent {
  readonly store = inject(JourneyStore);
}
