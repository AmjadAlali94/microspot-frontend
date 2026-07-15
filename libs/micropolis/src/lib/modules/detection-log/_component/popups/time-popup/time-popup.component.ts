import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../../core/base/base-table-detection-log.component';
import { DetectionRangeKey } from '../../../core/models/detection.model';

@Component({
  selector: 'lib-dl-time-popup',
  standalone: false,
  templateUrl: './time-popup.component.html',
  styleUrls: ['./time-popup.component.scss'],
})
export class TimePopupComponent extends BaseTableDetectionLogComponent {
  @Output() closed = new EventEmitter<void>();
  // c[0] is the range value (kept); c[1] is a translate key (rendered via | translate).
  readonly chips: [DetectionRangeKey, string][] = [
    ['today', 'DETECTION_LOG.TIME_RANGE.TODAY'],
    ['yesterday', 'DETECTION_LOG.TIME_RANGE.YESTERDAY'],
    ['7d', 'DETECTION_LOG.TIME_RANGE.LAST_7D'],
    ['30d', 'DETECTION_LOG.TIME_RANGE.LAST_30D'],
    ['all', 'DETECTION_LOG.TIME_RANGE.ALL_TIME'],
  ];
  fromLocal = '';
  toLocal = '';

  constructor(injector: Injector) {
    super(injector);
    // D3 fix (approved at the gate): pre-fill the custom inputs from state —
    // the legacy screen always reopened them empty.
    const f = this.detectionLogService.detectionFilter;
    this.fromLocal = this.toLocalInput(f.from);
    this.toLocal = this.toLocalInput(f.to);
  }

  get range() {
    return this.detectionLogService.detectionFilter.range;
  }

  pick(k: DetectionRangeKey) {
    this.detectionLogService.patchFilter({ range: k });
  }

  applyCustom() {
    this.detectionLogService.patchFilter({
      range: 'custom',
      from: this.fromLocal ? new Date(this.fromLocal).getTime() / 1000 : null,
      to: this.toLocal ? new Date(this.toLocal).getTime() / 1000 : null,
    });
    this.closed.emit();
  }

  private toLocalInput(epoch: number | null): string {
    if (!epoch) return '';
    const d = new Date(epoch * 1000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(
      d.getHours()
    )}:${p(d.getMinutes())}`;
  }
}
