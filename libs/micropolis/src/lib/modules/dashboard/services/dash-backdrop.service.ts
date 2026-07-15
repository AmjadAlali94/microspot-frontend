// libs/micropolis/src/lib/modules/dashboard/services/dash-backdrop.service.ts
// Bridge between the shell-owned backdrop map controller and the category
// screens (row click → flyTo; drawer geometry → map padding). The shell
// registers/unregisters the controller; children only ever talk to this.
import { Injectable } from '@angular/core';
import { DashBackdropController } from '../core/dash-backdrop.controller';

@Injectable({ providedIn: 'root' })
export class DashBackdropService {
  private ctrl: DashBackdropController | null = null;

  register(ctrl: DashBackdropController | null): void {
    this.ctrl = ctrl;
  }

  flyTo(
    lng: number,
    lat: number,
    zoom = 15.5,
    opts?: { pitch?: number }
  ): void {
    this.ctrl?.flyTo(lng, lat, zoom, opts);
  }

  /** legacy _updateDashMapPadding — measure the floating drawer and pad the
   *  map so flyTo targets center in the visible slice to its right. Deferred
   *  260ms after layout-changing toggles (the panels transition 0.22s). */
  updatePadding(defer = false): void {
    const apply = () => {
      const drawer = document.querySelector(
        '.dash-screen .dash-split-left'
      ) as HTMLElement | null;
      const left = drawer
        ? Math.max(16, drawer.getBoundingClientRect().right + 16)
        : 16;
      this.ctrl?.setPadding({ top: 60, bottom: 16, left, right: 16 });
    };
    if (defer) setTimeout(apply, 260);
    else apply();
  }

  resize(): void {
    this.ctrl?.resize();
  }
}
