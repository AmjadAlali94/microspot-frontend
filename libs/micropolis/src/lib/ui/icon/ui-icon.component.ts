import { Component, Input } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { UI_ICONS } from './icons';

/**
 * Icon — the shared icon component (Amjad 2026-07-16). Renders a named
 * entry from the canonical registry (icons.ts) so one concept always uses
 * ONE design. Sized by font-size, coloured by currentColor.
 */
@Component({
  selector: 'lib-ui-icon',
  standalone: false,
  templateUrl: './ui-icon.component.html',
  styleUrls: ['./ui-icon.component.scss'],
})
export class UiIconComponent {
  ti: string | null = null;
  svg: SafeHtml | null = null;
  private iconName = '';

  constructor(private sanitizer: DomSanitizer) {}

  @Input()
  set name(v: string) {
    this.iconName = v;
    const def = UI_ICONS[v];
    this.ti = def?.ti || null;
    // registry markup is our own static strings — safe to trust
    this.svg = def?.svg
      ? this.sanitizer.bypassSecurityTrustHtml(def.svg)
      : null;
  }
  get name(): string {
    return this.iconName;
  }
}
