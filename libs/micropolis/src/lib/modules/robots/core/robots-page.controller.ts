/* Near-VERBATIM port of the robots-missions.html module script (lines 1403-2313).
   Structure and behaviour mirror the legacy 1:1 (see robots/DECOMPOSITION.md §3);
   the only changes: npm imports, host-scoped DOM lookups, absolute asset paths,
   full teardown via destroy(), and the two D2 bug fixes. Kept imperative on
   purpose — Mapbox/Three must not be made reactive (playbook rule). */
import mapboxgl from 'mapbox-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MISSION_ROUTE } from './mission-route';

interface Robot {
  id: string;
  name: string;
  state: string;
  signal: number;
  mbps: number;
  battery: number | null;
  coords?: [number, number];
  operator?: string;
  progress?: number;
}

const ROBOTS: Robot[] = [
  {
    id: 'hq1',
    name: 'HQ-1',
    state: 'mission',
    signal: 4,
    mbps: 27,
    battery: 11,
  },
  {
    id: 'hq2',
    name: 'HQ-2',
    state: 'standby',
    signal: 4,
    mbps: 31,
    battery: 96,
    coords: [55.2652, 25.2028],
  },
  {
    id: 'hq3',
    name: 'HQ-3',
    state: 'maintenance',
    signal: 2,
    mbps: 4,
    battery: null,
    coords: [55.2591, 25.1996],
  },
  {
    id: 'hq4',
    name: 'HQ-4',
    state: 'freedrive',
    signal: 4,
    mbps: 24,
    battery: 75,
    operator: '@Sam_simth',
    coords: [55.2665, 25.2007],
  },
  {
    id: 'hq5',
    name: 'HQ-5',
    state: 'emergency',
    signal: 3,
    mbps: 12,
    battery: 2,
    coords: [55.2621, 25.1988],
  },
  {
    id: 'hq6',
    name: 'HQ-6',
    state: 'paused',
    signal: 4,
    mbps: 22,
    battery: 11,
    progress: 67,
    coords: [55.2585, 25.2046],
  },
  {
    id: 'hq7',
    name: 'HQ-7',
    state: 'charging',
    signal: 3,
    mbps: 9,
    battery: 32,
    coords: [55.2596, 25.1993],
  },
  {
    id: 'hq8',
    name: 'HQ-8',
    state: 'keyoff',
    signal: 0,
    mbps: 0,
    battery: null,
    coords: [55.2646, 25.2054],
  },
];

// State labels are i18n (see robots.vocab ROBOTS.STATE.*), resolved at build
// points via the threaded translate fn; only the untranslatable badge icon +
// colour class live here.
const STATE_META: Record<string, { badge: string; badgeClass: string }> = {
  mission: { badge: 'ti-repeat', badgeClass: 'blue' },
  standby: { badge: 'ti-check', badgeClass: 'green' },
  maintenance: { badge: 'ti-tool', badgeClass: 'amber' },
  freedrive: { badge: 'ti-steering-wheel', badgeClass: 'green' },
  emergency: { badge: 'ti-alert-triangle', badgeClass: 'red' },
  paused: { badge: 'ti-player-pause', badgeClass: 'gray' },
  charging: { badge: 'ti-bolt', badgeClass: 'amber' },
  keyoff: { badge: 'ti-key', badgeClass: 'dark' },
};

export class RobotsPageController {
  private cleanups: (() => void)[] = [];
  private destroyed = false;

  constructor(
    private host: HTMLElement,
    private token: string,
    private t: (key: string) => string
  ) {}

  destroy(): void {
    this.destroyed = true;
    this.cleanups.reverse().forEach((fn) => {
      try {
        fn();
      } catch {
        /* teardown */
      }
    });
    this.cleanups = [];
  }

