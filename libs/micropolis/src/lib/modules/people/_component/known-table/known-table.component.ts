import { Component, Injector } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { DatasetPersonModel, TrainStatus } from '../../core/models/dataset.model';

@Component({
  selector: 'lib-ppl-known-table',
  standalone: false,
  templateUrl: './known-table.component.html',
  styleUrls: ['./known-table.component.scss'],
})
export class KnownTableComponent extends BaseTablePeopleComponent {
  thumbFailed = new Set<string>();

  constructor(injector: Injector) {
    super(injector);
    this.subscription = this.datasetService.items$.subscribe(() => this.thumbFailed.clear());
  }

  get svc() { return this.datasetService; }
  get rows(): DatasetPersonModel[] { return this.svc.filtered; }
  get train(): TrainStatus | null { return this.svc.train; }

  trackByName(_: number, c: DatasetPersonModel) { return c.name; }

  thumbUrl(c: DatasetPersonModel): string | null {
    return (!this.svc.legacy && c.photos && !this.thumbFailed.has(c.name))
      ? this.svc.photoUrl(c.name, 0) : null;
  }

  open(c: DatasetPersonModel) { this.svc.sel = c.name; }
}
