import {
  AfterViewInit,
  Component,
  Injector,
  OnDestroy,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { API_SERVICE_CONFIG } from '../../../shared-module/services/http-services/api-service.service';
import { IApiServiceConfig } from '../../../shared-module/models/interfaces/i-api-service-config.interface';
import { RobotsPageController } from '../../core/robots-page.controller';
import { installRafShim, uninstallRafShim } from '../../../../utils/raf-shim';

// The robots demo is ONE cohesive imperative artifact (Mapbox + Three + a single
// simulation clock). The template carries the legacy markup verbatim; all logic
// lives in RobotsPageController (near-verbatim port) — see DECOMPOSITION.md §0
// and the consolidation note in MIGRATION-STATUS.md.
@Component({
  selector: 'lib-robots',
  standalone: false,
  templateUrl: './robots.component.html',
  styleUrls: ['./robots.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class RobotsComponent
  extends BaseComponent
  implements AfterViewInit, OnDestroy
{
  private controller: RobotsPageController | null = null;
  private config: IApiServiceConfig;

  constructor(injector: Injector) {
    super(injector);
    this.config = injector.get(API_SERVICE_CONFIG);
  }

  ngAfterViewInit(): void {
    const host = document.querySelector('.robots-screen') as HTMLElement;
    // outside the Angular zone: the page runs its own rAF clock + Mapbox events —
    // change detection has nothing to react to here. The shim's 33ms worker must
    // also live outside the zone, or every worker message ticks change detection.
    this.ngZone.runOutsideAngular(() => {
      installRafShim(); // hidden-tab keepalive, route-scoped (D1)
      this.controller = new RobotsPageController(
        host,
        this.config.MapBoxToken || '',
        (k: string) => this.getWordTranslate(k)
      );
      this.controller.init();
    });
  }

  override ngOnDestroy(): void {
    if (this.controller) {
      this.controller.destroy();
      this.controller = null;
    }
    uninstallRafShim();
    super.ngOnDestroy();
  }
}
