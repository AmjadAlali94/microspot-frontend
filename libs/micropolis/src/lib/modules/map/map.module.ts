import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModuleModule } from '../shared-module/shared-module.module';
import { MapRoutingModule } from './map-routing.module';
import { CameraDrawerModule } from '../camera-wizard/camera-drawer.module';
import { FloorViewOverlayComponent } from './_component/floor-view-overlay/floor-view-overlay.component';
import { ViewerIntelPanelComponent } from './_component/viewer-intel-panel/viewer-intel-panel.component';
import { StreamTestModalComponent } from './_component/stream-test-modal/stream-test-modal.component';
import { PlanEditor2dComponent } from './_component/plan-editor-2d/plan-editor-2d.component';
import { BaseMapComponent } from './core/base/base-map.component';
import { MapShellComponent } from './_component/map-shell/map-shell.component';
import { MapHudComponent } from './_component/map-hud/map-hud.component';
import { EngineBannerComponent } from './_component/engine-banner/engine-banner.component';
import { CamerasDrawerComponent } from './_component/cameras-drawer/cameras-drawer.component';
import { CameraTreeComponent } from './_component/camera-tree/camera-tree.component';
import { GroupByMenuComponent } from './_component/group-by-menu/group-by-menu.component';
import { DrawerSearchResultsComponent } from './_component/drawer-search-results/drawer-search-results.component';
import { PlanEditorComponent } from './_component/plan-editor/plan-editor.component';
import { DrawerBuildingModeComponent } from './_component/drawer-building-mode/drawer-building-mode.component';
import { BuildingPanelComponent } from './_component/building-panel/building-panel.component';

@NgModule({
  declarations: [
    BaseMapComponent,
    MapShellComponent,
    MapHudComponent,
    EngineBannerComponent,
    CamerasDrawerComponent,
    CameraTreeComponent,
    GroupByMenuComponent,
    DrawerSearchResultsComponent,
    PlanEditorComponent,
    DrawerBuildingModeComponent,
    BuildingPanelComponent,
    FloorViewOverlayComponent,
    ViewerIntelPanelComponent,
    StreamTestModalComponent,
    PlanEditor2dComponent,
  ],
  imports: [
    CommonModule,
    CameraDrawerModule,
    TranslateModule,
    ReactiveFormsModule,
    FormsModule,
    SharedModuleModule,
    MapRoutingModule,
  ],
})
export class MapModule {}
