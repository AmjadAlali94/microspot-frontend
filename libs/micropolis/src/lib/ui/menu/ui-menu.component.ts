import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Input,
} from '@angular/core';

/**
 * Menu — shared icon-trigger popover (standard near-solid surface). The
 * caller projects arbitrary content (checkbox filters, actions…); used for
 * the per-column extra filters (Amjad 2026-07-16: put them in a dropdown that opens on click).
 */
@Component({
  selector: 'lib-ui-menu',
  standalone: false,
  templateUrl: './ui-menu.component.html',
  styleUrls: ['./ui-menu.component.scss'],
})
export class UiMenuComponent {
  /** Tabler icon on the trigger button */
  @Input() icon = 'ti-adjustments-horizontal';
  /** highlights the trigger when the projected filters are active */
  @Input() active = false;
  /** sm = the compact table-filter sizing */
  @Input() size: 'md' | 'sm' = 'md';

  open = false;

  constructor(
    private host: ElementRef<HTMLElement>,
    private cdRef: ChangeDetectorRef
  ) {}

  toggle(ev: Event): void {
    ev.stopPropagation();
    this.open = !this.open;
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: Event): void {
    if (!this.open) return;
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.open = false;
    this.cdRef.detectChanges();
  }
}
