// libs/micropolis/src/lib/modules/map/services/building-model.service.ts
// Building footprint model loader — Angular port of legacy `_bldHomeModel`
// (scripts/dash-building3d.js 2082-2125): full footprint query (tile-settle
// retries), local-metre conversion, height-bucket merge, saved dashboard
// overrides, floors derivation, per-gId cache.
//
// Ghost surroundings are deliberately NOT cached here — the stage queries
// them fresh on every open (v1074 rule) via ghostSurroundings() in
// core/building-query.ts.
import { Injectable } from '@angular/core';
import type mapboxgl from 'mapbox-gl';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';
import { BuildingModel, BuildingPart } from '../core/models/building.model';
import {
  computeFloorCount,
  featuresCentroid,
  featuresToLocalPolygons,
  mergePartsByHeight,
  queryBuildingFeaturesAt,
} from '../core/building-query';

/** localStorage keys — VERBATIM legacy (dashboard viewer's saved edits). */
const FLOORS_KEY = 'microspot_bld_floors';
const EDITS_KEY = 'microspot_building_edits_v1';

@Injectable({ providedIn: 'root' })
export class BuildingModelService {
  private cache = new Map<string, BuildingModel>();

  constructor(private geoDatasets: GeoDatasetsService) {}

  /**
   * Resolve the building model at (lng, lat) for gId. Mirrors legacy
   * `_bldHomeModel`: up to 5 query attempts 400ms apart (each attempt
   * itself retries 15×100ms for tile settle), noFly=true — the badge
   * click's glide is the ONLY camera move (v1089). Null on failure
   * (failures are NOT cached — a later open retries).
   */
  /** Cache-only accessor — the plan-editor route (no live map) uses this;
   *  a miss means the user deep-linked without visiting the map first (G3:
   *  the hidden query-map fallback lands later; until then show the honest
   *  open-from-the-map state). */
  cached(gId: string): BuildingModel | null {
    return this.cache.get(String(gId)) || null;
  }

  async load(
    map: mapboxgl.Map,
    gId: string,
    lng: number,
    lat: number
  ): Promise<BuildingModel | null> {
    const key = String(gId);
    const hit = this.cache.get(key);
    if (hit) return hit;
    try {
      let feats: Awaited<ReturnType<typeof queryBuildingFeaturesAt>> = null;
      for (let a = 0; a < 5; a++) {
        feats = await queryBuildingFeaturesAt(map, lng, lat, true);
        if (feats && feats.length) break;
        await new Promise((r) => setTimeout(r, 400));
      }
      if (!feats || !feats.length) return null;
      const origin = featuresCentroid(feats);
      if (!origin) return null;
      let polys: BuildingPart[] = featuresToLocalPolygons(feats, origin);
      if (!polys.length) return null;
      try {
        polys = mergePartsByHeight(polys);
      } catch {
        /* keep raw parts — legacy safety */
      }
      let maxH = polys.reduce((m, p) => Math.max(m, p.height), 0) || 30;

      // the dashboard's saved height edit + floor-count override win,
      // exactly like legacy openDashBuilding3D / _bldHomeModel.
      try {
        const be = JSON.parse(localStorage.getItem(EDITS_KEY) || '{}');
        const mod = be && be.modified && be.modified[key];
        if (mod && typeof mod.maxH === 'number' && mod.maxH > 0) {
          maxH = mod.maxH;
          polys.forEach((p) => {
            p.height = mod.maxH;
          });
        }
      } catch {
        /* corrupt edits blob — ignore */
      }
      let fc: number | null = null;
      try {
        const fl = JSON.parse(localStorage.getItem(FLOORS_KEY) || '{}');
        const v = fl[key];
        if (typeof v === 'number' && v >= 1) fc = v;
      } catch {
        /* corrupt floors blob — ignore */
      }

      const name = await this.buildingName(key);
      const model: BuildingModel = {
        gId: key,
        name,
        polys,
        maxH,
        floorCount: fc || computeFloorCount(maxH),
        origin,
      };
      this.cache.set(key, model);
      return model;
    } catch (e) {
      console.warn('[bldp] home model failed:', (e as Error)?.message);
      return null;
    }
  }

  /** Cached model without querying (panel re-renders between syncs). */
  get(gId: string): BuildingModel | null {
    return this.cache.get(String(gId)) || null;
  }

  /** Display name from the buildings dataset ('' when unnamed/unknown). */
  private async buildingName(gId: string): Promise<string> {
    try {
      const buildings = await this.geoDatasets.loadBuildings();
      const b = buildings.find((x) => String(x.gId) === gId);
      return (b && b.name) || '';
    } catch {
      return '';
    }
  }
}
