import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { CameraWizardRoutingModule } from './camera-wizard-routing.module';
import { CameraWizardComponent } from './_component/camera-wizard/camera-wizard.component';
import { ModePickComponent } from './_component/mode-pick/mode-pick.component';
import { LocationPickComponent } from './_component/location-pick/location-pick.component';
import { BuildingListComponent } from './_component/building-list/building-list.component';
import { CameraDrawerModule } from './camera-drawer.module';

@NgModule({
  declarations: [
    CameraWizardComponent,
    ModePickComponent,
    LocationPickComponent,
    BuildingListComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    CameraWizardRoutingModule,
    CameraDrawerModule,
  ],
})
export class CameraWizardModule {}
