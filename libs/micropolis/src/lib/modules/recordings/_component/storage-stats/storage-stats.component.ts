import { Component, Injector } from '@angular/core';
import { BaseTableRecordingsComponent } from '../../core/base/base-table-recordings.component';
import {
  DISK_WARN_BYTES,
  StorageStatsModel,
} from '../../core/models/recording.model';

interface Card {
  icon: string;
  val: string;
  lbl: string;
  warn?: boolean;
}

@Component({
  selector: 'lib-rec-storage-stats',
  standalone: false,
  templateUrl: './storage-stats.component.html',
  styleUrls: ['./storage-stats.component.scss'],
})
export class StorageStatsComponent extends BaseTableRecordingsComponent {
  constructor(injector: Injector) {
    super(injector);
  }

  private _cardsFor: unknown = null;
  private _cards: Card[] = [];

  get cards(): Card[] {
    const st = this.recordingsService.stats;
    if (st === this._cardsFor) return this._cards;
    this._cardsFor = st;
    this._cards = this.build(st);
    return this._cards;
  }

  private build(st: StorageStatsModel | null): Card[] {
    if (!st) return [];
    const free = st.disk?.free || 0;
    return [
      {
        icon: 'ti-database',
        val: this.bytes(free),
        lbl: this.getWordTranslate('RECORDINGS.STATS.FREE_DISK'),
        warn: free < DISK_WARN_BYTES,
      },
      {
        icon: 'ti-video',
        val:
          (st.recordings?.clips || 0).toLocaleString() +
          ' · ' +
          this.bytes(st.recordings?.bytes || 0),
        lbl: this.getWordTranslate('RECORDINGS.STATS.RECORDED_CLIPS'),
      },
      {
        icon: 'ti-photo',
        val:
          (st.thumbs?.files || 0).toLocaleString() +
          ' · ' +
          this.bytes(st.thumbs?.bytes || 0),
        lbl: this.getWordTranslate('RECORDINGS.STATS.THUMBNAILS'),
      },
      {
        icon: 'ti-stack-2',
        val: this.bytes(
          (st.databases?.registry || 0) + (st.databases?.faces || 0)
        ),
        lbl: this.getWordTranslate('RECORDINGS.STATS.DATABASES'),
      },
    ];
  }

  bytes(n: number): string {
    n = Number(n) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
}
