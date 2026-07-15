import { Component, Injector } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { IdnFilter } from '../../core/services/identities.service';

@Component({
  selector: 'lib-ppl-detected-toolbar',
  standalone: false,
  templateUrl: './detected-toolbar.component.html',
  styleUrls: ['./detected-toolbar.component.scss'],
})
export class DetectedToolbarComponent extends BaseTablePeopleComponent {
  constructor(injector: Injector) {
    super(injector);
  }

  get svc() { return this.identitiesService; }

  setFilter(v: string) { this.svc.filterKind = v as IdnFilter; }
  setSearch(v: string) { this.svc.search = v.trim(); }

  clearDetected() {
    if (!confirm('Empty the whole detected list? EVERY profile here is deleted — prints, visits and photos, '
        + 'named or not. This does NOT touch "Known in system" (the trained dataset); those people are '
        + 're-recognised on the next detection.')) return;
    this.svc.clearUnknowns().subscribe((j) => {
      if (j && j.ok) {
        this.svc.strip = `Cleared ${j.deleted} profiles — freed ${this.bytes(j.freed || 0)}. Known people kept.`;
      } else {
        alert('Engine unreachable.');
      }
      this.svc.closeDetail();
      this.svc.fetch();
    });
  }

  private bytes(n: number): string {
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
}
