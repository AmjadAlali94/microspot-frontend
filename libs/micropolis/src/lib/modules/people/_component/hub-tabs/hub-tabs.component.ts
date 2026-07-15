import { Component, EventEmitter, Injector, Input, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';

@Component({
  selector: 'lib-ppl-hub-tabs',
  standalone: false,
  templateUrl: './hub-tabs.component.html',
  styleUrls: ['./hub-tabs.component.scss'],
})
export class HubTabsComponent extends BaseTablePeopleComponent {
  @Input() tab: 'known' | 'detected' = 'known';
  @Output() tabChange = new EventEmitter<'known' | 'detected'>();

  constructor(injector: Injector) {
    super(injector);
  }

  get knownCount() { return this.datasetService.items.length; }
  get detectedCount() { return this.identitiesService.items.length; }
}
