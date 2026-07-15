import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseTableRecordingsComponent } from '../../core/base/base-table-recordings.component';
import { RecordingModel } from '../../core/models/recording.model';

@Component({
  selector: 'lib-rec-table',
  standalone: false,
  templateUrl: './recordings-table.component.html',
  styleUrls: ['./recordings-table.component.scss'],
})
export class RecordingsTableComponent extends BaseTableRecordingsComponent {
  @Output() play = new EventEmitter<RecordingModel>();
  /** rec_ids whose thumbnail 404'd this paint — retried on the next refresh */
  thumbFailed = new Set<number>();

  constructor(injector: Injector) {
    super(injector);
    // fresh items = fresh thumbnail attempts (legacy re-created <img> each render)
    this.subscription = this.recordingsService.items$.subscribe(() => this.thumbFailed.clear());
  }

  get svc() { return this.recordingsService; }
  get rows(): RecordingModel[] { return this.svc.visible; }
  get totalBytes(): number { return this.rows.reduce((n, i) => n + (i.size || 0), 0); }
  get allChecked(): boolean {
    const r = this.rows;
    return r.length > 0 && r.every((i) => this.svc.sel.has(i.rec_id));
  }

  trackById(_: number, it: RecordingModel) { return it.rec_id; }

  toggle(it: RecordingModel, on: boolean) {
    if (on) this.svc.sel.add(it.rec_id); else this.svc.sel.delete(it.rec_id);
  }

  selAll(on: boolean) {
    if (on) this.rows.forEach((i) => this.svc.sel.add(i.rec_id));
    else this.svc.sel.clear();
  }

  deleteOne(it: RecordingModel) { this.deleteIds([it.rec_id]); }
  deleteSelected() { this.deleteIds([...this.svc.sel]); }

  private deleteIds(ids: number[]) {
    if (!ids.length) return;
    const plural = ids.length === 1 ? '' : 's';
    if (!confirm(`Delete ${ids.length} recording${plural}? The video file${plural} will be removed from disk.`)) return;
    this.svc.deleteRecordings(ids).subscribe((j) => {
      if (j && j.ok) {
        ids.forEach((i) => this.svc.sel.delete(i));
        this.svc.refresh();
      } else {
        alert(j ? ('Delete failed: ' + (j.error || 'unknown error')) : 'Delete failed — engine unreachable.');
      }
    });
  }

  thumbUrl(it: RecordingModel): string | null {
    return (it.exists && !this.thumbFailed.has(it.rec_id)) ? this.svc.thumbUrl(it.rec_id) : null;
  }

  bytes(n: number): string {
    n = Number(n) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  when(ts: number): string {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString([], {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  dur(it: RecordingModel): string {
    if (!it.start_at) return '—';
    if (!it.end_at) return 'recording…';   // open segment at the live edge
    const s = Math.max(1, Math.round(it.end_at - it.start_at));
    return s < 60 ? (s + 's') : (Math.floor(s / 60) + 'm ' + (s % 60) + 's');
  }
}