  init(): void {
    const host = this.host;
    const dead = () => this.destroyed;
    const onCleanup = (fn: () => void) => this.cleanups.push(fn);
    const $id = (id: string) => host.querySelector('#' + id) as HTMLElement;
    const MAPBOX_TOKEN = this.token;
    const ASSETS = '/robots-assets';
    // `tr` (not `t`) on purpose: the HIST block below uses `t` as a local time
    // variable, which would shadow the translate fn inside its functions.
    const tr = this.t;
    const stateLabel = (st: string) => tr('ROBOTS.STATES.' + st.toUpperCase());

    /* ── SIM: the single source of truth (verbatim maths) ── */
    const SIM = (() => {
      const route = MISSION_ROUTE;
      const DEG = Math.PI / 180;
      const M_PER_LON = 111320 * Math.cos(25.202 * DEG);
      const M_PER_LAT = 111320;
      const cum = [0];
      for (let i = 1; i < route.length; i++) {
        const dx = (route[i][0] - route[i - 1][0]) * M_PER_LON;
        const dy = (route[i][1] - route[i - 1][1]) * M_PER_LAT;
        cum.push(cum[i - 1] + Math.hypot(dx, dy));
      }
      const LOOP_M = cum[cum.length - 1] || 1;
      const LAPS_TOTAL = 6;
      const MISSION_M = LOOP_M * LAPS_TOTAL;
      const SPEED = 1.35;
      const START_FRAC = 0.67;
      const BATT_START = 11,
        BATT_END = 6;
      let missionNo = 1;
      let baseDist = MISSION_M * START_FRAC;
      let t0 = performance.now();

      function posAt(dist: number) {
        const d = ((dist % LOOP_M) + LOOP_M) % LOOP_M;
        let lo = 0,
          hi = cum.length - 1;
        while (lo < hi - 1) {
          const mid = (lo + hi) >> 1;
          if (cum[mid] <= d) lo = mid;
          else hi = mid;
        }
        const segLen = cum[hi] - cum[lo] || 1;
        const f = (d - cum[lo]) / segLen;
        const a = route[lo],
          b = route[hi];
        const lng = a[0] + (b[0] - a[0]) * f;
        const lat = a[1] + (b[1] - a[1]) * f;
        const dx = (b[0] - a[0]) * M_PER_LON;
        const dy = (b[1] - a[1]) * M_PER_LAT;
        const bearing = (Math.atan2(dx, dy) / DEG + 360) % 360;
        return { lng, lat, bearing };
      }

      function snap() {
        const elapsed = (performance.now() - t0) / 1000;
        let dist = baseDist + elapsed * SPEED;
        if (dist >= MISSION_M) {
          missionNo++;
          baseDist = 0;
          t0 = performance.now();
          dist = 0;
        }
        const p = dist / MISSION_M;
        const lap = Math.min(LAPS_TOTAL, Math.floor(dist / LOOP_M) + 1);
        const battery = Math.max(
          BATT_END,
          Math.round((BATT_START - (BATT_START - BATT_END) * p) * 10) / 10
        );
        return {
          pos: posAt(dist),
          dist,
          p,
          lap,
          lapsTotal: LAPS_TOTAL,
          missionM: MISSION_M,
          loopM: LOOP_M,
          durS: dist / SPEED,
          totalS: MISSION_M / SPEED,
          battery: Math.round(battery),
          needed: Math.max(1, Math.ceil((1 - p) * 10)),
          missionNo,
        };
      }
      return { route, snap, posAt, LOOP_M, MISSION_M, LAPS_TOTAL };
    })();

    /* ── DOM refs (host-scoped; ids come from the component template) ── */
    const frame = host.querySelector('.frame') as HTMLElement;
    const hud = $id('hud');
    const cardsEl = $id('cards');
    const drawerTitle = $id('drawer-title');
    const drawerBody = $id('drawer-body');
    const drawerAction = $id('drawer-action');
    const viewer = $id('viewer');
    const navprev = $id('navprev');
    const navprevType = $id('navprev-type');
    const navprevName = $id('navprev-name');
    const navprevBar = $id('navprev-bar');
    const navprevIdleText = $id('navprev-idle-text');

    /* ── dead-map watchdog + memoized style fetch (verbatim) ── */
    const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11';
    const guardTimers = new Set<ReturnType<typeof setTimeout>>();
    onCleanup(() => guardTimers.forEach((t) => clearTimeout(t)));
    function guardMapBoot(
      getMap: () => mapboxgl.Map | null,
      didLoad: () => boolean,
      rebuild: (attempt: number) => void,
      attempt: number
    ) {
      const t = setTimeout(() => {
        guardTimers.delete(t);
        if (dead() || didLoad() || attempt >= 4) return;
        try {
          const m = getMap();
          if (m) m.remove();
        } catch {
          /* wedged */
        }
        rebuild(attempt + 1);
      }, 15000 + attempt * 5000);
      guardTimers.add(t);
    }

    let _stylePromise: Promise<any> | null = null;
    function getStyleJSON(): Promise<any> {
      if (_stylePromise) return _stylePromise;
      _stylePromise = (async () => {
        const url = `https://api.mapbox.com/styles/v1/mapbox/dark-v11?access_token=${MAPBOX_TOKEN}`;
        for (let i = 0; i < 3; i++) {
          try {
            const r: any = await Promise.race([
              fetch(url),
              new Promise((_, rej) =>
                setTimeout(() => rej(new Error('timeout')), 8000)
              ),
            ]);
            if (r.ok) return await r.json();
          } catch {
            /* retry */
          }
          await new Promise((res) => setTimeout(res, 1200));
        }
        return DARK_STYLE;
      })();
      return _stylePromise;
    }

    let selectedId = 'hq1';
    let robotMap: mapboxgl.Map | null = null,
      navMap: mapboxgl.Map | null = null;
    let calloutMarker: mapboxgl.Marker | null = null;
    let calloutName: HTMLElement | null = null,
      calloutBatt: HTMLElement | null = null;
    const markers: Record<string, mapboxgl.Marker> = {};
    let navRobotMarker: mapboxgl.Marker | null = null;
    let followHq1 = true;

    const fmtKm = (m: number) => (m / 1000).toFixed(2) + ' km';
    const fmtKm1 = (m: number) => (m / 1000).toFixed(1) + ' km';
    const fmtHMS = (s: number) => {
      s = Math.max(0, Math.floor(s));
      const h = String(Math.floor(s / 3600)).padStart(2, '0');
      const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return `${h}:${m}:${ss}`;
    };
    const battIcon = (b: number | null) => {
      if (b == null) return 'ti-battery-off';
      if (b <= 15) return 'ti-battery-1';
      if (b <= 40) return 'ti-battery-2';
      if (b <= 75) return 'ti-battery-3';
      return 'ti-battery-4';
    };
    const sigMarkup = (n: number) =>
      `<span class="sig ${
        n <= 2 ? 'weak' : ''
      }"><i></i><i></i><i></i><i></i></span>`;

    function cardInner(r: Robot): string {
      const st = r.state;
      const img = `<span class="glow"></span><img class="rimg" src="${ASSETS}/robot-transparent.png" alt="">`;
      const sig = r.signal > 0 ? sigMarkup(r.signal) : '';
      const batt =
        r.battery != null
          ? `<span class="batt ${
              r.battery <= 15 ? 'low' : ''
            }"><i class="ti ${battIcon(r.battery)}"></i><span data-card-batt>${
              r.battery
            }%</span></span>`
          : '';
      if (st === 'mission') {
        return `${img}${sig}
          <div class="bluepan"><span class="pct" data-card-pct>67%</span><span class="lbl">${stateLabel(
            'mission'
          )}</span></div>
          ${batt}
          <div class="iconrow">
            <i class="ti ti-bell-filled on"></i><i class="ti ti-temperature"></i><i class="ti ti-engine"></i><i class="ti ti-circle-letter-p"></i>
          </div>`;
      }
      if (st === 'paused') {
        return `${img}${sig}
          <span class="disc"><i class="ti ti-player-pause-filled"></i></span>
          <span class="pausedpct">${r.progress}%</span>
          <div class="state-label">${stateLabel('paused')}</div>
          ${batt}
          <div class="iconrow"><i class="ti ti-bell"></i><i class="ti ti-temperature"></i><i class="ti ti-engine"></i><i class="ti ti-circle-letter-p on" style="color:var(--amber)"></i></div>`;
      }
      const discIcon =
        (
          {
            standby: 'ti-check',
            maintenance: 'ti-tool',
            freedrive: 'ti-steering-wheel',
            emergency: 'ti-alert-triangle-filled',
            charging: 'ti-bolt',
            keyoff: 'ti-key',
          } as Record<string, string>
        )[st] || 'ti-robot';
      const extra =
        st === 'freedrive'
          ? `<span class="op-chip">${r.operator || ''}</span>`
          : '';
      return `${img}${sig}<span class="disc"><i class="ti ${discIcon}"></i></span>${extra}
        <div class="state-label">${stateLabel(st)}</div>${batt}`;
    }

    function renderCards() {
      cardsEl.innerHTML = ROBOTS.map(
        (r) => `
        <div class="rcard-wrap ${
          r.id === selectedId ? 'is-selected' : ''
        }" data-robot="${r.id}" tabindex="0" role="button" aria-label="${
          r.name
        } ${stateLabel(r.state)}">
          <span class="rcard-pill">${r.name}</span>
          <article class="rcard st-${r.state}">${cardInner(r)}</article>
          <span class="rcard-caret"></span>
        </div>`
      ).join('');
      $id('fleet-count').textContent = `${ROBOTS.length} ${tr('ROBOTS.UNITS')}`;
    }

    /* ── drawer content per state (verbatim) ── */
    function missionStatsMarkup(): string {
      return `
        <div class="stats">
          <div class="stat"><div class="val"><i class="ti ti-flag-3"></i><span data-sim-dist>0.00 km</span><span class="ghost" data-sim-dist-total>/ 0 km</span></div><div class="sub" data-sim-dist-left>${tr(
            'ROBOTS.STAT.DISTANCE'
          )}</div></div>
          <div class="stat"><div class="val"><i class="ti ti-clock-hour-3"></i><span data-sim-dur>00:00:00</span><span class="ghost" data-sim-dur-total>/ 00:00:00</span></div><div class="sub" data-sim-dur-left>${tr(
            'ROBOTS.STAT.DURATION'
          )}</div></div>
          <div class="stat"><div class="val"><i class="ti ti-repeat"></i><span data-sim-lap>0</span><span class="ghost" data-sim-lap-total>/0</span></div><div class="sub">${tr(
            'ROBOTS.STAT.LAPS'
          )}</div></div>
          <div class="stat"><div class="val"><i class="ti ti-battery-1"></i><span data-sim-needed>0%</span></div><div class="sub">${tr(
            'ROBOTS.STAT.NEEDED'
          )}</div></div>
        </div>`;
    }

    const DRAWERS: Record<
      string,
      (r: Robot) => { title: string; body: string; action: string; cls: string }
    > = {
      mission: () => ({
        title: tr('ROBOTS.DRAWER.MISSION_TITLE'),
        body: missionStatsMarkup(),
        action: tr('ROBOTS.DRAWER.GET_IN'),
        cls: '',
      }),
      standby: () => ({
        title: tr('ROBOTS.DRAWER.STANDBY_TITLE'),
        body: `<div class="drawer-msg success">${tr(
          'ROBOTS.DRAWER.STANDBY_BODY'
        )}<small>${tr('ROBOTS.DRAWER.STANDBY_SUB')}</small></div>`,
        action: tr('ROBOTS.DRAWER.GET_IN'),
        cls: 'success',
      }),
      maintenance: () => ({
        title: tr('ROBOTS.DRAWER.MAINTENANCE_TITLE'),
        body: `<div class="drawer-msg muted">${tr(
          'ROBOTS.DRAWER.MAINTENANCE_BODY'
        )}<small>${tr('ROBOTS.DRAWER.MAINTENANCE_SUB')}</small></div>`,
        action: tr('ROBOTS.DRAWER.UNAVAILABLE'),
        cls: 'dark',
      }),
      freedrive: (r) => ({
        title: tr('ROBOTS.DRAWER.FREEDRIVE_TITLE'),
        body: `
          <div class="drawer-msg success" style="min-height:56px">${tr(
            'ROBOTS.DRAWER.FREEDRIVE_RC'
          )} — ${r.operator || tr('ROBOTS.DRAWER.OPERATOR')}<small>${tr(
          'ROBOTS.DRAWER.FREEDRIVE_SUB'
        )}</small></div>
          <div class="msg-actions">
            <button class="action-chip green">${tr(
              'ROBOTS.DRAWER.FREEDRIVE_MAPPING'
            )}</button>
            <button class="action-chip">${tr(
              'ROBOTS.DRAWER.FREEDRIVE_DESIGN'
            )}</button>
            <button class="action-chip">${tr(
              'ROBOTS.DRAWER.FREEDRIVE_ASSIGN'
            )}</button>
          </div>`,
        action: tr('ROBOTS.DRAWER.SWITCH_STANDBY'),
        cls: 'success',
      }),
      emergency: () => ({
        title: tr('ROBOTS.DRAWER.EMERGENCY_TITLE'),
        body: `<div class="drawer-msg warning">${tr(
          'ROBOTS.DRAWER.EMERGENCY_BODY'
        )}<small>${tr('ROBOTS.DRAWER.EMERGENCY_SUB')}</small></div>`,
        action: tr('ROBOTS.DRAWER.ACK_EMERGENCY'),
        cls: 'warning',
      }),
      paused: () => ({
        title: tr('ROBOTS.DRAWER.PAUSED_TITLE'),
        body: missionStatsMarkup(),
        action: tr('ROBOTS.DRAWER.CONTINUE_MISSION'),
        cls: '',
      }),
      charging: () => ({
        title: tr('ROBOTS.DRAWER.CHARGING_TITLE'),
        body: `<div class="drawer-msg">${tr(
          'ROBOTS.DRAWER.CHARGING_BODY'
        )}<small>${tr('ROBOTS.DRAWER.CHARGING_SUB')}</small></div>`,
        action: tr('ROBOTS.DRAWER.GET_IN'),
        cls: 'dark',
      }),
      keyoff: () => ({
        title: tr('ROBOTS.DRAWER.KEYOFF_TITLE'),
        body: `<div class="drawer-msg muted">${tr(
          'ROBOTS.DRAWER.KEYOFF_BODY'
        )}<small>${tr('ROBOTS.DRAWER.KEYOFF_SUB')}</small></div>`,
        action: tr('ROBOTS.DRAWER.KEYOFF_ACTION'),
        cls: 'dark',
      }),
    };

    const robotById = (id: string) => ROBOTS.find((r) => r.id === id);

    let histSetRobot: (r: Robot) => void = () => {
      /* replaced below */
    };

    function setDrawer(id: string) {
      const r = robotById(id) || ROBOTS[0];
      selectedId = r.id;
      const d = DRAWERS[r.state](r);
      drawerTitle.textContent = d.title;
      drawerBody.innerHTML = d.body;
      drawerAction.textContent = d.action;
      drawerAction.className = `get-in ${d.cls}`.trim();
      renderCards();
      hud.classList.remove('collapsed');
      viewer.classList.toggle(
        'offline',
        r.state === 'keyoff' || r.state === 'maintenance'
      );
      const onMission = r.state === 'mission';
      navprev.classList.toggle('idle', !onMission);
      navprevType.textContent = onMission
        ? tr('ROBOTS.NAV.ACTIVE_MISSION')
        : tr('ROBOTS.NAV.NO_MISSION');
      navprevName.textContent = onMission
        ? tr('ROBOTS.NAV.CITY_WALK_LOOP')
        : stateLabel(r.state);
      if (!onMission) {
        navprevIdleText.textContent =
          r.state === 'paused'
            ? tr('ROBOTS.NAV.MISSION_PAUSED_HOLD')
            : tr('ROBOTS.NAV.NO_ACTIVE_MISSION');
      }
      Object.entries(markers).forEach(([mid, mk]) => {
        mk.getElement().classList.toggle('is-selected', mid === r.id);
      });
      if (calloutName) calloutName.textContent = `M-02/P • ${r.name}`;
      if (calloutBatt)
        calloutBatt.textContent = r.battery != null ? `${r.battery}%` : '--';
      const coords =
        r.id === 'hq1'
          ? ([SIM.snap().pos.lng, SIM.snap().pos.lat] as [number, number])
          : r.coords;
      if (calloutMarker && coords) calloutMarker.setLngLat(coords);
      followHq1 = r.id === 'hq1'; // D2 fix: unconditional (was gated on map+coords)
      if (robotMap && coords) {
        robotMap.easeTo({
          center: coords,
          zoom: Math.max(robotMap.getZoom(), 16.2),
          offset: [0, -110],
          duration: 700,
        });
      }
      histSetRobot(r);
    }

    /* ── main map markers + route (verbatim) ── */
    function markerMarkup(r: Robot): string {
      const meta = STATE_META[r.state];
      return `<span class="badge ${meta.badgeClass}"><i class="ti ${meta.badge}"></i></span><img src="${ASSETS}/robot-transparent.png" alt="">`;
    }

    function buildMarkers() {
      ROBOTS.forEach((r) => {
        const coords =
          r.id === 'hq1'
            ? ([SIM.snap().pos.lng, SIM.snap().pos.lat] as [number, number])
            : r.coords!;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'map-robot' + (r.id === 'hq1' ? ' model-hidden' : '');
        el.setAttribute('aria-label', `${r.name} ${stateLabel(r.state)}`);
        el.innerHTML = markerMarkup(r);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          setDrawer(r.id);
        });
        markers[r.id] = new mapboxgl.Marker({ element: el, anchor: 'center' })
          .setLngLat(coords)
          .addTo(robotMap!);
      });
      const co = document.createElement('div');
      co.className = 'map-callout';
      co.innerHTML = `<span data-co-name>M-02/P • HQ-1</span><small><span data-co-mbps>27</span> Mbps</small>
        <span class="sig"><i></i><i></i><i></i><i></i></span>
        <span class="cbatt"><i class="ti ti-battery-1"></i><span data-co-batt>11%</span></span>`;
      calloutName = co.querySelector('[data-co-name]');
      calloutBatt = co.querySelector('[data-co-batt]');
      calloutMarker = new mapboxgl.Marker({
        element: co,
        anchor: 'bottom',
        offset: [0, -58],
      })
        .setLngLat([SIM.snap().pos.lng, SIM.snap().pos.lat])
        .addTo(robotMap!);
    }

    function addRouteLayers(map: mapboxgl.Map) {
      const gj = {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: SIM.route },
      } as any;
      map.addSource('mission-route', { type: 'geojson', data: gj });
      map.addLayer({
        id: 'mission-route-casing',
        type: 'line',
        source: 'mission-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#7EA8FF',
          'line-width': 9,
          'line-opacity': 0.28,
          'line-blur': 2,
        },
      });
      map.addLayer({
        id: 'mission-route-line',
        type: 'line',
        source: 'mission-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#3D75F4',
          'line-width': 4,
          'line-opacity': 0.92,
        },
      });
    }

    /* ── M02 3D model layer (verbatim CPU matrix recipe — memory rule) ── */
    const MODEL_PX = 56,
      MODEL_MIN_M = 6,
      MODEL_LEN_M = 2.01;
    const headingOffsetDeg = 0; // nose = −Z; the −180 is baked into the Ry term

    function addModelLayer(map: mapboxgl.Map) {
      const layer: any = {
        id: 'm02-hq1-model',
        type: 'custom',
        renderingMode: '3d',
        onAdd(mapInstance: mapboxgl.Map, gl: WebGLRenderingContext) {
          this.map = mapInstance;
          this.camera = new THREE.Camera();
          this.scene = new THREE.Scene();
          this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
          this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223244, 2.6));
          const key = new THREE.DirectionalLight(0xffffff, 2.4);
          key.position.set(2, 4, 6);
          this.scene.add(key);
          const fill = new THREE.DirectionalLight(0x8ab2ff, 1.2);
          fill.position.set(-3, 2, -4);
          this.scene.add(fill);
          this.renderer = new THREE.WebGLRenderer({
            canvas: mapInstance.getCanvas(),
            context: gl,
            antialias: true,
          });
          this.renderer.autoClear = false;
          const draco = new DRACOLoader();
          draco.setDecoderPath('/vendor/draco/');
          const loader = new GLTFLoader();
          loader.setDRACOLoader(draco);
          loader.load(
            `${ASSETS}/m02-model.gltf`,
            (gltf: any) => {
              if (dead()) return;
              const tpl = gltf.scene;
              tpl.updateMatrixWorld(true);
              const box = new THREE.Box3().setFromObject(tpl);
              const center = new THREE.Vector3();
              box.getCenter(center);
              tpl.position.sub(center);
              tpl.position.y += (box.max.y - box.min.y) / 2;
              this.scene.add(tpl);
              frame.classList.add('model-ready');
              mapInstance.triggerRepaint();
            },
            undefined,
            (err: unknown) => {
              console.warn(
                'M02 model failed to load — PNG marker stays visible.',
                err
              );
            }
          );
        },
        render(_gl: WebGLRenderingContext, matrix: number[]) {
          const s = SIM.snap();
          const merc = mapboxgl.MercatorCoordinate.fromLngLat(
            [s.pos.lng, s.pos.lat],
            0
          );
          const mpp =
            (40075016.686 * Math.cos((s.pos.lat * Math.PI) / 180)) /
            (512 * Math.pow(2, this.map.getZoom()));
          const targetM = Math.max(MODEL_MIN_M, MODEL_PX * mpp);
          const unit =
            merc.meterInMercatorCoordinateUnits() * (targetM / MODEL_LEN_M);
          const l = new THREE.Matrix4()
            .makeTranslation(merc.x, merc.y, merc.z as number)
            .scale(new THREE.Vector3(unit, unit, unit))
            .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
            .multiply(
              new THREE.Matrix4().makeRotationY(
                ((s.pos.bearing - 180 + headingOffsetDeg) * Math.PI) / 180
              )
            );
          this.camera.projectionMatrix = new THREE.Matrix4()
            .fromArray(matrix)
            .multiply(l);
          this.renderer.resetState();
          this.renderer.render(this.scene, this.camera);
          this.map.triggerRepaint();
        },
      };
      map.addLayer(layer);
    }

    /* ── nav preview mini-map (verbatim) ── */
    const buildNavMap = async (attempt = 0) => {
      if (dead()) return;
      let loaded = false;
      navRobotMarker = null;
      try {
        const navStyle = await getStyleJSON();
        if (dead()) return; // route left during the style fetch — never construct a Map after destroy()
        navMap = new mapboxgl.Map({
          container: $id('navprev-map'),
          style: navStyle,
          center: SIM.route[0],
          zoom: 16.4,
          pitch: 52,
          bearing: 0,
          interactive: false,
          attributionControl: false,
        });
        navMap.on('load', () => {
          loaded = true;
          addRouteLayers(navMap!);
          const dot = document.createElement('div');
          dot.className = 'nav-robot-dot';
          dot.style.position = 'relative';
          navRobotMarker = new mapboxgl.Marker({
            element: dot,
            anchor: 'center',
            rotationAlignment: 'map',
          })
            .setLngLat(SIM.route[0])
            .addTo(navMap!);
        });
        guardMapBoot(
          () => navMap,
          () => loaded,
          buildNavMap,
          attempt
        );
      } catch (e) {
        console.warn('nav preview map unavailable', e);
      }
    };
    onCleanup(() => {
      try {
        navMap && navMap.remove();
      } catch {
        /* gone */
      }
    });

    /* ── the one clock (verbatim incl. throttles) ── */
    let lastStats = 0,
      lastNav = 0,
      navCamT = 0,
      tickRaf = 0;
    const tick = (now: number) => {
      if (dead()) return;
      const s = SIM.snap();
      const hq1 = robotById('hq1')!;
      hq1.battery = s.battery;
      if (markers['hq1']) markers['hq1'].setLngLat([s.pos.lng, s.pos.lat]);
      if (selectedId === 'hq1' && calloutMarker)
        calloutMarker.setLngLat([s.pos.lng, s.pos.lat]);
      if (
        selectedId === 'hq1' &&
        followHq1 &&
        robotMap &&
        !robotMap.isMoving() &&
        now - lastNav > 900
      ) {
        robotMap.easeTo({
          center: [s.pos.lng, s.pos.lat],
          offset: [0, -110],
          duration: 900,
          easing: (t) => t,
        });
        lastNav = now;
      }
      if (navMap && navRobotMarker && !navprev.classList.contains('idle')) {
        navRobotMarker.setLngLat([s.pos.lng, s.pos.lat]);
        navRobotMarker.setRotation(s.pos.bearing - navMap.getBearing());
        if (now - navCamT > 450) {
          navMap.easeTo({
            center: [s.pos.lng, s.pos.lat],
            bearing: s.pos.bearing,
            duration: 450,
            easing: (t) => t,
          });
          navCamT = now;
        }
      }
      if (now - lastStats > 500) {
        lastStats = now;
        const q = (sel: string) =>
          drawerBody.querySelector(sel) as HTMLElement | null;
        if (selectedId === 'hq1' && q('[data-sim-dist]')) {
          q('[data-sim-dist]')!.textContent = fmtKm(s.dist);
          q('[data-sim-dist-total]')!.textContent = '/ ' + fmtKm1(s.missionM);
          q('[data-sim-dist-left]')!.textContent = `${tr(
            'ROBOTS.STAT.DISTANCE'
          )} [ ${fmtKm(s.missionM - s.dist)} ${tr('ROBOTS.STAT.LEFT')} ]`;
          q('[data-sim-dur]')!.textContent = fmtHMS(s.durS);
          q('[data-sim-dur-total]')!.textContent = '/ ' + fmtHMS(s.totalS);
          const minLeft = Math.max(1, Math.round((s.totalS - s.durS) / 60));
          q('[data-sim-dur-left]')!.textContent = `${tr(
            'ROBOTS.STAT.DURATION'
          )} [ ${
            minLeft >= 60
              ? Math.round(minLeft / 60) + ' ' + tr('ROBOTS.STAT.HOUR')
              : minLeft + ' ' + tr('ROBOTS.STAT.MIN')
          } ${tr('ROBOTS.STAT.LEFT')} ]`;
          q('[data-sim-lap]')!.textContent = String(s.lap);
          q('[data-sim-lap-total]')!.textContent = '/' + s.lapsTotal;
          q('[data-sim-needed]')!.textContent = s.needed + '%';
        }
        const pctEl = cardsEl.querySelector(
          '[data-robot="hq1"] [data-card-pct]'
        );
        if (pctEl) pctEl.textContent = Math.round(s.p * 100) + '%';
        const battEl = cardsEl.querySelector(
          '[data-robot="hq1"] [data-card-batt]'
        );
        if (battEl) battEl.textContent = s.battery + '%';
        if (selectedId === 'hq1' && calloutBatt)
          calloutBatt.textContent = s.battery + '%';
        navprevBar.style.width = (s.p * 100).toFixed(1) + '%';
      }
      tickRaf = requestAnimationFrame(tick);
    };
    onCleanup(() => cancelAnimationFrame(tickRaf));

    /* ── camera viewer (verbatim) ── */
    $id('cam-tabs').addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest(
        '.cam-tab'
      ) as HTMLElement | null;
      if (!btn) return;
      viewer.dataset['cam'] = btn.dataset['cam'];
      host
        .querySelectorAll('.cam-tab')
        .forEach((t) => t.classList.toggle('on', t === btn));
    });
    const stampTimer = setInterval(() => {
      const d = new Date();
      const st = $id('cam-stamp');
      if (st)
        st.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(
          d.getMinutes()
        ).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    }, 1000);
    onCleanup(() => clearInterval(stampTimer));

    /* ── history page (verbatim; D2 fix on initMap) ── */
    const HIST = (() => {
      const el = (id: string) => $id(id);
      const MIN = 60000,
        WIN_MIN = 360;
      const SPEED = 1.35;
      const DEPOT: [number, number] = [55.2596, 25.1993];
      let open = false,
        story: any = null,
        cursorT = 0,
        liveMode = true;
      let histMap: mapboxgl.Map | null = null,
        histMarker: mapboxgl.Marker | null = null,
        mapInited = false;
      let camSel = 'front',
        robot: Robot | null = null;
      let syncTimer: ReturnType<typeof setInterval> | null = null;
      onCleanup(() => {
        if (syncTimer) clearInterval(syncTimer);
        try {
          histMap && histMap.remove();
        } catch {
          /* gone */
        }
      });

      const fmtT = (t: number) => {
        const d = new Date(t);
        return `${String(d.getHours()).padStart(2, '0')}:${String(
          d.getMinutes()
        ).padStart(2, '0')}`;
      };
      const fmtTS = (t: number) =>
        fmtT(t) + ':' + String(new Date(t).getSeconds()).padStart(2, '0');

      // Resolve a ROBOTS.EVENT.* label and substitute {{placeholders}} with the
      // live numbers/labels. getWordTranslate is key-only (no ngx-translate
      // params arg), so we string-replace manually. `tr` is in closure scope.
      const evt = (
        key: string,
        vars?: Record<string, string | number>
      ): string => {
        let s = tr('ROBOTS.EVENT.' + key);
        if (vars)
          for (const k of Object.keys(vars))
            s = s.split('{{' + k + '}}').join(String(vars[k]));
        return s;
      };

      function buildStory(r: Robot, now: number): any {
        const t0 = now - WIN_MIN * MIN;
        const m = (x: number) => t0 + x * MIN;
        if (r.state !== 'mission' && r.state !== 'paused') {
          return {
            t0,
            now,
            rich: false,
            bands: [{ state: r.state, from: t0, to: now }],
            events: [
              {
                t: m(5),
                icon: 'ti-power',
                cls: '',
                label: evt('STATE_ENTERED', { state: stateLabel(r.state) }),
              },
              {
                t: m(180),
                icon: 'ti-heartbeat',
                cls: 'ok',
                label: evt('HEALTH_OK'),
              },
            ],
            batt: [
              [t0, r.battery ?? 0],
              [now, r.battery ?? 0],
            ],
            missions: evt('MISSIONS_ZERO'),
            odoM: 0,
          };
        }
        const bands = [
          { state: 'keyoff', from: m(0), to: m(40) },
          { state: 'charging', from: m(40), to: m(130) },
          { state: 'standby', from: m(130), to: m(145) },
          { state: 'mission', from: m(145), to: m(200), d0: 0 },
          { state: 'paused', from: m(200), to: m(208), dHold: 55 * 60 * SPEED },
          { state: 'mission', from: m(208), to: m(266), d0: 55 * 60 * SPEED },
          { state: 'standby', from: m(266), to: m(285) },
          { state: 'mission', from: m(285), to: now, d0: 0 },
        ];
        const lapMin = SIM.LOOP_M / SPEED / 60;
        const events = [
          {
            t: m(1),
            icon: 'ti-key',
            cls: '',
            label: evt('KEY_OFF'),
          },
          {
            t: m(40),
            icon: 'ti-plug',
            cls: 'ok',
            label: evt('CHARGING_STARTED'),
          },
          {
            t: m(130),
            icon: 'ti-battery-4',
            cls: 'ok',
            label: evt('CHARGING_DONE', { pct: 96 }),
          },
          {
            t: m(144),
            icon: 'ti-flag-3',
            cls: '',
            label: evt('MISSION_ASSIGNED', {
              mission: tr('ROBOTS.NAV.CITY_WALK_LOOP'),
              laps: 6,
            }),
          },
          {
            t: m(145),
            icon: 'ti-player-play',
            cls: 'ok',
            label: evt('MISSION_STARTED', { n: 1 }),
          },
          {
            t: m(145 + lapMin),
            icon: 'ti-repeat',
            cls: '',
            label: evt('LAP_DONE', { n: 1 }),
          },
          {
            t: m(145 + 2 * lapMin),
            icon: 'ti-repeat',
            cls: '',
            label: evt('LAP_DONE', { n: 2 }),
          },
          {
            t: m(200),
            icon: 'ti-alert-triangle',
            cls: 'warn',
            label: evt('CONGESTION_PAUSE'),
          },
          {
            t: m(208),
            icon: 'ti-player-play',
            cls: 'ok',
            label: evt('MISSION_RESUMED'),
          },
          {
            t: m(208 + 12),
            icon: 'ti-repeat',
            cls: '',
            label: evt('LAP_DONE', { n: 3 }),
          },
          {
            t: m(208 + 12 + lapMin),
            icon: 'ti-repeat',
            cls: '',
            label: evt('LAP_DONE', { n: 4 }),
          },
          {
            t: m(208 + 12 + 2 * lapMin),
            icon: 'ti-repeat',
            cls: '',
            label: evt('LAP_DONE', { n: 5 }),
          },
          {
            t: m(265),
            icon: 'ti-flag-check',
            cls: 'ok',
            label: evt('MISSION_DONE', { n: 1, laps: 6, km: '9.1' }),
          },
          {
            t: m(285),
            icon: 'ti-player-play',
            cls: 'ok',
            label: evt('MISSION_STARTED_NAMED', {
              n: 2,
              mission: tr('ROBOTS.NAV.CITY_WALK_LOOP'),
              laps: 6,
            }),
          },
          {
            t: m(330),
            icon: 'ti-battery-1',
            cls: 'alert',
            label: evt('LOW_BATTERY', { pct: 18 }),
          },
        ];
        const batt = [
          [m(0), 34],
          [m(40), 34],
          [m(130), 96],
          [m(145), 96],
          [m(200), 71],
          [m(208), 71],
          [m(266), 48],
          [m(285), 48],
          [now, 11],
        ];
        const missionMinutes = 200 - 145 + (266 - 208) + (WIN_MIN - 285);
        return {
          t0,
          now,
          rich: true,
          bands,
          events,
          batt,
          missions: evt('MISSIONS_ONE_RUNNING'),
          odoM: missionMinutes * 60 * SPEED,
        };
      }

      const bandAt = (t: number) =>
        story.bands.find((b: any) => t >= b.from && t <= b.to) ||
        story.bands[story.bands.length - 1];

      function battAt(t: number): number {
        const a = story.batt;
        for (let i = 1; i < a.length; i++) {
          if (t <= a[i][0]) {
            const f = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0] || 1);
            return Math.round(a[i - 1][1] + (a[i][1] - a[i - 1][1]) * f);
          }
        }
        return Math.round(a[a.length - 1][1]);
      }

      function posAt(t: number) {
        if (!story.rich)
          return { lng: robot!.coords![0], lat: robot!.coords![1], bearing: 0 };
        const b = bandAt(t);
        if (b.state === 'mission') {
          const d = (b.d0 || 0) + ((t - b.from) / 1000) * SPEED;
          return SIM.posAt(d);
        }
        if (b.state === 'paused') return SIM.posAt(b.dHold || 0);
        return { lng: DEPOT[0], lat: DEPOT[1], bearing: 0 };
      }

      function trailUpTo(t: number) {
        const pts: [number, number][] = [];
        const stepMs = 30000;
        for (const b of story.bands) {
          if (b.from > t) break;
          const end = Math.min(b.to, t);
          if (b.state === 'mission') {
            for (let x = b.from; x <= end; x += stepMs) {
              const p = posAt(x);
              pts.push([p.lng, p.lat]);
            }
            const pe = posAt(end);
            pts.push([pe.lng, pe.lat]);
          } else {
            const p = posAt(Math.max(b.from, Math.min(end, b.from)));
            pts.push([p.lng, p.lat]);
          }
        }
        return pts;
      }

      function renderTimeline() {
        const span = story.now - story.t0;
        const px = (t: number) =>
          (((t - story.t0) / span) * 100).toFixed(3) + '%';
        el('hist-bands').innerHTML = story.bands
          .map(
            (b: any) =>
              `<span class="hist-band b-${b.state}" style="left:${px(
                b.from
              )};width:${(((b.to - b.from) / span) * 100).toFixed(3)}%"></span>`
          )
          .join('');
        el('hist-ticks').innerHTML = Array.from({ length: 7 }, (_, i) => {
          const t = story.t0 + (i * span) / 6;
          return `<span style="left:${((i / 6) * 100).toFixed(1)}%">${fmtT(
            t
          )}</span>`;
        }).join('');
        const evHtml = story.events
          .map(
            (e: any, i: number) =>
              `<span class="hist-ev ${e.cls}" data-ev="${i}" style="left:${px(
                e.t
              )}" title="${e.label}"><i class="ti ${e.icon}"></i></span>`
          )
          .join('');
        let evWrap = el('hist-track').querySelector(
          '.hist-evs'
        ) as HTMLElement | null;
        if (!evWrap) {
          evWrap = document.createElement('div');
          evWrap.className = 'hist-evs';
          evWrap.style.cssText =
            'position:absolute;left:0;right:0;top:0;height:22px';
          el('hist-track').appendChild(evWrap);
        }
        evWrap.innerHTML = evHtml;
        el('hist-tl-range').textContent = `${fmtT(story.t0)} — ${fmtT(
          story.now
        )} ${tr('ROBOTS.HISTORY.LIVE_PAREN')}`;
      }

      function renderLog() {
        el('hist-log-list').innerHTML = story.events
          .slice()
          .reverse()
          .map((e: any) => {
            const i = story.events.indexOf(e);
            return `<div class="hist-log-row" data-ev="${i}"><i class="ti ${
              e.icon
            }"></i><span>${e.label}</span><span class="t">${fmtT(
              e.t
            )}</span></div>`;
          })
          .join('');
      }

      function sync() {
        const t = liveMode ? story.now : cursorT;
        const span = story.now - story.t0;
        el('hist-cursor').style.left =
          (((t - story.t0) / span) * 100).toFixed(3) + '%';
        el('hist-bubble').textContent = liveMode
          ? tr('ROBOTS.HISTORY.LIVE')
          : fmtT(t);
        const b = bandAt(t);
        el('hist-state').textContent = stateLabel(b.state);
        el('hist-batt').textContent = battAt(t) + '%';
        el('hist-odo').textContent = story.rich
          ? (story.odoM / 1000).toFixed(1) + ' km'
          : '0.0 km';
        el('hist-missions').textContent = story.missions;
        const mode = el('hist-mode');
        mode.classList.toggle('live', liveMode);
        el('hist-mode-text').textContent = liveMode
          ? tr('ROBOTS.HISTORY.LIVE')
          : tr('ROBOTS.HISTORY.HISTORY') + ' · ' + fmtT(t);
        const camMain = el('hist-cam-main');
        camMain.classList.toggle('norec', b.state === 'keyoff');
        el('hist-rec-cam').textContent = tr(
          'ROBOTS.CAM.' + camSel.toUpperCase()
        );
        el('hist-rec-time').textContent = fmtTS(liveMode ? Date.now() : t);
        const camPos = (
          {
            front: 'center 60%',
            rear: 'center 45%',
            left: '12% 58%',
            right: '86% 58%',
            cam5: '50% 30%',
          } as Record<string, string>
        )[camSel];
        camMain.style.backgroundPosition = camPos;
        camMain.style.filter = liveMode
          ? 'saturate(.95)'
          : 'saturate(.6) sepia(.12)';
        let best = -1;
        story.events.forEach((e: any, i: number) => {
          if (e.t <= t) best = i;
        });
        host.querySelectorAll('.hist-log-row').forEach((row) => {
          row.classList.toggle(
            'on',
            +(row as HTMLElement).dataset['ev']! === best
          );
        });
        if (histMap && histMap.getSource && histMap.getSource('hist-trail')) {
          const p = liveMode && story.rich ? SIM.snap().pos : posAt(t);
          if (histMarker) histMarker.setLngLat([p.lng, p.lat]);
          (histMap.getSource('hist-trail') as mapboxgl.GeoJSONSource).setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: story.rich
                ? trailUpTo(t)
                : [
                    [p.lng, p.lat],
                    [p.lng, p.lat],
                  ],
            },
          } as any);
        }
      }

      async function initMap(attempt = 0) {
        if (mapInited && attempt === 0) return;
        if (dead()) return;
        let loaded = false;
        histMarker = null;
        try {
          const histStyle = await getStyleJSON();
          if (dead()) return; // route left during the style fetch — never construct a Map after destroy()
          histMap = new mapboxgl.Map({
            container: el('hist-map'),
            style: histStyle,
            center: [55.2618, 25.2015],
            zoom: 14.6,
            pitch: 40,
            bearing: -12,
            attributionControl: false,
          });
          mapInited = true; // D2 fix: only after successful construction
          guardMapBoot(
            () => histMap,
            () => loaded,
            initMap,
            attempt
          );
          histMap.on('load', () => {
            loaded = true;
            histMap!.addSource('hist-route', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: SIM.route },
              } as any,
            });
            histMap!.addLayer({
              id: 'hist-route-line',
              type: 'line',
              source: 'hist-route',
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': '#ffffff',
                'line-width': 2.5,
                'line-opacity': 0.55,
                'line-dasharray': [2, 2.2],
              },
            });
            histMap!.addSource('hist-trail', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [] },
              } as any,
            });
            histMap!.addLayer({
              id: 'hist-trail-line',
              type: 'line',
              source: 'hist-trail',
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': '#3D75F4',
                'line-width': 4.5,
                'line-opacity': 0.95,
              },
            });
            const dot = document.createElement('div');
            dot.className = 'hist-robot-dot';
            histMarker = new mapboxgl.Marker({ element: dot, anchor: 'center' })
              .setLngLat(DEPOT)
              .addTo(histMap!);
            sync();
          });
        } catch (e) {
          console.warn('history map unavailable', e);
        }
      }

      function seek(clientX: number) {
        const rect = el('hist-track').getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        cursorT = story.t0 + f * (story.now - story.t0);
        liveMode = f > 0.995;
        sync();
      }

      let dragging = false;
      el('hist-track').addEventListener('pointerdown', (e) => {
        dragging = true;
        try {
          el('hist-track').setPointerCapture((e as PointerEvent).pointerId);
        } catch {
          /* ok */
        }
        seek((e as PointerEvent).clientX);
      });
      el('hist-track').addEventListener('pointermove', (e) => {
        if (dragging) seek((e as PointerEvent).clientX);
      });
      el('hist-track').addEventListener('pointerup', () => {
        dragging = false;
      });
      el('hist-track').addEventListener('click', (e) => {
        const ev = (e.target as HTMLElement).closest(
          '.hist-ev'
        ) as HTMLElement | null;
        if (ev) {
          cursorT = story.events[+ev.dataset['ev']!].t;
          liveMode = false;
          sync();
        }
      });
      el('hist-log-list').addEventListener('click', (e) => {
        const row = (e.target as HTMLElement).closest(
          '.hist-log-row'
        ) as HTMLElement | null;
        if (row) {
          cursorT = story.events[+row.dataset['ev']!].t;
          liveMode = false;
          sync();
        }
      });
      el('hist-cam-thumbs').addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest(
          '.hist-cam-thumb'
        ) as HTMLElement | null;
        if (!b) return;
        camSel = b.dataset['hcam']!;
        host
          .querySelectorAll('.hist-cam-thumb')
          .forEach((x) => x.classList.toggle('on', x === b));
        sync();
      });
      el('hist-live-btn').addEventListener('click', () => {
        liveMode = true;
        sync();
      });
      el('hist-back').addEventListener('click', close);

      function openFor(r: Robot) {
        robot = r;
        story = buildStory(r, Date.now());
        cursorT = story.now;
        liveMode = true;
        el('hist-name').textContent = r.name;
        renderTimeline();
        renderLog();
        const h = el('hist');
        h.classList.add('open');
        requestAnimationFrame(() => h.classList.add('shown'));
        open = true;
        initMap();
        sync();
        if (histMap) setTimeout(() => histMap!.resize(), 80);
        if (syncTimer) clearInterval(syncTimer);
        syncTimer = setInterval(() => {
          if (open && liveMode && !dead()) sync();
        }, 1000);
      }

      function close() {
        open = false;
        if (syncTimer) clearInterval(syncTimer);
        const h = el('hist');
        h.classList.remove('shown');
        setTimeout(() => h.classList.remove('open'), 300);
      }

      return { openFor, close, isOpen: () => open };
    })();

    histSetRobot = () => {
      /* legacy no-op */
    };

    /* ── wiring (verbatim) ── */
    cardsEl.addEventListener('click', (e) => {
      const w = (e.target as HTMLElement).closest(
        '.rcard-wrap'
      ) as HTMLElement | null;
      if (w) setDrawer(w.dataset['robot']!);
    });
    cardsEl.addEventListener('keydown', (e) => {
      const k = e as KeyboardEvent;
      const w = (e.target as HTMLElement).closest(
        '.rcard-wrap'
      ) as HTMLElement | null;
      if (w && (k.key === 'Enter' || k.key === ' ')) {
        e.preventDefault();
        setDrawer(w.dataset['robot']!);
      }
    });
    $id('drawer-x').addEventListener('click', () =>
      hud.classList.add('collapsed')
    );
    $id('drawer-details').addEventListener('click', () =>
      HIST.openFor(robotById(selectedId)!)
    );

    const fitHud = () => {
      const w = Math.max(340, window.innerWidth - 40);
      hud.style.setProperty('--hud-scale', Math.min(1, w / 1740).toFixed(3));
    };
    addEventListener('resize', fitHud, { passive: true });
    onCleanup(() => removeEventListener('resize', fitHud));
    fitHud();

    renderCards();
    setDrawer('hq1');
    tickRaf = requestAnimationFrame(tick);

    /* ── boot the maps (verbatim) ── */
    const bootMainMap = async (attempt = 0) => {
      if (dead()) return;
      Object.keys(markers).forEach((k) => delete markers[k]);
      calloutMarker = null;
      let mainLoaded = false;
      const mainStyle = await getStyleJSON();
      if (dead()) return; // route left during the style fetch — never construct a Map after destroy()
      robotMap = new mapboxgl.Map({
        container: $id('mapbox-map'),
        style: mainStyle,
        center: [55.2622, 25.2018],
        zoom: 15.8,
        pitch: 60,
        bearing: -18,
        interactive: true,
        attributionControl: false,
      });
      robotMap.on('dragstart', () => {
        followHq1 = false;
      });
      robotMap.on('load', () => {
        if (dead()) return;
        mainLoaded = true;
        const layers = robotMap!.getStyle()!.layers as any[];
        const labelLayer = layers.find(
          (l) => l.type === 'symbol' && l.layout && l.layout['text-field']
        );
        robotMap!.addLayer(
          {
            id: '3d-buildings',
            source: 'composite',
            'source-layer': 'building',
            filter: ['==', 'extrude', 'true'],
            type: 'fill-extrusion',
            minzoom: 13,
            paint: {
              'fill-extrusion-color': '#1C2434',
              'fill-extrusion-height': [
                'interpolate',
                ['linear'],
                ['zoom'],
                13,
                0,
                15.5,
                ['get', 'height'],
              ],
              'fill-extrusion-base': [
                'interpolate',
                ['linear'],
                ['zoom'],
                13,
                0,
                15.5,
                ['get', 'min_height'],
              ],
              'fill-extrusion-opacity': 0.72,
            },
          } as any,
          labelLayer && labelLayer.id
        );
        addRouteLayers(robotMap!);
        buildMarkers();
        addModelLayer(robotMap!);
        setDrawer('hq1');
        frame.classList.add('mapbox-ready');
      });
      guardMapBoot(
        () => robotMap,
        () => mainLoaded,
        bootMainMap,
        attempt
      );
    };
    onCleanup(() => {
      try {
        robotMap && robotMap.remove();
      } catch {
        /* gone */
      }
    });

    mapboxgl.accessToken = MAPBOX_TOKEN;
    bootMainMap();
    buildNavMap();
  }
}
