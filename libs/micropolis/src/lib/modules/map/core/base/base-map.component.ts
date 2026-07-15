// libs/micropolis/src/lib/modules/map/core/base/base-map.component.ts
// §6.5 feature-scoped base — wires the map feature's services via injector.get.
import { Component, Injector } from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import { CameraStoreService } from '../../../shared-module/services/camera-store.service';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';
import { EngineStatusService } from '../../../shared-module/services/engine-status.service';
import { StreamProbeService } from '../../../shared-module/services/stream-probe.service';
import { GeoDatasetsService } from '../../../shared-module/services/geo-datasets.service';
import { PlaceSearchService } from '../../../shared-module/services/place-search.service';
import { GeoIndexService } from '../../services/geo-index.service';
import { MapDrawerStore } from '../../store/map-drawer.store';

@Component({ standalone: false, template: '' })
export class BaseMapComponent extends BaseComponent {
  public apiConfig: IApiServiceConfig;
  public cameraStore: CameraStoreService;
  public engineDiscovery: EngineDiscoveryService;
  public engineStatus: EngineStatusService;
  public streamProbe: StreamProbeService;
  public geoDatasets: GeoDatasetsService;
  public placeSearch: PlaceSearchService;
  public geoIndex: GeoIndexService;
  public drawerStore: MapDrawerStore;

  constructor(injector: Injector) {
    super(injector);
    this.apiConfig = injector.get(API_SERVICE_CONFIG);
    this.cameraStore = injector.get(CameraStoreService);
    this.engineDiscovery = injector.get(EngineDiscoveryService);
    this.engineStatus = injector.get(EngineStatusService);
    this.streamProbe = injector.get(StreamProbeService);
    this.geoDatasets = injector.get(GeoDatasetsService);
    this.placeSearch = injector.get(PlaceSearchService);
    this.geoIndex = injector.get(GeoIndexService);
    this.drawerStore = injector.get(MapDrawerStore);
  }
}
