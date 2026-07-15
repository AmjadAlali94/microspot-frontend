import { Component, EventEmitter, Injector, Output } from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';

// Dumb HUD: top cards (Observation / Detection Engine → detection log / Alerts),
// left rail (search, incidents, cameras, employees, devices), bottom patrol
// cards (M01/M02 → robots), zoom widget. Markup ported verbatim from
// pages/map.html hud-top/hud-right/hud-bottom/zoom-ctrl. Decorative buttons
// (Incidents/Employees/Devices) stay as-is (legacy).
@Component({
  selector: 'app-map-hud',
  templateUrl: './map-hud.component.html',
  styleUrls: ['./map-hud.component.scss'],
  standalone: false,
})
export class MapHudComponent extends BaseComponent {
  @Output() zoomInClick = new EventEmitter<void>();
  @Output() zoomOutClick = new EventEmitter<void>();
  @Output() searchClick = new EventEmitter<void>();
  @Output() camerasClick = new EventEmitter<void>();
  @Output() detectionClick = new EventEmitter<void>();
  @Output() patrolClick = new EventEmitter<void>();

  constructor(injector: Injector) {
    super(injector);
  }
}
