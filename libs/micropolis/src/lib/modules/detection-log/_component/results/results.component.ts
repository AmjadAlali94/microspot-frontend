import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';
import { DetectionModel } from '../../core/models/detection.model';

@Component({
  selector: 'lib-dl-results',
  standalone: false,
  templateUrl: './results.component.html',
  styleUrls: ['./results.component.scss'],
})
export class ResultsComponent extends BaseTableDetectionLogComponent {
  @Output() open = new EventEmitter<DetectionModel>();

  constructor(injector: Injector) {
    super(injector);
  }

  get svc() { return this.detectionLogService; }

  get showLiveTag(): boolean {
    return this.svc.liveMode && (this.svc.paginator.start || 0) === 0;
  }

  camLabel(cid: string): string {
    const c = this.svc.cameras.find((x) => x.camera_id === cid);
    return c ? c.label : (cid || '—');
  }

  trackById(_: number, it: DetectionModel) { return it.appearance_id; }
}
