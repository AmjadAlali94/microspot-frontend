import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { DashboardRoutingModule } from './dashboard-routing.module';
import { DashboardShellComponent } from './_component/dashboard-shell/dashboard-shell.component';
import { DashCamerasComponent } from './_component/dash-cameras/dash-cameras.component';
import { DashFakeCamerasComponent } from './_component/dash-fake-cameras/dash-fake-cameras.component';
import { DashTableComponent } from './_component/dash-table/dash-table.component';
import { UiModule } from '../../ui/ui.module';

@NgModule({
  declarations: [
    DashboardShellComponent,
    DashCamerasComponent,
    DashFakeCamerasComponent,
    DashTableComponent,
  ],
  imports: [CommonModule, TranslateModule, DashboardRoutingModule, UiModule],
  providers: [],
})
export class DashboardModule {}
