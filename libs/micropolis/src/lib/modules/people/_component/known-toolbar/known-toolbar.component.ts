import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { MODEL_LABELS, PendingReview } from '../../core/models/dataset.model';

@Component({
  selector: 'lib-ppl-known-toolbar',
  standalone: false,
  templateUrl: './known-toolbar.component.html',
  styleUrls: ['./known-toolbar.component.scss'],
})
export class KnownToolbarComponent extends BaseTablePeopleComponent {
  @Output() addPerson = new EventEmitter<void>();
  @Output() reviewPending = new EventEmitter<PendingReview>();
  readonly modelLabels = MODEL_LABELS;

  constructor(injector: Injector) {
    super(injector);
  }

  get svc() {
    return this.datasetService;
  }
  get models(): string[] {
    return this.svc.meta.available_models || [];
  }
  get trainHot(): boolean {
    return !!(this.svc.meta.pending_photos || this.svc.meta.pending_removed);
  }
  get trainLabel(): string {
    const m = this.svc.meta;
    const base = this.getWordTranslate('PEOPLE.DETECTED.RETRAIN');
    if (!this.trainHot) return base;
    const bits: string[] = [];
    if (m.pending_photos)
      bits.push(
        m.pending_photos + ' ' + this.getWordTranslate('PEOPLE.KNOWN.NEW')
      );
    if (m.pending_removed)
      bits.push(
        m.pending_removed + ' ' + this.getWordTranslate('PEOPLE.KNOWN.REMOVED')
      );
    return `${base} (${bits.join(' · ')})`;
  }

  /** face-model dropdown label — translated descriptor, backend id kept verbatim */
  modelLabel(m: string): string {
    const key =
      m === 'buffalo_l'
        ? 'PEOPLE.KNOWN.MODEL_STANDARD'
        : m === 'antelopev2'
        ? 'PEOPLE.KNOWN.MODEL_HIGH_ACCURACY'
        : null;
    return key ? `${this.getWordTranslate(key)} (${m})` : m;
  }
  get trainRunning(): boolean {
    return !!(this.svc.train && this.svc.train.running);
  }

  onSearch(v: string) {
    this.svc.search = v.trim();
  }

  onModelChange(m: string, sel: HTMLSelectElement) {
    const active = this.svc.meta.active_model;
    if (!m || m === active) return;
    if (
      !confirm(
        "Switching the face model re-trains the WHOLE dataset in the new model's space. " +
          'Recognition is unavailable until training finishes. Continue?'
      )
    ) {
      sel.value = active || '';
      return;
    }
    this.svc.trainStart(m).subscribe((j) => {
      if (j && j.error) {
        alert('Cannot retrain: ' + j.error);
        return;
      }
      if (!j) {
        alert('Retrain failed — engine unreachable.');
      }
    });
  }

  /** legacy pplTrainClick: vet pending photos first, then train */
  trainClick() {
    this.svc.pending().subscribe((pend) => {
      if (!pend || !pend.ok || !pend.total) {
        this.trainStart();
        return;
      }
      this.reviewPending.emit(pend);
    });
  }

  trainStart() {
    this.svc.trainStart().subscribe((j) => {
      if (j && j.error) {
        alert('Cannot retrain: ' + j.error);
        return;
      }
      if (!j) {
        alert('Retrain failed — engine unreachable.');
      }
    });
  }
}
