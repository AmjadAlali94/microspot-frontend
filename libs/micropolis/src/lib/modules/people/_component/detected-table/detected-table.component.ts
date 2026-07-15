import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { IdentityCardModel, idnStatus } from '../../core/models/identity.model';

@Component({
  selector: 'lib-ppl-detected-table',
  standalone: false,
  templateUrl: './detected-table.component.html',
  styleUrls: ['./detected-table.component.scss'],
})
export class DetectedTableComponent extends BaseTablePeopleComponent {
  @Output() nameRequest = new EventEmitter<string>();
  readonly status = idnStatus;
  thumbFailed = new Set<string>();

  constructor(injector: Injector) {
    super(injector);
    this.subscription = this.identitiesService.items$.subscribe(() =>
      this.thumbFailed.clear()
    );
  }

  get svc() {
    return this.identitiesService;
  }
  get rows(): IdentityCardModel[] {
    return this.svc.visible;
  }
  get named(): number {
    return this.svc.items.filter((c) => c.identity_status === 'confirmed')
      .length;
  }
  get suggested(): number {
    return this.svc.items.filter((c) => c.identity_status === 'probable')
      .length;
  }

  trackByGid(_: number, c: IdentityCardModel) {
    return c.global_id;
  }

  attrs(c: IdentityCardModel): string {
    const up = this.getWordTranslate('PEOPLE.DETECTED.UPPER');
    const lo = this.getWordTranslate('PEOPLE.DETECTED.LOWER');
    return [
      c.upper_color ? up + ' ' + c.upper_color : '',
      c.lower_color ? lo + ' ' + c.lower_color : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  approve(c: IdentityCardModel, ev: Event) {
    ev.stopPropagation();
    this.svc.approve(c.global_id);
  }

  reject(c: IdentityCardModel, ev: Event) {
    ev.stopPropagation();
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

  del(c: IdentityCardModel, ev: Event) {
    ev.stopPropagation();
    if (
      !confirm(
        'Delete this profile completely? Its faceprints, visit history and photos are erased.'
      )
    )
      return;
    this.svc.deleteProfile(c.global_id).subscribe((j) => {
      if (!(j && j.ok))
        alert(
          j
            ? 'Delete failed' + (j.error ? ': ' + j.error : '.')
            : 'Engine unreachable.'
        );
      else if (this.svc.sel === c.global_id) this.svc.closeDetail();
      this.svc.fetch();
    });
  }

  retrain() {
    this.svc.stripRetrain = false;
    this.datasetService.trainStart().subscribe((j) => {
      this.svc.strip =
        j && !j.error
          ? 'Training the model…'
          : 'Could not start training' + (j && j.error ? ': ' + j.error : '.');
    });
  }

  name(c: IdentityCardModel, ev: Event) {
    ev.stopPropagation();
    this.nameRequest.emit(c.global_id);
  }
}
