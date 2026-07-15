import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiChipComponent } from './chip/ui-chip.component';
import { UiButtonComponent } from './button/ui-button.component';

/**
 * Shared, framework-standard presentational components (Emulated
 * encapsulation, token-driven). The foundation of the standard-architecture
 * migration: screens COMPOSE these instead of re-declaring global CSS in a
 * screen stylesheet. Grows one small component at a time (chip, button →
 * pagination, modal, empty-state, …).
 */
@NgModule({
  declarations: [UiChipComponent, UiButtonComponent],
  imports: [CommonModule],
  exports: [UiChipComponent, UiButtonComponent],
})
export class UiModule {}
