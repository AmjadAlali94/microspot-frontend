import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UiChipComponent } from './chip/ui-chip.component';
import { UiButtonComponent } from './button/ui-button.component';
import { UiSelectComponent } from './select/ui-select.component';
import { UiTreeCheckComponent } from './tree-check/ui-tree-check.component';
import { UiMenuComponent } from './menu/ui-menu.component';
import { UiIconComponent } from './icon/ui-icon.component';
import { UiFloatDirective } from './float/ui-float.directive';

/**
 * Shared, framework-standard presentational components (Emulated
 * encapsulation, token-driven). The foundation of the standard-architecture
 * migration: screens COMPOSE these instead of re-declaring global CSS in a
 * screen stylesheet. Grows one small component at a time (chip, button →
 * pagination, modal, empty-state, …).
 */
@NgModule({
  declarations: [
    UiChipComponent,
    UiButtonComponent,
    UiSelectComponent,
    UiTreeCheckComponent,
    UiMenuComponent,
    UiIconComponent,
    UiFloatDirective,
  ],
  imports: [CommonModule],
  exports: [
    UiChipComponent,
    UiButtonComponent,
    UiSelectComponent,
    UiTreeCheckComponent,
    UiMenuComponent,
    UiIconComponent,
    UiFloatDirective,
  ],
})
export class UiModule {}
