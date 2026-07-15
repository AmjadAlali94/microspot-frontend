import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { CameraDrawerComponent } from './_component/camera-drawer/camera-drawer.component';

// Routing-free host module for THE camera drawer (the 3-step wizard panel)
// so the plan editor can reuse it as its camera prompt (decision G4) without
// dragging the wizard's forChild routes into the map's lazy scope.
@NgModule({
  declarations: [CameraDrawerComponent],
  imports: [CommonModule, FormsModule, TranslateModule],
  exports: [CameraDrawerComponent],
})
export class CameraDrawerModule {}
