// §6.5 feature-scoped base — wires the feature services via injector.get(...).
import { Component, Injector } from '@angular/core';
import { BaseTableComponent } from '../../../../base/base-table.component';
import { RecordingsService } from '../services/recordings.service';
import { PlaybackHttpService } from '../../../shared-module/services/http-services/playback-http.service';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';

@Component({ standalone: false, template: '' })
export class BaseTableRecordingsComponent extends BaseTableComponent {
  public recordingsService: RecordingsService;
  public playbackService: PlaybackHttpService;
  public engineDiscovery: EngineDiscoveryService;

  constructor(injector: Injector) {
    super(injector);
    this.recordingsService = injector.get(RecordingsService);
    this.playbackService = injector.get(PlaybackHttpService);
    this.engineDiscovery = injector.get(EngineDiscoveryService);
  }
}
