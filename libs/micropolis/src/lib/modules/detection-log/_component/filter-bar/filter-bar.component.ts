import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';
import { DETECTION_SORTS } from '../../core/models/detection.model';

export interface PopupRequest {
  kind: 'time' | 'cams' | 'colors' | 'tune';
  rect: DOMRect;
  target?: string;
}

@Component({
  selector: 'lib-dl-filter-bar',
  standalone: false,
  templateUrl: './filter-bar.component.html',
  styleUrls: ['./filter-bar.component.scss'],
})
export class FilterBarComponent extends BaseTableDetectionLogComponent {
  @Output() popupRequest = new EventEmitter<PopupRequest>();
  @Output() back = new EventEmitter<void>();
  q = '';

  constructor(injector: Injector) {
    super(injector);
    this.q = this.detectionLogService.detectionFilter.q; // survive re-entry
  }

  get timeLabel(): string {
    const r = this.detectionLogService.detectionFilter.range;
    const k =
      (
        {
          today: 'TODAY',
          yesterday: 'YESTERDAY',
          '7d': 'LAST_7D',
          '30d': 'LAST_30D',
          all: 'ALL_TIME',
          custom: 'CUSTOM',
        } as any
      )[r] || 'TODAY';
    return this.getWordTranslate('DETECTION_LOG.TIME_RANGE.' + k);
  }

  get camsLabel(): string {
    const n = this.detectionLogService.detectionFilter.cams.length;
    return n
      ? this.getWordTranslate('DETECTION_LOG.N_CAMERAS')
          .split('{{n}}')
          .join(String(n))
      : this.getWordTranslate('COMMON.ALL_CAMERAS');
  }

  get sortLabel(): string {
    const s = this.detectionLogService.detectionFilter.sort;
    const entry = DETECTION_SORTS.find(([k]) => k === s) || DETECTION_SORTS[0];
    return this.getWordTranslate('DETECTION_LOG.SORT_LBL.' + entry[1]);
  }

  /** pill highlighted (like Live) whenever a non-default sort is active */
  get sortActive(): boolean {
    return this.detectionLogService.detectionFilter.sort !== 'newest';
  }

  /** pill-cycle through the four sorts — patchFilter resets paging + refetches */
  cycleSort() {
    const cur = this.detectionLogService.detectionFilter.sort;
    const i = DETECTION_SORTS.findIndex(([k]) => k === cur);
    const next = DETECTION_SORTS[(i + 1) % DETECTION_SORTS.length][0];
    this.detectionLogService.patchFilter({ sort: next });
  }

  runSearch() {
    this.detectionLogService.patchFilter({ q: this.q.trim() });
  }
  clearSearch() {
    this.q = '';
    this.detectionLogService.patchFilter({ q: '' });
  }
  toggleLive() {
    this.detectionLogService.setLiveMode(!this.detectionLogService.liveMode);
  }

  openPopup(kind: PopupRequest['kind'], ev: MouseEvent) {
    this.popupRequest.emit({
      kind,
      rect: (ev.currentTarget as HTMLElement).getBoundingClientRect(),
    });
  }
}
