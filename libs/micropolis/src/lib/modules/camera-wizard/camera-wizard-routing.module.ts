import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CameraWizardComponent } from './_component/camera-wizard/camera-wizard.component';

const routes: Routes = [{ path: '', component: CameraWizardComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CameraWizardRoutingModule {}
