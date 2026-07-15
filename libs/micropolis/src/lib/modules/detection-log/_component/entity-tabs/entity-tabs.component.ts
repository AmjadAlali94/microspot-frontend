import { Component, Injector } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';

@Component({
  selector: 'lib-dl-entity-tabs',
  standalone: false,
  templateUrl: './entity-tabs.component.html',
  styleUrls: ['./entity-tabs.component.scss'],
})
export class EntityTabsComponent extends BaseTableDetectionLogComponent {
  constructor(injector: Injector) {
    super(injector);
  }

  get tab() { return this.detectionLogService.detectionFilter.type; }

  setTab(k: 'person' | 'vehicle') {
    // clicking the active tab clears it (legacy parity)
    this.detectionLogService.patchFilter({ type: this.tab === k ? '' : k });
  }
}
