import { Component, HostListener, Injector, OnDestroy, OnInit, ViewEncapsulation } from '@angular/core';
import { BaseTableDetectionLogComponent } from '../../core/base/base-table-detection-log.component';
import { DetectionModel } from '../../core/models/detection.model';
import { PopupRequest } from '../filter-bar/filter-bar.component';
import { PlaybackSpec } from '../../../shared-module/_component/playback-player/playback-player.component';

interface OpenPopup { kind: PopupRequest['kind']; target?: string; left: number; top: number; }

@Component({
  selector: 'lib-detection-log',
  standalone: false,
  templateUrl: './detection-log.component.html',
  styleUrls: ['./detection-log.component.scss'],
  // the legacy dl-* stylesheet is screen-global by design (shared by every
  // child component of this screen) — see DECOMPOSITION.md §7
  encapsulation: ViewEncapsulation.None,
})
export class DetectionLogComponent extends BaseTableDetectionLogComponent implements OnInit, OnDestroy {
  popup: OpenPopup | null = null;
  playerSpec: PlaybackSpec | null = null;

  constructor(injector: Injector) {
    super(injector);
  }

  override ngOnInit(): void {
    super.ngOnInit();
    // legacy parity: every route entry restarts at page 0 (refresh(true))
    this.detectionLogService.paginator.start = 0;
    this.detectionLogService.fetch();
    this.detectionLogService.fetchCameras();
    this.detectionLogService.startLive();
  }

  override ngOnDestroy(): void {
    this.detectionLogService.stopLive();
    this.detectionLogService.playerOpen = false;
    super.ngOnDestroy();
  }

  goBack() { this.router.navigateByUrl('/'); }

  onPopupRequest(req: PopupRequest) {
    // legacy parity: a topbar pill toggles its own popup closed; a colour card
    // always (re)opens — it never closes on a second click
    if (this.popup && this.popup.kind === req.kind && this.popup.target === req.target
        && req.kind !== 'colors') {
      this.popup = null;
      return;
    }
    const w = 300;
    const left = Math.min(Math.max(8, req.rect.left), window.innerWidth - w - 8);
    this.popup = { kind: req.kind, target: req.target, left, top: req.rect.bottom + 8 };
  }

  closePopup() { this.popup = null; }

  // outside-click closes the popup — component-scoped port of the legacy
  // document capture listener (dies with the route)
  @HostListener('document:click', ['$event'])
  onDocClick(ev: MouseEvent) {
    if (!this.popup) return;
    const t = ev.target as HTMLElement;
    if (t.closest('.dl-popup') || t.closest('.dl-pop-anchor') || t.closest('.dl-acard')) return;
    this.popup = null;
  }

  openPlayer(it: DetectionModel) {
    const cam = this.detectionLogService.cameras.find((x) => x.camera_id === it.camera_id);
    const title = this.playerTitle(it);
    const sub = (cam ? cam.label : it.camera_id) + ' · ' + this.playerTime(it.entered_at);
    this.playerSpec = (it.active && cam && cam.live_wid)
      ? { title, sub, live: { wid: cam.live_wid } }
      : { title, sub, lookup: { cameraId: it.camera_id, epoch: it.entered_at, gid: it.global_id } };
    this.detectionLogService.playerOpen = true;
  }

  onPlayerClosed() {
    this.playerSpec = null;
    this.detectionLogService.playerOpen = false;
  }

  private playerTitle(it: DetectionModel): string {
    if (it.entity_type === 'vehicle' || it.vehicle_type) {
      return it.plate_number || [it.vehicle_color, it.vehicle_type].filter(Boolean).join(' ') || 'Vehicle';
    }
    return (it.identity_name && it.identity_name !== 'Unknown') ? it.identity_name : 'Unknown person';
  }

  private playerTime(ts: number): string {
    if (!ts) return '—';
    const d = new Date(ts * 1000);
    const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (ts * 1000 >= today.getTime()) return hm + ' · Today';
    if (ts * 1000 >= today.getTime() - 86400000) return hm + ' · Yesterday';
    return hm + ' · ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
}
