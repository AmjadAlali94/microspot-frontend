import { Component, Input } from '@angular/core';

/**
 * Status / label chip — standard-architecture pilot.
 *
 * A framework-standard presentational component: DEFAULT (Emulated)
 * encapsulation, its own external template + styles, driven purely by an
 * @Input and design tokens. Replaces the legacy global `.cell-tag` rules
 * that lived in the screen stylesheet under ViewEncapsulation.None.
 */
@Component({
  selector: 'lib-ui-chip',
  standalone: false,
  templateUrl: './ui-chip.component.html',
  styleUrls: ['./ui-chip.component.scss'],
})
export class UiChipComponent {
  /** colour family — neutral tag, edit-status tints, or a landmark flag */
  @Input() tone: 'neutral' | 'modified' | 'added' | 'landmark' = 'neutral';
}
