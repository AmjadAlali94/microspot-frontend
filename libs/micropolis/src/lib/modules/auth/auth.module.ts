import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AuthRoutingModule } from './auth-routing.module';
import { BaseAuthComponent } from './core/base/base-auth.component';
import { BootLoginComponent } from './_component/boot-login/boot-login.component';

@NgModule({
  declarations: [BaseAuthComponent, BootLoginComponent],
  imports: [
    CommonModule,
    TranslateModule,
    ReactiveFormsModule,
    FormsModule,
    AuthRoutingModule,
  ],
  providers: [],
})
export class AuthModule {}
