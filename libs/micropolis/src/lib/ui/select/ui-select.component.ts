import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';

export interface UiSelectOption {
  value: string;
  label: string;
}

/**
 * Select — shared dropdown (Amjad 2026-07-16: native <select> popups can't be
 * styled, so every list looked different; this is the ONE component screens
 * derive from). Token-driven trigger + custom glass popover; long lists get a
 * type-to-filter box. The popover is position:fixed so it escapes scroll
 * containers (the table wrap clips absolute children).
 */
@Component({
  selector: 'lib-ui-select',
  standalone: false,
  templateUrl: './ui-select.component.html',
  styleUrls: ['./ui-select.component.scss'],
})
export class UiSelectComponent {
  @Input() options: UiSelectOption[] = [];
  @Input() value = '';
  @Input() placeholder = '';
  /** sm = the compact table-filter sizing */
  @Input() size: 'md' | 'sm' = 'md';
  /** read-only trigger (e.g. the record modal's locked Area field) */
  @Input() disabled = false;
  /** popover direction — 'up' for triggers near the bottom edge */
  @Input() drop: 'down' | 'up' = 'down';
  @Output() valueChange = new EventEmitter<string>();

  open = false;
  query = '';

  constructor(
    private host: ElementRef<HTMLElement>,
    private cdRef: ChangeDetectorRef
  ) {}

  get selectedLabel(): string {
    const o = this.options.find((x) => x.value === this.value);
    return o ? o.label : this.placeholder;
  }

  /** long lists get an inline filter box */
  get searchable(): boolean {
    return this.options.length > 12;
  }

  get filtered(): UiSelectOption[] {
    const q = this.query.trim().toLowerCase();
    return q
      ? this.options.filter((o) => o.label.toLowerCase().includes(q))
      : this.options;
  }

  toggle(ev: Event): void {
    ev.stopPropagation();
    if (this.disabled) return;
    this.open = !this.open;
    this.query = '';
  }

  pick(o: UiSelectOption, ev: Event): void {
    ev.stopPropagation();
    this.open = false;
    if (o.value !== this.value) {
      this.value = o.value;
      this.valueChange.emit(o.value);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: Event): void {
    if (!this.open) return;
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.open = false;
    this.cdRef.detectChanges();
  }
}
