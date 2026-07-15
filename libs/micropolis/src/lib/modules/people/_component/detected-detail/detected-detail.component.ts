import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import {
  AppearanceLogModel,
  IdentityCardModel,
  idnStatus,
} from '../../core/models/identity.model';

@Component({
  selector: 'lib-ppl-detected-detail',
  standalone: false,
  templateUrl: './detected-detail.component.html',
  styleUrls: ['./detected-detail.component.scss'],
})
export class DetectedDetailComponent extends BaseTablePeopleComponent {
  @Output() nameRequest = new EventEmitter<string>();
  @Output() playVisit = new EventEmitter<{
    cam: string;
    t: number;
    gid: string;
    title: string;
  }>();
  @Output() watchLive = new EventEmitter<{ cam: string; title: string }>();
  readonly status = idnStatus;
  heroFailed = false;
  logFailed = new Set<number>();

  constructor(injector: Injector) {
    super(injector);
    this.subscription = this.identitiesService.items$.subscribe(() => {
      this.heroFailed = false;
    });
  }

  private shownGid: string | null = null;

  get svc() {
    return this.identitiesService;
  }
  get c(): IdentityCardModel | null {
    const c = this.svc.selectedCard;
    if (c && c.global_id !== this.shownGid) {
      // fresh person → fresh image attempts (idempotent, safe in a getter)
      this.shownGid = c.global_id;
      this.heroFailed = false;
      this.logFailed.clear();
    }
    return c;
  }
  get apps(): AppearanceLogModel[] | null {
    return this.svc.selApps;
  }

  close() {
    this.svc.closeDetail();
  }

  cols(a: AppearanceLogModel): string {
    const up = this.getWordTranslate('PEOPLE.DETECTED.UPPER');
    const lo = this.getWordTranslate('PEOPLE.DETECTED.LOWER');
    return [
      a.upper_color ? up + ' ' + a.upper_color : '',
      a.lower_color ? lo + ' ' + a.lower_color : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  approve() {
    this.svc.approve(this.c!.global_id); // shared flow: strip + retrain offer
  }

  reject() {
    const c = this.c!;
    if (
      !confirm(
        'Not them? The card goes back to Unknown and its collected faceprints are dropped.'
      )
    )
      return;
    this.svc.rejectIdentity(c.global_id).subscribe((j) => {
      if (!(j && j.ok))
        alert(j ? 'Reject failed.' : 'Reject failed — engine unreachable.');
      this.svc.fetch();
    });
  }

  del() {
    const c = this.c!;
    if (
      !confirm(
        'Delete this profile completely? Its faceprints, visit history and photos are erased.'
      )
    )
      return;
    this.svc.deleteProfile(c.global_id).subscribe((j) => {
      if (!(j && j.ok)) {
        alert(
          j
            ? 'Delete failed' + (j.error ? ': ' + j.error : '.')
            : 'Engine unreachable.'
        );
      } else {
        this.svc.closeDetail(); // close only on success (legacy parity)
      }
      this.svc.fetch();
    });
  }

  play(a: AppearanceLogModel) {
    const c = this.c!;
    this.playVisit.emit({
      cam: a.camera_id || '',
      t: a.entered_at,
      gid: c.global_id,
      title: (a.camera_id || '?') + ' · ' + this.when(a.entered_at),
    });
  }

  live(a: AppearanceLogModel) {
    this.watchLive.emit({
      cam: a.camera_id || '',
      title: (a.camera_id || '?') + ' · LIVE',
    });
  }
}
