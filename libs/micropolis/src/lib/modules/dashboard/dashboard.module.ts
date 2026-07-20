import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { DashboardRoutingModule } from './dashboard-routing.module';
import { DashboardShellComponent } from './_component/dashboard-shell/dashboard-shell.component';
import { DashCamerasComponent } from './_component/dash-cameras/dash-cameras.component';
import { DashFakeCamerasComponent } from './_component/dash-fake-cameras/dash-fake-cameras.component';
import { DashTableComponent } from './_component/dash-table/dash-table.component';
import { DashAreasComponent } from './_component/dash-areas/dash-areas.component';
import { DashSaveReviewComponent } from './_component/dash-save-review/dash-save-review.component';
import { DashThemeTunerComponent } from './_component/dash-theme-tuner/dash-theme-tuner.component';
import { DashBuildingPreviewComponent } from './_component/dash-building-preview/dash-building-preview.component';
import { DashBuilding3dComponent } from './_component/dash-building3d/dash-building3d.component';
import { UiModule } from '../../ui/ui.module';

@NgModule({
  declarations: [
    DashboardShellComponent,
    DashCamerasComponent,
    DashFakeCamerasComponent,
    DashTableComponent,
    DashAreasComponent,
    DashSaveReviewComponent,
    DashThemeTunerComponent,
    DashBuildingPreviewComponent,
    DashBuilding3dComponent,
  ],
  imports: [CommonModule, TranslateModule, DashboardRoutingModule, UiModule],
  providers: [],
})
export class DashboardModule {}
