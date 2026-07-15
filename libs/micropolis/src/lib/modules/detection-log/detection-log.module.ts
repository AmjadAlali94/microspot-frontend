import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModuleModule } from '../shared-module/shared-module.module';
import { DetectionLogRoutingModule } from './detection-log-routing.module';
import { BaseTableDetectionLogComponent } from './core/base/base-table-detection-log.component';
import { DetectionLogComponent } from './_component/detection-log/detection-log.component';
import { FilterBarComponent } from './_component/filter-bar/filter-bar.component';
import { EntityTabsComponent } from './_component/entity-tabs/entity-tabs.component';
import { AttrPanelComponent } from './_component/attr-panel/attr-panel.component';
import { ActiveFiltersComponent } from './_component/active-filters/active-filters.component';
import { ResultsComponent } from './_component/results/results.component';
import { DetectionCardComponent } from './_component/detection-card/detection-card.component';
import { TimePopupComponent } from './_component/popups/time-popup/time-popup.component';
import { CamsPopupComponent } from './_component/popups/cams-popup/cams-popup.component';
import { ColorsPopupComponent } from './_component/popups/colors-popup/colors-popup.component';
import { TunePopupComponent } from './_component/popups/tune-popup/tune-popup.component';

@NgModule({
  declarations: [
    BaseTableDetectionLogComponent,
    DetectionLogComponent,
    FilterBarComponent,
    EntityTabsComponent,
    AttrPanelComponent,
    ActiveFiltersComponent,
    ResultsComponent,
    DetectionCardComponent,
    TimePopupComponent,
    CamsPopupComponent,
    ColorsPopupComponent,
    TunePopupComponent,
  ],
  imports: [
    CommonModule, TranslateModule,
    ReactiveFormsModule, FormsModule,
    SharedModuleModule, DetectionLogRoutingModule,
  ],
  providers: [],
})
export class DetectionLogModule {}
