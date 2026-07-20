import { Injectable, Injector } from '@angular/core';
import { GeoDatasetsService } from '../../shared-module/services/geo-datasets.service';
import {
  FakeCamTuple,
  FakeCameraService,
} from '../../shared-module/services/fake-camera.service';
import { GeoIndexService } from './geo-index.service';
import { TreeCamRecord } from '../core/models/map-tree.model';
import { BuildingPlans } from '../../camera-wizard/core/models/camera.model';
import { syntheticTowerPlans } from '../core/synthetic-plans';

// The dummy fleet (v1105–v1106): 151,852 frontend-only cameras expanded
// LAZILY once from `public/geo/cameras-dummy.json` (the legacy
// `window._DUMMY_CAMS` payload as a pure-JSON lazy asset — gate-6 geo
// idiom). ENGINE-BLIND BY CONSTRUCTION: records never enter the camera
// store, never sync, never POST /start (plays go through the popup's noAi
// path). The dataset is OPTIONAL — fetch/parse failure resolves an empty
// fleet and the app runs on real cameras alone.

interface DummyPayload {
  _meta?: { total?: number };
  streams?: { road?: string[]; beach?: string[]; indoor?: string[] };
  bld?: Array<[number | string, number | string, number, number, number[]]>;
  road?: Array<[number | string, number | string, [number, number][]]>;
  out?: Array<
    [number | string, number, number | string, string, [number, number][]]
  >;
}

/** legacy _dmVenueIcon — Tabler icon per outdoor venue category. */
export function venueIcon(cat: number): string {
  return (
    [
      'ti-trees',
      'ti-mood-kid',
      'ti-ball-football',
      'ti-beach',
      'ti-square',
      'ti-parking',
      'ti-map-pin',
    ][cat] || 'ti-map-pin'
  );
}

@Injectable({ providedIn: 'root' })
export class FleetService {
  private geoDatasets: GeoDatasetsService;
  private geoIndex: GeoIndexService;
  private loadP: Promise<TreeCamRecord[]> | null = null;
  private cams: TreeCamRecord[] = [];
  private byId: Record<string, TreeCamRecord> = {};
  // per-tower floor camera counts + the indoor stream — for the tower journey's
  // synthetic plans (legacy _dmBldRow + _dmSyntheticPlans). Cached per gId.
  private bldCounts: Record<string, number[]> = {};
  private indoorStream = '';
  private synCache: Record<string, BuildingPlans | null> = {};

  private fakeCams: FakeCameraService;

  constructor(injector: Injector) {
    this.geoDatasets = injector.get(GeoDatasetsService);
    this.geoIndex = injector.get(GeoIndexService);
    this.fakeCams = injector.get(FakeCameraService);
  }

  /** Expanded records — [] until load() resolves (or when it failed). */
  get records(): TreeCamRecord[] {
    return this.cams;
  }

  find(id: string): TreeCamRecord | null {
    return this.byId[id] || null;
  }

  /**
   * Synthetic floor plans for a dummy tower (legacy _dmSyntheticPlans, cached).
   * Returns null for a gId that is not a fleet tower — the caller keeps the
   * real plans. Registered into CameraStoreService as the home-plans provider.
   */
  syntheticPlansFor(gId: string): BuildingPlans | null {
    const key = String(gId);
    if (key in this.synCache) return this.synCache[key];
    const counts = this.bldCounts[key];
    const syn = counts ? syntheticTowerPlans(counts, this.indoorStream) : null;
    this.synCache[key] = syn;
    return syn;
  }

  load(): Promise<TreeCamRecord[]> {
    if (this.loadP) return this.loadP;
    this.loadP = this.expand().catch(() => {
      // optional dataset (legacy script-tag onerror nulled it)
      this.cams = [];
      this.byId = {};
      return this.cams;
    });
    return this.loadP;
  }

