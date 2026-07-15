import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CamerasTableRoutingModule } from './cameras-table-routing.module';
import { CamerasTableComponent } from './_component/cameras-table/cameras-table.component';

@NgModule({
  declarations: [CamerasTableComponent],
  imports: [CommonModule, TranslateModule, CamerasTableRoutingModule],
  providers: [],
})
export class CamerasTableModule {}
