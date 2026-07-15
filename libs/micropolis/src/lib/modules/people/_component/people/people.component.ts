import { Component, Injector, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { PendingReview } from '../../core/models/dataset.model';
import { PlaybackSpec } from '../../../shared-module/_component/playback-player/playback-player.component';

const TAB_KEY = 'microspot_people_tab';           // legacy key — choice survives migration

@Component({
  selector: 'lib-people',
  standalone: false,
  templateUrl: './people.component.html',
  styleUrls: ['./people.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class PeopleComponent extends BaseTablePeopleComponent implements OnInit, OnDestroy {
  tab: 'known' | 'detected' = 'known';
  uploadFor: string | null | false = false;        // false = closed, null = Add person, string = Add photos
  reviewPend: PendingReview | null = null;
  nameGid: string | null = null;
  playerSpec: PlaybackSpec | null = null;

  constructor(injector: Injector) {
    super(injector);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    this.identitiesService.paused = false;         // never inherit a stale pause
    try { this.tab = (localStorage.getItem(TAB_KEY) === 'detected') ? 'detected' : 'known'; } catch { /* private mode */ }
    this.enterTab();
  }

  override ngOnDestroy(): void {
    this.datasetService.stopAuto();
    this.datasetService.stopPoll();
    this.identitiesService.stopAuto();
    this.identitiesService.paused = false;         // a modal/player open at exit must not stick
    super.ngOnDestroy();
  }

  setTab(t: 'known' | 'detected') {
    if (t === this.tab) return;
    this.tab = t;
    try { localStorage.setItem(TAB_KEY, t); } catch { /* private mode */ }
    this.enterTab();
  }

  private enterTab() {
    this.datasetService.stopAuto();
    this.identitiesService.stopAuto();
    if (this.tab === 'known') {
      this.datasetService.fetch();
      this.datasetService.startAuto();
      this.datasetService.trainPoll(true);          // pick up an in-flight training run
      this.identitiesService.fetch();               // tab pill count
    } else {
      this.identitiesService.fetch();
      this.identitiesService.startAuto();
      this.datasetService.stopPoll();
      this.datasetService.fetch();                   // tab pill count
    }
  }

  goBack() { this.router.navigateByUrl('/'); }

  // ── modal / player coordination (auto-refresh pauses meanwhile) ──
  private syncPause() {
    this.identitiesService.paused = !!(this.uploadFor !== false || this.reviewPend || this.nameGid || this.playerSpec);
  }
  openUpload(name: string | null) { this.uploadFor = name; this.syncPause(); }
  closeUpload() { this.uploadFor = false; this.syncPause(); }
  onUploaded(person: string) {
    this.closeUpload();
    this.datasetService.fetch();
    this.datasetService.sel = person;
  }
  openReview(p: PendingReview) { this.reviewPend = p; this.syncPause(); }
  closeReview() { this.reviewPend = null; this.syncPause(); }
  confirmReview() {
    this.closeReview();
    this.datasetService.trainStart().subscribe((j) => {
      if (j && j.error) { alert('Cannot retrain: ' + j.error); return; }
      if (!j) { alert('Retrain failed — engine unreachable.'); }
    });
  }
  openName(gid: string) { this.nameGid = gid; this.syncPause(); }
  closeName() { this.nameGid = null; this.syncPause(); }

  /** Known → Detected deep link (legacy pplOpenTracking) */
  openTracking(displayName: string) {
    this.identitiesService.gidByName(displayName).subscribe((gid) => {
      if (!gid) { alert('No detections recorded for this person yet.'); return; }
      this.setTab('detected');
      this.identitiesService.openDetail(gid);
    });
  }

  /** past visit ▶ — clip at that second, curtain isolating THIS person */
  playVisit(v: { cam: string; t: number; gid: string; title: string }) {
    this.playerSpec = { title: v.title, sub: '', lookup: { cameraId: v.cam, epoch: v.t, gid: v.gid } };
    this.syncPause();
  }

  /** active visit — live MJPEG feed if the worker runs (camera_id match — legacy bug fixed) */
  watchLive(v: { cam: string; title: string }) {
    this.identitiesService.liveWid(v.cam).subscribe((wid) => {
      if (!wid) { alert('Camera is not streaming right now.'); return; }
      this.playerSpec = { title: v.title, sub: '', live: { wid } };
      this.syncPause();
    });
  }
  closePlayer() { this.playerSpec = null; this.syncPause(); }
}
