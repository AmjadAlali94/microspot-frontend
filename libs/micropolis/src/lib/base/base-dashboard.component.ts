// libs/micropolis/src/lib/base/base-dashboard.component.ts
import { Component, Injector } from '@angular/core';
import { BaseComponent } from './base.component';

/**
 * Base for dashboard / pure display screens (§10.1).
 * Feature-agnostic — dashboard-specific shared services are resolved by
 * feature-scoped subclasses via `injector.get(...)`.
 */
@Component({ standalone: false, template: '' })
export class BaseDashboardComponent extends BaseComponent {
  constructor(injector: Injector) {
    super(injector);
  }
}
