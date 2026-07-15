import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../../core/base/base-table-detection-log.component';

@Component({
  selector: 'lib-dl-cams-popup',
  standalone: false,
  templateUrl: './cams-popup.component.html',
  styleUrls: ['./cams-popup.component.scss'],
})
export class CamsPopupComponent extends BaseTableDetectionLogComponent {
  @Output() closed = new EventEmitter<void>();

  constructor(injector: Injector) {
    super(injector);
  }

  get cams() { return this.detectionLogService.cameras; }
  get selected() { return this.detectionLogService.detectionFilter.cams; }

  toggle(cid: string) {
    const cur = this.selected;
    this.detectionLogService.patchFilter({
      cams: cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid],
    });
  }

  clear() { this.detectionLogService.patchFilter({ cams: [] }); }
}
