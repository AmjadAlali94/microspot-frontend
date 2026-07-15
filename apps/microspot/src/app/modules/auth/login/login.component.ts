import { Component, Injector } from '@angular/core';
import { BaseComponent } from '../../../../../../../libs/micropolis/src/lib/base/base.component';

@Component({
  selector: 'app-login',
  standalone: false,
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent extends BaseComponent {
  constructor(injector: Injector) {
    super(injector);
  }
}
