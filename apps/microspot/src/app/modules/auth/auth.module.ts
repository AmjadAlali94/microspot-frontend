import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { LoginComponent } from './login/login.component';
import * as SLUGS from '../../../../../../libs/micropolis/src/lib/config/slugs';

@NgModule({
  declarations: [LoginComponent],
  imports: [
    CommonModule,
    RouterModule.forChild([
      { path: '', redirectTo: SLUGS.LOGIN, pathMatch: 'full' },
      { path: SLUGS.LOGIN, component: LoginComponent },
    ]),
  ],
})
export class AuthModule {}
