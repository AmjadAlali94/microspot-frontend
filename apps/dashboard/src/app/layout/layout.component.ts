import { Component, Injector } from '@angular/core';
import { BaseComponent } from '../../../../../libs/micropolis/src/lib/base/base.component';

@Component({
  selector: 'app-layout',
  standalone: false,
  templateUrl: './layout.component.html',
  styleUrls: ['./layout.component.scss'],
})
export class LayoutComponent extends BaseComponent {
  constructor(injector: Injector) {
    super(injector);
  }
}
