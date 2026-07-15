// libs/micropolis/src/lib/modules/shared-module/services/http-services/playback-http.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';
import { EngineDiscoveryService } from '../engine-discovery.service';
import { RecordingAtModel, SpotlightTrackModel } from '../../models/spotlight-track.model';

/**
 * Playback endpoints shared by detection-log, recordings and people features.
 * Engine contract notes (detection-log/DECOMPOSITION.md §5):
 *  - /recordings/at and /recordings/track soft-miss with HTTP 200 {ok:false} — branch on body.ok.
 *  - /feed/<wid> is an INFINITE MJPEG stream — bind as <img src> only, never HttpClient.
 *  - /recordings/file supports Range — plain <video src> gets native seeking.
 *  - timestamps are epoch SECONDS.
 */
@Injectable({ providedIn: 'root' })
export class PlaybackHttpService {
  constructor(private http: HttpClient, private discovery: EngineDiscoveryService) {}

  /** null = transport error (engine unreachable); {ok:false} = engine's soft miss */
  recordingAt(cameraId: string, epochSeconds: number): Observable<RecordingAtModel | null> {
    const params = new HttpParams().set('cam', cameraId).set('t', String(epochSeconds));
    return this.http
      .get<RecordingAtModel>(this.discovery.url('/recordings/at'), { params })
      .pipe(catchError(() => of(null)));
  }

  trackFor(recId: number, gid?: string): Observable<SpotlightTrackModel> {
    let params = new HttpParams();
    if (gid) params = params.set('gid', gid);
    return this.http
      .get<SpotlightTrackModel>(this.discovery.url(`/recordings/track/${recId}`), { params })
      .pipe(catchError(() => of({ ok: false } as SpotlightTrackModel)));
  }

  fileUrl(recId: number): string {
    return this.discovery.url(`/recordings/file/${recId}`);
  }

  feedUrl(wid: string): string {
    return this.discovery.url(`/feed/${wid}?t=${Date.now()}`);
  }

  thumbUrl(appearanceId: number): string {
    return this.discovery.url(`/appearance/${appearanceId}/thumb`);
  }
}
