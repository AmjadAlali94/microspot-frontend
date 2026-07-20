// Float — portals an opened popover panel to <body> and fixes it to its
// anchor. WHY: Chromium never applies a backdrop-filter that sits inside an
// ancestor that itself has one (the glass card), so in-card popovers could
// not frost the rows behind them (Amjad 2026-07-16). At body level the
// panel's backdrop is the whole page — the blur finally works. Fixed
// positioning is safe here because <body> has no transformed ancestors
// (the old in-card fixed attempt broke on the table's transforms).
import {
  AfterViewInit,
  Directive,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnDestroy,
  Output,
} from '@angular/core';

@Directive({
  selector: '[libUiFloat]',
  standalone: false,
})
export class UiFloatDirective implements AfterViewInit, OnDestroy {
  /** the trigger element the panel anchors to */
  @Input('libUiFloat') anchor?: HTMLElement | null;
  /** open upward (triggers near the bottom edge) */
  @Input() floatUp = false;
  /** any outside scroll closes the panel (it is viewport-fixed) */
  @Output() floatClose = new EventEmitter<void>();

  /** original parent — the node is returned before Angular detaches it */
  private home: HTMLElement | null = null;

  private readonly onScroll = (ev: Event): void => {
    const t = ev.target as Node | null;
    if (t && this.el.nativeElement.contains(t)) return; // inner list scroll
    this.zone.run(() => this.floatClose.emit());
  };

  constructor(private el: ElementRef<HTMLElement>, private zone: NgZone) {}

  ngAfterViewInit(): void {
    const pop = this.el.nativeElement;
    const a = this.anchor;
    if (!a) return;
    this.home = pop.parentElement;
    document.body.appendChild(pop);
    const r = a.getBoundingClientRect();
    pop.style.position = 'fixed';
    pop.style.zIndex = '10050';
    pop.style.minWidth = r.width + 'px';
    pop.style.right = 'auto';
    pop.style.insetInlineStart = 'auto';
    const pw = pop.offsetWidth;
    const rtl = document.documentElement.getAttribute('dir') === 'rtl';
    let left = rtl ? r.right - pw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    pop.style.left = left + 'px';
    if (this.floatUp) {
      pop.style.bottom = window.innerHeight - r.top + 4 + 'px';
      pop.style.top = 'auto';
    } else {
      pop.style.top = r.bottom + 4 + 'px';
      pop.style.bottom = 'auto';
    }
    this.zone.runOutsideAngular(() => {
      document.addEventListener('scroll', this.onScroll, {
        capture: true,
        passive: true,
      });
    });
  }

  ngOnDestroy(): void {
    document.removeEventListener('scroll', this.onScroll, true);
    const pop = this.el.nativeElement;
    if (this.home && pop.parentElement === document.body)
      this.home.appendChild(pop);
  }
}
