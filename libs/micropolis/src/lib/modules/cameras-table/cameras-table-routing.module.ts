import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CamerasTableComponent } from './_component/cameras-table/cameras-table.component';

const routes: Routes = [{ path: '', component: CamerasTableComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CamerasTableRoutingModule {}
