import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { LayoutComponent } from './layout.component';
import { Routing } from '../pages/routing';

@NgModule({
  declarations: [LayoutComponent],
  imports: [
    CommonModule,
    RouterModule.forChild([{ path: '', component: LayoutComponent, children: Routing }]),
  ],
})
export class LayoutModule {}
