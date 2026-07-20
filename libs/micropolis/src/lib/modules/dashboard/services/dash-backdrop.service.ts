// libs/micropolis/src/lib/modules/dashboard/services/dash-backdrop.service.ts
// Bridge between the shell-owned backdrop map controller and the category
// screens (row click → flyTo; drawer geometry → map padding). The shell
// registers/unregisters the controller; children only ever talk to this.
//
// The map is a full-screen live backdrop again (Amjad 2026-07-15): the table
// is its own self-contained card and the map sits behind/right of it — the two
// are SEPARATE, not merged into one container.
import { Injectable } from '@angular/core';
import type mapboxgl from 'mapbox-gl';
import {
  BuildingModelDoc,
  DashBackdropController,
} from '../core/dash-backdrop.controller';

@Injectable({ providedIn: 'root' })
export class DashBackdropService {
  private ctrl: DashBackdropController | null = null;

  /** the live backdrop map (or null before the shell registers) — the 3D
   *  viewer queries the REAL footprint from its tiles (legacy flow). */
  get mapInstance(): mapboxgl.Map | null {
    return this.ctrl?.mapInstance ?? null;
  }

  private pendingBldHandlers:
    | Parameters<DashBackdropController['setBuildingHandlers']>[0]
    | null = null;

  private pendingRoadHandlers:
    | Parameters<DashBackdropController['setRoadHandlers']>[0]
    | null = null;
  private pendingOutdoorHandlers:
    | Parameters<DashBackdropController['setOutdoorHandlers']>[0]
    | null = null;

  register(ctrl: DashBackdropController | null): void {
    this.ctrl = ctrl;
    if (ctrl && this.pendingBldHandlers) {
      ctrl.setBuildingHandlers(this.pendingBldHandlers);
      this.pendingBldHandlers = null;
    }
    if (ctrl && this.pendingRoadHandlers) {
      ctrl.setRoadHandlers(this.pendingRoadHandlers);
      this.pendingRoadHandlers = null;
    }
    if (ctrl && this.pendingOutdoorHandlers) {
      ctrl.setOutdoorHandlers(this.pendingOutdoorHandlers);
      this.pendingOutdoorHandlers = null;
    }
  }

  // ── roads/outdoor ↔ table interactivity passthroughs ──
  setRoadHandlers(
    h: Parameters<DashBackdropController['setRoadHandlers']>[0]
  ): void {
    if (this.ctrl) this.ctrl.setRoadHandlers(h);
    else this.pendingRoadHandlers = h;
  }
  setInteractiveRoads(features: GeoJSON.Feature[]): void {
    this.ctrl?.setInteractiveRoads(features);
  }
  selectRoad(features: GeoJSON.Feature[], fit: boolean): void {
    this.ctrl?.selectRoad(features, fit);
  }
  clearRoadSelection(): void {
    this.ctrl?.clearRoadSelection();
  }
  setOutdoorHandlers(
    h: Parameters<DashBackdropController['setOutdoorHandlers']>[0]
  ): void {
    if (this.ctrl) this.ctrl.setOutdoorHandlers(h);
    else this.pendingOutdoorHandlers = h;
  }
  setInteractiveOutdoor(features: GeoJSON.Feature[]): void {
    this.ctrl?.setInteractiveOutdoor(features);
  }
  selectOutdoor(features: GeoJSON.Feature[], fit: boolean): void {
    this.ctrl?.selectOutdoor(features, fit);
  }
  clearOutdoorSelection(): void {
    this.ctrl?.clearOutdoorSelection();
  }

  /** Buildings-tab map interaction (hover glow + click→row pick). The table
   *  registers on init and clears on destroy; registration before the shell
   *  mounts the controller is buffered. */
  setBuildingHandlers(
    h: Parameters<DashBackdropController['setBuildingHandlers']>[0]
  ): void {
    if (this.ctrl) this.ctrl.setBuildingHandlers(h);
    else this.pendingBldHandlers = h;
  }

  /** yellow-select the footprint at a record's coordinates (row → map).
   *  onDone gets the selection's model document for persistence. */
  selectBuildingAt(
    lng: number,
    lat: number,
    onDone?: (model: BuildingModelDoc | null) => void
  ): void {
    if (this.ctrl) this.ctrl.selectBuildingAt(lng, lat, onDone);
    else onDone?.(null);
  }

  /** the current selection as a 3D-model document (yellow halo envelope). */
  getSelectionModel(): BuildingModelDoc | null {
    return this.ctrl?.getSelectionModel() ?? null;
  }

  /** render a stored DB model as the selected yellow (DB wins over tiles). */
  applyStoredModel(model: BuildingModelDoc): void {
    this.ctrl?.applyStoredModel(model);
  }

  clearBuildingSelection(): void {
    this.ctrl?.clearBuildingSelection();
  }

  flyTo(
    lng: number,
    lat: number,
    zoom = 15.5,
    opts?: { pitch?: number }
  ): void {
    this.ctrl?.flyTo(lng, lat, zoom, opts);
  }

  /** draw an area boundary on the backdrop in `color` (Areas tab). */
  drawBoundary(
    features: GeoJSON.Feature[],
    color: string,
    center?: [number, number],
    zoom?: number
  ): void {
    this.ctrl?.drawBoundary(features, color, center, zoom);
  }

  /** live-recolour the visible boundary (edit-colour feedback). */
  setBoundaryColor(color: string): void {
    this.ctrl?.setBoundaryColor(color);
  }

  clearBoundary(): void {
    this.ctrl?.clearBoundary();
  }

  /** legacy _updateDashMapPadding — measure the floating drawer and pad the
   *  map so flyTo targets land in the visible slice to its right. Deferred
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
