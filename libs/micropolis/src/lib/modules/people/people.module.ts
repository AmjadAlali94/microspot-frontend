import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModuleModule } from '../shared-module/shared-module.module';
import { PeopleRoutingModule } from './people-routing.module';
import { BaseTablePeopleComponent } from './core/base/base-table-people.component';
import { PeopleComponent } from './_component/people/people.component';
import { HubTabsComponent } from './_component/hub-tabs/hub-tabs.component';
import { KnownToolbarComponent } from './_component/known-toolbar/known-toolbar.component';
import { KnownTableComponent } from './_component/known-table/known-table.component';
import { KnownDetailComponent } from './_component/known-detail/known-detail.component';
import { UploadModalComponent } from './_component/upload-modal/upload-modal.component';
import { TrainReviewModalComponent } from './_component/train-review-modal/train-review-modal.component';
import { DetectedToolbarComponent } from './_component/detected-toolbar/detected-toolbar.component';
import { MergeReviewComponent } from './_component/merge-review/merge-review.component';
import { DetectedTableComponent } from './_component/detected-table/detected-table.component';
import { DetectedDetailComponent } from './_component/detected-detail/detected-detail.component';
import { NameModalComponent } from './_component/name-modal/name-modal.component';

@NgModule({
  declarations: [
    BaseTablePeopleComponent,
    PeopleComponent,
    HubTabsComponent,
    KnownToolbarComponent,
    KnownTableComponent,
    KnownDetailComponent,
    UploadModalComponent,
    TrainReviewModalComponent,
    DetectedToolbarComponent,
    MergeReviewComponent,
    DetectedTableComponent,
    DetectedDetailComponent,
    NameModalComponent,
  ],
  imports: [
    CommonModule, TranslateModule,
    ReactiveFormsModule, FormsModule,
    SharedModuleModule, PeopleRoutingModule,
  ],
  providers: [],
})
export class PeopleModule {}
