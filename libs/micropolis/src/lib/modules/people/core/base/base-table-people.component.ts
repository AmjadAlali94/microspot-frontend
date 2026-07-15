// §6.5 feature-scoped base — wires the feature services via injector.get(...).
import { Component, Injector } from '@angular/core';
import { BaseTableComponent } from '../../../../base/base-table.component';
import { DatasetService } from '../services/dataset.service';
import { IdentitiesService } from '../services/identities.service';
import { PlaybackHttpService } from '../../../shared-module/services/http-services/playback-http.service';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';

@Component({ standalone: false, template: '' })
export class BaseTablePeopleComponent extends BaseTableComponent {
  public datasetService: DatasetService;
  public identitiesService: IdentitiesService;
  public playbackService: PlaybackHttpService;
  public engineDiscovery: EngineDiscoveryService;

  constructor(injector: Injector) {
    super(injector);
    this.datasetService = injector.get(DatasetService);
    this.identitiesService = injector.get(IdentitiesService);
    this.playbackService = injector.get(PlaybackHttpService);
    this.engineDiscovery = injector.get(EngineDiscoveryService);
  }

  /** shared time formatter (legacy _idnWhen) */
  when(ts: number | null): string {
    if (!ts) return '—';
    const d = new Date(ts * 1000), now = new Date();
    return d.toDateString() === now.toDateString()
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  dur(sec: number | null): string {
    if (sec == null) return '';
    sec = Math.round(sec);
    return sec < 60 ? (sec + 's') : (Math.floor(sec / 60) + 'm ' + (sec % 60) + 's');
  }
}
