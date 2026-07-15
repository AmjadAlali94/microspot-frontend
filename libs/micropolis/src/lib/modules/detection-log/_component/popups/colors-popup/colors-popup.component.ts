import { Component, EventEmitter, Injector, Input, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../../core/base/base-table-detection-log.component';
import { ENGINE_COLORS } from '../../../../../config/engine-constants';

@Component({
  selector: 'lib-dl-colors-popup',
  standalone: false,
  templateUrl: './colors-popup.component.html',
  styleUrls: ['./colors-popup.component.scss'],
})
export class ColorsPopupComponent extends BaseTableDetectionLogComponent {
  /** which filter list this popup edits */
  @Input() target: 'upper' | 'lower' | 'vcolors' = 'upper';
  @Output() closed = new EventEmitter<void>();
  readonly colors = ENGINE_COLORS;

  constructor(injector: Injector) {
    super(injector);
  }

  get selected(): string[] { return this.detectionLogService.detectionFilter[this.target]; }

  toggle(name: string) {
    const cur = this.selected;
    this.detectionLogService.patchFilter({
      [this.target]: cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name],
    } as any);
  }

  clear() { this.detectionLogService.patchFilter({ [this.target]: [] } as any); }
}
