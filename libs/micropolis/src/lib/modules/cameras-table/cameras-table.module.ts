import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CamerasTableRoutingModule } from './cameras-table-routing.module';
import { CamerasTableComponent } from './_component/cameras-table/cameras-table.component';
import { UiModule } from '../../ui/ui.module';

@NgModule({
  declarations: [CamerasTableComponent],
  imports: [CommonModule, TranslateModule, CamerasTableRoutingModule, UiModule],
  providers: [],
})
export class CamerasTableModule {}
