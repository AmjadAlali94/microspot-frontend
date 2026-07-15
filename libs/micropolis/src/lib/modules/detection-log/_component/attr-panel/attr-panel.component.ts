import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';
import { VEHICLE_TYPES } from '../../core/models/detection.model';
import { engineColorHex } from '../../../../config/engine-constants';
import { PopupRequest } from '../filter-bar/filter-bar.component';

@Component({
  selector: 'lib-dl-attr-panel',
  standalone: false,
  templateUrl: './attr-panel.component.html',
  styleUrls: ['./attr-panel.component.scss'],
})
export class AttrPanelComponent extends BaseTableDetectionLogComponent {
  @Output() popupRequest = new EventEmitter<PopupRequest>();
  readonly vtypes = VEHICLE_TYPES;
  readonly hex = engineColorHex;

  constructor(injector: Injector) {
    super(injector);
  }

  get f() { return this.detectionLogService.detectionFilter; }

  dots(colors: string[]): string[] { return (colors || []).slice(0, 4); }

  openColors(target: 'upper' | 'lower' | 'vcolors', ev: MouseEvent) {
    this.popupRequest.emit({ kind: 'colors', target, rect: (ev.currentTarget as HTMLElement).getBoundingClientRect() });
  }

  toggleVtype(name: string) {
    const vt = name.toLowerCase();
    const cur = this.f.vtypes;
    this.detectionLogService.patchFilter({
      vtypes: cur.includes(vt) ? cur.filter((x) => x !== vt) : [...cur, vt],
    });
  }
}
