// libs/micropolis/src/lib/modules/auth/core/base/base-auth.component.ts
// §6.5 feature-scoped base — wires the feature services via injector.get(...).
import { Component, Injector } from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { BootStatusService } from '../../services/boot-status.service';
import { EngineDiscoveryService } from '../../../shared-module/services/engine-discovery.service';

@Component({ standalone: false, template: '' })
export class BaseAuthComponent extends BaseComponent {
  public bootStatus: BootStatusService;
  public engineDiscovery: EngineDiscoveryService;

  constructor(injector: Injector) {
    super(injector);
    this.bootStatus = injector.get(BootStatusService);
    this.engineDiscovery = injector.get(EngineDiscoveryService);
  }
}
