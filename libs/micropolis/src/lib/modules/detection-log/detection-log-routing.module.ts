import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DetectionLogComponent } from './_component/detection-log/detection-log.component';

const routes: Routes = [{ path: '', component: DetectionLogComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class DetectionLogRoutingModule {}
