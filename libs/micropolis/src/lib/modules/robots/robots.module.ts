import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { RobotsRoutingModule } from './robots-routing.module';
import { RobotsComponent } from './_component/robots/robots.component';

@NgModule({
  declarations: [RobotsComponent],
  imports: [CommonModule, TranslateModule, RobotsRoutingModule],
})
export class RobotsModule {}