  /** DB-FIRST (Amjad 2026-07-14): the fleet lives in the fake_cameras table
   *  now — the dashboard's "Fake cameras" tab manages it, so a delete there
   *  disappears here on the next load. Falls back to the legacy static
   *  expansion when the backend is unreachable or the table is empty. */
  private async expand(): Promise<TreeCamRecord[]> {
    await Promise.all([
      this.geoDatasets.loadBuildings(),
      this.geoIndex.load(),
      this.geoDatasets.loadRoadsIndex().catch(() => undefined),
    ]);
    try {
      const rows = await this.fakeCams.dataset();
      if (rows.length) return this.fromDb(rows);
    } catch {
      /* backend down — static fallback below keeps the map alive */
    }
    return this.fromStatic();
  }

  /** Expanded DB rows → the SAME TreeCamRecords the static path builds;
   *  per-tower floor counts rebuild from the rows so the tower journey's
   *  synthetic plans track deletions too. */
  private async fromDb(rows: FakeCamTuple[]): Promise<TreeCamRecord[]> {
    const buildings = await this.geoDatasets.loadBuildings();
    const bidx: Record<string, string> = {};
    for (const b of buildings) bidx[String(b.gId)] = b.name;
    const an = (ac: string) => this.geoIndex.areaName(ac);
    const out: TreeCamRecord[] = [];
    const counts: Record<string, number[]> = {};
    let indoorStream = '';
    for (const r of rows) {
      const kind = r[1];
      const ac = String(r[3] ?? '');
      const aName = an(ac);
      if (kind === 'in') {
        const gId = String(r[4] ?? '');
        const floor = r[5] ?? 1;
        const bName = bidx[gId] || 'Tower ' + gId;
        if (!indoorStream && r[14]) indoorStream = r[14];
        const arr = counts[gId] || (counts[gId] = []);
        while (arr.length < floor) arr.push(0);
        arr[floor - 1]++;
        const cam: TreeCamRecord = {
          id: r[0],
          dummy: true,
          type: 'in',
          name: r[2],
          areaCode: ac,
          areaName: aName,
          gId,
          bName,
          bLng: r[6] ?? undefined,
          bLat: r[7] ?? undefined,
          floor,
          stream: r[14] || '',
        };
        cam.q = (cam.name + ' ' + bName + ' ' + aName).toLowerCase();
        out.push(cam);
      } else if (kind === 'st') {
        const rId = String(r[8] ?? '');
        const rName = this.geoDatasets.roadName(rId) || 'Road';
        const cam: TreeCamRecord = {
          id: r[0],
          dummy: true,
          type: 'st',
          name: r[2],
          areaCode: ac,
          areaName: aName,
          rId,
          roadName: rName,
          lng: r[9] ?? undefined,
          lat: r[10] ?? undefined,
          stream: r[14] || '',
        };
        cam.q = (cam.name + ' ' + rName + ' ' + aName).toLowerCase();
        out.push(cam);
      } else {
        const vName = r[13] || 'Outdoor';
        const cam: TreeCamRecord = {
          id: r[0],
          dummy: true,
          type: 'out',
          name: r[2],
          areaCode: ac,
          areaName: aName,
          vIdx: r[11] ?? undefined,
          cat: r[12] ?? undefined,
          venue: vName,
          lng: r[9] ?? undefined,
          lat: r[10] ?? undefined,
          stream: r[14] || '',
        };
        cam.q = (cam.name + ' ' + vName + ' ' + aName).toLowerCase();
        out.push(cam);
      }
    }
    this.bldCounts = counts;
    this.indoorStream = indoorStream;
    this.synCache = {};
    this.cams = out;
    const byId: Record<string, TreeCamRecord> = {};
    for (const c of out) byId[c.id] = c;
    this.byId = byId;
    return out;
  }

