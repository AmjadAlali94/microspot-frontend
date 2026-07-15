import { Component, Injector, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { BaseTableRecordingsComponent } from '../../core/base/base-table-recordings.component';
import { RecordingModel } from '../../core/models/recording.model';
import { PlaybackSpec } from '../../../shared-module/_component/playback-player/playback-player.component';

@Component({
  selector: 'lib-recordings',
  standalone: false,
  templateUrl: './recordings.component.html',
  styleUrls: ['./recordings.component.scss'],
  // screen-global stylesheet shared by the child components (detection-log recipe)
  encapsulation: ViewEncapsulation.None,
})
export class RecordingsComponent extends BaseTableRecordingsComponent implements OnInit, OnDestroy {
  playerSpec: PlaybackSpec | null = null;

  constructor(injector: Injector) {
    super(injector);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    this.recordingsService.sel = new Set();       // legacy parity: fresh selection per entry
    this.recordingsService.refresh();
    this.recordingsService.startAuto();
  }

  override ngOnDestroy(): void {
    this.recordingsService.stopAuto();
    super.ngOnDestroy();
  }

  openPlayer(it: RecordingModel) {
    // whole clip, spotlight on EVERYONE (no gid → plural tracks) — legacy recPlay
    this.playerSpec = {
      title: (it.camera_id || 'Recording') + ' · ' + this.when(it.start_at),   // legacy one-line head
      sub: '',
      direct: { recId: it.rec_id },
    };
  }

  private when(ts: number): string {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString([], {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
}
