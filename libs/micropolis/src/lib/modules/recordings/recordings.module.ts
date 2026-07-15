import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModuleModule } from '../shared-module/shared-module.module';
import { RecordingsRoutingModule } from './recordings-routing.module';
import { BaseTableRecordingsComponent } from './core/base/base-table-recordings.component';
import { RecordingsComponent } from './_component/recordings/recordings.component';
import { RecToolbarComponent } from './_component/toolbar/rec-toolbar.component';
import { StorageStatsComponent } from './_component/storage-stats/storage-stats.component';
import { RecordingsTableComponent } from './_component/recordings-table/recordings-table.component';

@NgModule({
  declarations: [
    BaseTableRecordingsComponent,
    RecordingsComponent,
    RecToolbarComponent,
    StorageStatsComponent,
    RecordingsTableComponent,
  ],
  imports: [
    CommonModule, TranslateModule,
    ReactiveFormsModule, FormsModule,
    SharedModuleModule, RecordingsRoutingModule,
  ],
  providers: [],
})
export class RecordingsModule {}