  /** legacy _dummyCams — one-time expansion with baked search haystacks. */
  private async fromStatic(): Promise<TreeCamRecord[]> {
    const [payload, buildings] = await Promise.all([
      fetch('/geo/cameras-dummy.json').then((r) => {
        if (!r.ok) throw new Error('dummy dataset missing');
        return r.json() as Promise<DummyPayload>;
      }),
      this.geoDatasets.loadBuildings(),
      this.geoIndex.load(),
      // road names resolve from the light roads index (legacy boot-loaded
      // _ROADS_BY_AREA; the drawer fetches this for search anyway)
      this.geoDatasets.loadRoadsIndex().catch(() => undefined),
    ]);
    const S = payload.streams || {};
    this.indoorStream = (S.indoor || [])[0] || ''; // tower journey synthetic cams
    const stream = (kind: string, cat: number, i: number): string => {
      if (kind === 'bld') return (S.indoor || [])[0] || '';
      if (kind === 'out' && cat === 3) {
        const b = S.beach || [];
        return b[i % (b.length || 1)] || '';
      }
      const r = S.road || [];
      return r[i % (r.length || 1)] || '';
    };
    const bidx: Record<string, string> = {};
    for (const b of buildings) bidx[String(b.gId)] = b.name;
    const an = (ac: string) => this.geoIndex.areaName(ac);
    const out: TreeCamRecord[] = [];

    for (const row of payload.bld || []) {
      const gId = String(row[0]),
        ac = String(row[1]),
        lng = row[2],
        lat = row[3],
        counts = row[4] || [];
      const bName = bidx[gId] || 'Tower ' + gId;
      const aName = an(ac);
      this.bldCounts[gId] = counts; // tower journey (synthetic plans)
      for (let f = 0; f < counts.length; f++) {
        for (let k = 0; k < counts[f]; k++) {
          const cam: TreeCamRecord = {
            id: 'dm-b-' + gId + '-' + (f + 1) + '-' + k,
            dummy: true,
            type: 'in',
            name: 'Cam ' + (f + 1) + '-' + (k + 1),
            areaCode: ac,
            areaName: aName,
            gId,
            bName,
            bLng: lng,
            bLat: lat,
            floor: f + 1,
            stream: stream('bld', 0, k),
          };
          cam.q = (cam.name + ' ' + bName + ' ' + aName).toLowerCase();
          out.push(cam);
        }
      }
    }
    for (const row of payload.road || []) {
      const rId = String(row[0]),
        ac = String(row[1]),
        pts = row[2] || [];
      const rName = this.geoDatasets.roadName(rId) || 'Road';
      const aName = an(ac);
      for (let i = 0; i < pts.length; i++) {
        const cam: TreeCamRecord = {
          id: 'dm-r-' + rId + '-' + i,
          dummy: true,
          type: 'st',
          name: 'Cam ' + (i + 1),
          areaCode: ac,
          areaName: aName,
          rId,
          roadName: rName,
          lng: pts[i][0],
          lat: pts[i][1],
          stream: stream('road', 0, i),
        };
        cam.q = (cam.name + ' ' + rName + ' ' + aName).toLowerCase();
        out.push(cam);
      }
    }
    const venues = payload.out || [];
    for (let vi = 0; vi < venues.length; vi++) {
      const row = venues[vi];
      const cat = row[1],
        ac = String(row[2]),
        vName = row[3] || 'Outdoor',
        pts = row[4] || [];
      const aName = an(ac);
      for (let i = 0; i < pts.length; i++) {
        const cam: TreeCamRecord = {
          id: 'dm-o-' + vi + '-' + i,
          dummy: true,
          type: 'out',
          name: 'Cam ' + (i + 1),
          areaCode: ac,
          areaName: aName,
          vIdx: vi,
          cat,
          venue: vName,
          lng: pts[i][0],
          lat: pts[i][1],
          stream: stream('out', cat, i),
        };
        cam.q = (cam.name + ' ' + vName + ' ' + aName).toLowerCase();
        out.push(cam);
      }
    }
    this.cams = out;
    const byId: Record<string, TreeCamRecord> = {};
    for (const c of out) byId[c.id] = c;
    this.byId = byId;
    return out;
  }
}
