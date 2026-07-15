import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { DatasetPersonModel } from '../../core/models/dataset.model';

@Component({
  selector: 'lib-ppl-known-detail',
  standalone: false,
  templateUrl: './known-detail.component.html',
  styleUrls: ['./known-detail.component.scss'],
})
export class KnownDetailComponent extends BaseTablePeopleComponent {
  @Output() addPhotos = new EventEmitter<string>();
  @Output() openTracking = new EventEmitter<string>();
  gridFailed = new Set<number>();
  heroFailed = false;
  private shownName: string | null = null;

  constructor(injector: Injector) {
    super(injector);
    this.subscription = this.datasetService.items$.subscribe(() => this.gridFailed.clear());
  }

  get svc() { return this.datasetService; }
  get c(): DatasetPersonModel | null {
    const c = this.svc.selected;
    if (c && c.name !== this.shownName) {
      this.shownName = c.name;
      this.heroFailed = false;
      this.gridFailed.clear();
    }
    return c;
  }

  get photoIdx(): number[] {
    const c = this.c;
    if (!c || this.svc.legacy || !c.photos) return [];
    return Array.from({ length: Number(c.photos) || 0 }, (_, i) => i);
  }

  close() { this.svc.sel = null; }

  photoUrl(i: number): string {
    return this.svc.photoUrl(this.c!.name, i);
  }

  deletePhoto(i: number) {
    if (!confirm('Delete this photo from the training set?')) return;
    this.svc.deletePhoto(this.c!.name, i).subscribe((j) => {
      if (!(j && j.ok)) alert(j ? ('Delete failed' + (j.error ? ': ' + j.error : '.')) : 'Engine unreachable.');
      this.svc.fetch();          // counters + indices shift — reload from the engine
    });
  }
}
