import {
  Component,
  EventEmitter,
  Injector,
  OnInit,
  Output,
} from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../../core/base/base-table-detection-log.component';
import {
  TUNE_DEFAULTS,
  TUNE_SLIDERS,
  TuneSettingsModel,
  TuneSliderSpec,
} from '../../../core/models/tune-settings.model';

// Values are translate keys — rendered via | translate in the template.
const LABELS: Record<string, string> = {
  person_conf: 'DETECTION_LOG.TUNE_LBL.PERSON_CONF',
  face_thresh: 'DETECTION_LOG.TUNE_LBL.FACE_THRESH',
  face_hz: 'DETECTION_LOG.TUNE_LBL.FACE_HZ',
  face_det: 'DETECTION_LOG.TUNE_LBL.FACE_DET',
};

@Component({
  selector: 'lib-dl-tune-popup',
  standalone: false,
  templateUrl: './tune-popup.component.html',
  styleUrls: ['./tune-popup.component.scss'],
})
export class TunePopupComponent
  extends BaseTableDetectionLogComponent
  implements OnInit
{
  @Output() closed = new EventEmitter<void>();
  readonly sliders: TuneSliderSpec[] = TUNE_SLIDERS;
  readonly labels = LABELS;
  values: TuneSettingsModel = { ...TUNE_DEFAULTS };
  msg = '';

  constructor(injector: Injector) {
    super(injector);
  }

  override ngOnInit(): void {
    this.tuneService.seed().then((t) => {
      this.values = { ...t };
    });
  }

  async apply() {
    this.msg = this.getWordTranslate('DETECTION_LOG.APPLYING');
    const r = await this.tuneService.apply({ ...this.values });
    if (r.legacy) {
      this.msg = this.getWordTranslate('DETECTION_LOG.TUNE_LEGACY');
      return;
    }
    if (r.ok) {
      this.msg = this.getWordTranslate('DETECTION_LOG.TUNE_APPLIED')
        .split('{{n}}')
        .join(String(r.cameras));
      return;
    }
    this.msg =
      r.error && r.error !== 'unreachable'
        ? this.getWordTranslate('DETECTION_LOG.TUNE_FAILED')
            .split('{{e}}')
            .join(String(r.error))
        : this.getWordTranslate('DETECTION_LOG.TUNE_UNREACHABLE');
  }
}
