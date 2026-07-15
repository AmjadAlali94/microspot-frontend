import {
  Component,
  EventEmitter,
  Injector,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { DetectionModel } from '../../core/models/detection.model';
import { engineColorHex } from '../../../../config/engine-constants';
import { PlaybackHttpService } from '../../../shared-module/services/http-services/playback-http.service';

interface Chip {
  icon: string;
  text: string;
  cls: string;
  title?: string;
}

@Component({
  selector: 'lib-dl-detection-card',
  standalone: false,
  templateUrl: './detection-card.component.html',
  styleUrls: ['./detection-card.component.scss'],
})
export class DetectionCardComponent extends BaseComponent implements OnChanges {
  @Input() item!: DetectionModel;
  @Input() cameraLabel = '';
  @Output() open = new EventEmitter<void>();
  thumbFailed = false;

  private playback: PlaybackHttpService;

  constructor(injector: Injector) {
    super(injector);
    this.playback = injector.get(PlaybackHttpService);
  }

  ngOnChanges(changes: SimpleChanges): void {
    // each live-poll refresh delivers a fresh item object — retry the thumb
    // (legacy re-created the <img> on every render)
    if (changes['item']) this.thumbFailed = false;
  }

  get isVehicle(): boolean {
    return this.item.entity_type === 'vehicle' || !!this.item.vehicle_type;
  }

  get icon(): string {
    return this.isVehicle ? 'ti-car' : 'ti-user';
  }

  get label(): string {
    const it = this.item;
    if (this.isVehicle) {
      return (
        it.plate_number ||
        [it.vehicle_color, it.vehicle_type].filter(Boolean).join(' ') ||
        this.getWordTranslate('DETECTION_LOG.VEHICLE')
      );
    }
    return it.identity_name && it.identity_name !== 'Unknown'
      ? it.identity_name
      : this.getWordTranslate('DETECTION_LOG.UNKNOWN_PERSON');
  }

  get dots(): { hex: string; name: string }[] {
    const colors = this.isVehicle
      ? [this.item.vehicle_color]
      : [this.item.upper_color, this.item.lower_color];
    return colors
      .filter(Boolean)
      .map((c) => ({
        hex: engineColorHex(c as string) || '#888',
        name: c as string,
      }));
  }

  get thumbUrl(): string | null {
    return this.item.has_thumb && !this.thumbFailed
      ? this.playback.thumbUrl(this.item.appearance_id)
      : null;
  }

  get colorsText(): string {
    const it = this.item;
    if (this.isVehicle)
      return it.vehicle_color
        ? this.colourDesc('DETECTION_LOG.VEHICLE_COLOUR_DESC', it.vehicle_color)
        : '';
    const bits: string[] = [];
    if (it.upper_color)
      bits.push(this.colourDesc('DETECTION_LOG.UPPER_DESC', it.upper_color));
    if (it.lower_color)
      bits.push(this.colourDesc('DETECTION_LOG.LOWER_DESC', it.lower_color));
    return bits.join(' · ');
  }

  get chips(): Chip[] {
    const it = this.item;
    const out: Chip[] = [];
    const visits = Math.max(1, it.visit_count || 1);
    const text = this.getWordTranslate(
      visits === 1 ? 'DETECTION_LOG.VISIT_ONE' : 'DETECTION_LOG.VISIT_MANY'
    )
      .split('{{n}}')
      .join(String(visits));
    const title = this.getWordTranslate(
      visits === 1 ? 'DETECTION_LOG.SEEN_ONE' : 'DETECTION_LOG.SEEN_MANY'
    )
      .split('{{n}}')
      .join(String(visits));
    out.push({ icon: 'ti-history', cls: 'dl-chip-visits', text, title });
    const dur = this.duration;
    if (dur)
      out.push({
        icon: 'ti-clock',
        cls: it.active ? 'dl-chip-live' : '',
        text: dur,
      });
    if (this.isVehicle) {
      if (it.vehicle_type)
        out.push({ icon: 'ti-car', cls: '', text: it.vehicle_type });
    } else if (it.face_score) {
      out.push({
        icon: 'ti-face-id',
        cls: '',
        text: Math.round(it.face_score * 100) + '%',
      });
    }
    if ((it.cam_count || 0) > 1)
      out.push({
        icon: 'ti-camera',
        cls: '',
        text: this.getWordTranslate('DETECTION_LOG.N_CAMS')
          .split('{{n}}')
          .join(String(it.cam_count)),
      });
    return out;
  }

  get sinceHint(): string {
    const it = this.item;
    if (!it.first_seen || (it.visit_count || 1) <= 1) return '';
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (it.first_seen * 1000 >= today.getTime())
      return this.getWordTranslate('DETECTION_LOG.REGULAR_TODAY');
    return this.getWordTranslate('DETECTION_LOG.SINCE')
      .split('{{d}}')
      .join(
        new Date(it.first_seen * 1000).toLocaleDateString([], {
          month: 'short',
          day: 'numeric',
        })
      );
  }

  get timeText(): string {
    const ts = this.item.entered_at;
    if (!ts) return '—';
    const d = new Date(ts * 1000);
    const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (ts * 1000 >= today.getTime())
      return (
        hm + ' · ' + this.getWordTranslate('DETECTION_LOG.TIME_RANGE.TODAY')
      );
    if (ts * 1000 >= today.getTime() - 86400000)
      return (
        hm + ' · ' + this.getWordTranslate('DETECTION_LOG.TIME_RANGE.YESTERDAY')
      );
    return (
      hm + ' · ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' })
    );
  }

  private get duration(): string {
    const it = this.item;
    if (!it.entered_at) return '';
    if (it.active) return this.getWordTranslate('DETECTION_LOG.ONGOING');
    const s = Math.max(
      1,
      Math.round((it.exited_at || it.entered_at) - it.entered_at)
    );
    return s < 60
      ? this.getWordTranslate('DETECTION_LOG.DUR_SEC')
          .split('{{n}}')
          .join(String(s))
      : this.getWordTranslate('DETECTION_LOG.DUR_MIN_SEC')
          .split('{{m}}')
          .join(String(Math.floor(s / 60)))
          .split('{{s}}')
          .join(String(s % 60));
  }

  // DISPLAY-ONLY colour rendering: translate the "Upper/Lower/…" template and the
  // colour name (fixed 12-colour vocab), falling back to the raw token if unknown.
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
}
