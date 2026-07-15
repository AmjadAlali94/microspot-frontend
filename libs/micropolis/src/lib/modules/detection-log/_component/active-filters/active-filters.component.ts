import { Component, Injector } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';
import { engineColorHex } from '../../../../config/engine-constants';
import { DetectionFilter } from '../../core/models/detection.model';

interface Pill {
  k: 'upper' | 'lower' | 'vcolors' | 'vtypes' | 'cams';
  v: string;
  label: string;
  dot?: string;
  icon?: string;
}

@Component({
  selector: 'lib-dl-active-filters',
  standalone: false,
  templateUrl: './active-filters.component.html',
  styleUrls: ['./active-filters.component.scss'],
})
export class ActiveFiltersComponent extends BaseTableDetectionLogComponent {
  constructor(injector: Injector) {
    super(injector);
  }

  get pills(): Pill[] {
    const f = this.detectionLogService.detectionFilter;
    const out: Pill[] = [];
    // DISPLAY-ONLY: pill value (v) stays the exact English token used for removal/filter.
    f.upper.forEach((c) =>
      out.push({
        k: 'upper',
        v: c,
        label: this.colourDesc('DETECTION_LOG.UPPER_DESC', c),
        dot: engineColorHex(c) || '#888',
      })
    );
    f.lower.forEach((c) =>
      out.push({
        k: 'lower',
        v: c,
        label: this.colourDesc('DETECTION_LOG.LOWER_DESC', c),
        dot: engineColorHex(c) || '#888',
      })
    );
    f.vcolors.forEach((c) =>
      out.push({
        k: 'vcolors',
        v: c,
        label: this.colourDesc('DETECTION_LOG.VEHICLE_DESC', c),
        dot: engineColorHex(c) || '#888',
      })
    );
    f.vtypes.forEach((t) =>
      out.push({
        k: 'vtypes',
        v: t,
        label: this.vclassLabel(t),
        icon: 'ti-car',
      })
    );
    f.cams.forEach((cid) => {
      const cam = this.detectionLogService.cameras.find(
        (x) => x.camera_id === cid
      );
      out.push({
        k: 'cams',
        v: cid,
        label: cam ? cam.label : cid,
        icon: 'ti-video',
      });
    });
    return out;
  }

  private colourDesc(tmplKey: string, colour: string): string {
    return this.getWordTranslate(tmplKey)
      .split('{{c}}')
      .join(this.colourName(colour));
  }

  private colourName(c: string): string {
    const key = 'DETECTION_LOG.COLOR.' + String(c).toUpperCase();
    const t = this.getWordTranslate(key);
    return t && t !== key ? t : c;
  }

  private vclassLabel(t: string): string {
    const key = 'DETECTION_LOG.VCLASS.' + String(t).toUpperCase();
    const tr = this.getWordTranslate(key);
    return tr && tr !== key ? tr : t;
  }

  remove(p: Pill) {
    const f = this.detectionLogService.detectionFilter;
    const patch: Partial<DetectionFilter> = {};
    (patch as any)[p.k] = (f[p.k] as string[]).filter((x) => x !== p.v);
    this.detectionLogService.patchFilter(patch);
  }

  clearAll() {
    this.detectionLogService.patchFilter({
      upper: [],
      lower: [],
      vcolors: [],
      vtypes: [],
      cams: [],
    });
  }
}
