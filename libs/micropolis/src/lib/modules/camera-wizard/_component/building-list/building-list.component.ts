import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { BuildingLite } from '../../core/models/camera.model';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import {
  PlaceSearchService,
  PlaceHit,
} from '../../../shared-module/services/place-search.service';

/** Buildings drawer list (legacy renderBuildingList + _acamQueuePlaces):
    name-or-gId filter, named-first sort, 400-row cap, and a Nominatim
    "Places & roads" section under the building matches. */
@Component({
  selector: 'lib-acam-building-list',
  standalone: false,
  templateUrl: './building-list.component.html',
})
export class BuildingListComponent implements OnChanges {
  @Input() buildings: BuildingLite[] = [];
  @Input() set query(v: string) {
    this.q = v || '';
  }
  @Output() pick = new EventEmitter<string>(); // gId
  @Output() place = new EventEmitter<PlaceHit>();

  q = '';
  rows: BuildingLite[] = [];
  moreCount = 0;
  places: PlaceHit[] | null = null;

  constructor(
    private geo: GeoDatasetsService,
    private search: PlaceSearchService
  ) {}

  ngOnChanges(): void {
    this.recompute();
  }

  onInput(): void {
    this.recompute();
    this.queuePlaces();
  }

  areaLabel(code: string): string {
    return this.geo.areaLabel(code);
  }

  trackByGId(_i: number, b: BuildingLite): string {
    return b.gId;
  }

  private recompute(): void {
    const q = this.q.toLowerCase().trim();
    let list = this.buildings || [];
    if (q)
      list = list.filter(
        (b) => (b.name || '').toLowerCase().includes(q) || b.gId.includes(q)
      );
    const sorted = list
      .slice()
      .sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0));
    this.rows = sorted.slice(0, 400);
    this.moreCount = sorted.length - this.rows.length;
  }

  private queuePlaces(): void {
    // ALWAYS go through the service — it bumps the sequence + clears the armed
    // debounce timer even for short queries, so shortening/clearing the query
    // invalidates any in-flight Nominatim request (it resolves null on minLen).
    void this.search.search(this.q.trim(), { limit: 5 }).then((hits) => {
      if (hits === null) {
        this.places = null; // short / superseded / failed — clear the section
        return;
      }
      this.places = hits.length ? hits : null;
    });
  }
}
