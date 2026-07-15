import { Component, EventEmitter, Output } from '@angular/core';

/** Step 0 — environment tiles (legacy acp0). Disabled tiles alert "coming soon" (parity). */
@Component({
  selector: 'lib-acam-mode-pick',
  standalone: false,
  templateUrl: './mode-pick.component.html',
})
export class ModePickComponent {
  @Output() picked = new EventEmitter<'indoor' | 'roads'>();

  soon(label: string): void {
    alert(
      label +
        ' cameras are coming soon. For now, add cameras inside buildings (Indoor).'
    );
  }
}
