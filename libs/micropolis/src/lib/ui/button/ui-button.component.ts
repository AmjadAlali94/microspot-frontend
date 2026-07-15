import { Component, Input } from '@angular/core';

/**
 * Button — standard-architecture pilot.
 *
 * Encapsulated, token-driven presentational component that replaces the
 * legacy global `.dash-btn` / `.dash-btn.secondary` / `.dash-btn.danger`
 * families. The parent binds a native (click) on the host; the rendered
 * <button> lets the event bubble up.
 */
@Component({
  selector: 'lib-ui-button',
  standalone: false,
  templateUrl: './ui-button.component.html',
  styleUrls: ['./ui-button.component.scss'],
})
export class UiButtonComponent {
  /** emphasis — primary (brand), secondary (neutral), danger (destructive) */
  @Input() variant: 'primary' | 'secondary' | 'danger' = 'primary';
  /** optional Tabler icon class, e.g. 'ti-plus' */
  @Input() icon?: string;
  @Input() disabled = false;
}
