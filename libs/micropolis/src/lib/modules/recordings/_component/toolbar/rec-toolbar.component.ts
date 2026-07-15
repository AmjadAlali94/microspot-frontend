import { Component, Injector } from '@angular/core';
import { BaseTableRecordingsComponent } from '../../core/base/base-table-recordings.component';

@Component({
  selector: 'lib-rec-toolbar',
  standalone: false,
  templateUrl: './rec-toolbar.component.html',
  styleUrls: ['./rec-toolbar.component.scss'],
})
export class RecToolbarComponent extends BaseTableRecordingsComponent {
  constructor(injector: Injector) {
    super(injector);
  }

  back() { this.router.navigateByUrl('/'); }
  refresh() { this.recordingsService.refresh(); }

  onCamChange(v: string) {
    this.recordingsService.cam = v;   // client-side filter, no refetch (legacy parity)
  }

  cleanThumbs() {
    if (!confirm('Remove thumbnail files that nothing references anymore?')) return;
    this.recordingsService.cleanThumbs().subscribe((j) => {
      if (j && j.ok) {
        alert('Cleaned ' + (j.removed || 0) + ' orphaned thumbnails — freed ' + this.bytes(j.freed || 0) + '.');
        this.recordingsService.refresh();
      } else if (j && j.legacy) {
        alert('The running engine predates this — restart the Microspot engine once.');
      } else if (j) {
        alert('Clean failed: ' + (j.error || 'unknown error'));
      } else {
        alert('Clean failed — engine unreachable.');
      }
    });
  }

  clearAll() {
    const n = this.recordingsService.items.length;
    if (!n) { alert('There are no recordings to delete.'); return; }
    if (!confirm('Delete ALL ' + n + ' recordings? This cannot be undone.')) return;
    this.recordingsService.clearAll().subscribe((j) => {
      if (!j || !j.ok) {
        alert('Clear failed — engine unreachable.');   // selection untouched (legacy parity)
        return;
      }
      this.recordingsService.sel.clear();
      this.recordingsService.refresh();
    });
  }

  private bytes(n: number): string {
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
}
