// libs/micropolis/src/lib/modules/dashboard/core/dash-backdrop.controller.ts
// The dashboard's live map backdrop. In the legacy app the dashboard was a
// transparent overlay ABOVE the home map (map.html #dashboard hash view) —
// the frosted-glass panels blur real map pixels and flyTo targets land in
// the visible slice right of the table drawer (dashboard.js
// _updateDashMapPadding). The dashboard is its own standalone app now
// (Amjad 2026-07-13), so it owns a plain Mapbox instance with the same
// start pose as the home map (map-shell.controller: CENTER/10.5/35/-18).
// Framework-free imperative controller (wizard pick-map pattern).
import mapboxgl from 'mapbox-gl';

const CENTER: [number, number] = [55.2744, 25.1972];

export class DashBackdropController {
  private map: mapboxgl.Map | null = null;

  init(host: HTMLElement, token: string, styleUrl: string): void {
    mapboxgl.accessToken = token;
    this.map = new mapboxgl.Map({
      container: host,
      style: styleUrl,
      center: CENTER,
      zoom: 10.5,
      pitch: 35,
      bearing: -18,
      attributionControl: false,
    });
  }

  /** legacy selectRecordOnMap → clickBuildingRow flyTo */
  flyTo(
    lng: number,
    lat: number,
    zoom = 15.5,
    opts?: { pitch?: number }
  ): void {
    try {
      this.map?.flyTo({
        center: [lng, lat],
        zoom,
        ...(opts?.pitch != null ? { pitch: opts.pitch } : {}),
        duration: 1100,
      });
    } catch {
      /* map torn down */
    }
  }

  /** legacy _updateDashMapPadding: keep flyTo targets right of the drawer. */
  setPadding(p: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  }): void {
    try {
      this.map?.setPadding(p);
    } catch {
      /* map torn down */
    }
  }

  resize(): void {
    try {
      this.map?.resize();
    } catch {
      /* map torn down */
    }
  }

  destroy(): void {
    try {
      this.map?.remove();
    } catch {
      /* already gone */
    }
    this.map = null;
  }
}
