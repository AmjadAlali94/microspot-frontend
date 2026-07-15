import { Component, EventEmitter, Injector, Input, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { PendingReview } from '../../core/models/dataset.model';

@Component({
  selector: 'lib-ppl-train-review-modal',
  standalone: false,
  templateUrl: './train-review-modal.component.html',
  styleUrls: ['./train-review-modal.component.scss'],
})
export class TrainReviewModalComponent extends BaseTablePeopleComponent {
  @Input() pend!: PendingReview;
  @Output() closed = new EventEmitter<void>();
  @Output() confirmed = new EventEmitter<void>();
  failed = new Set<string>();

  constructor(injector: Injector) {
    super(injector);
  }

  onBackdrop(ev: MouseEvent) { if (ev.target === ev.currentTarget) this.closed.emit(); }
  key(name: string, i: number) { return name + '|' + i; }
  photoUrl(name: string, i: number) { return this.datasetService.photoUrl(name, i); }

  removePhoto(name: string, i: number) {
    if (!confirm('Remove this photo? It will not enter training (deleted from the set).')) return;
    this.datasetService.deletePhoto(name, i).subscribe((j) => {
      if (!(j && j.ok)) { alert(j ? 'Delete failed.' : 'Engine unreachable.'); return; }
      // indexes SHIFT after a delete — rebuild the review from the server
      this.datasetService.fetch();
      this.datasetService.pending().subscribe((p2) => {
        if (p2 && p2.ok && p2.total) { this.pend = p2; this.failed.clear(); }
        // nothing left to vet → legacy retrained right away (pplTrainClick → pplTrainStart)
        else this.confirmed.emit();
      });
    });
  }
}
