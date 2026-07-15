// Global navigation module — EAGER by design: imported directly by the app's
// AppModule (never lazy-loaded) so the floating menu renders on every screen.
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { NavMenuComponent } from './_component/nav-menu/nav-menu.component';

@NgModule({
  declarations: [NavMenuComponent],
  imports: [CommonModule, TranslateModule],
  exports: [NavMenuComponent],
})
export class NavModule {}
