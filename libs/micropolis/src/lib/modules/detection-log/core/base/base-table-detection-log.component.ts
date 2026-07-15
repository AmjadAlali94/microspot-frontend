// libs/micropolis/src/lib/modules/detection-log/core/base/base-table-detection-log.component.ts
// §6.5 feature-scoped base — wires the feature services via injector.get(...).
import { Component, Injector, OnInit } from '@angular/core';
import { BaseTableComponent } from '../../../../base/base-table.component';
import { DetectionLogService } from '../services/detection-log.service';
import { TuneService } from '../services/tune.service';
import { PlaybackHttpService } from '../../../shared-module/services/http-services/playback-http.service';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';

@Component({ standalone: false, template: '' })
export class BaseTableDetectionLogComponent extends BaseTableComponent implements OnInit {
  public detectionLogService: DetectionLogService;
  public tuneService: TuneService;
  public playbackService: PlaybackHttpService;
  public engineDiscovery: EngineDiscoveryService;

  constructor(injector: Injector) {
    super(injector);
    this.detectionLogService = injector.get(DetectionLogService);
    this.tuneService = injector.get(TuneService);
    this.playbackService = injector.get(PlaybackHttpService);
    this.engineDiscovery = injector.get(EngineDiscoveryService);
  }
}
