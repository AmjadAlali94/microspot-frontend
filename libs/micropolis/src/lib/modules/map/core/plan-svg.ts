// libs/micropolis/src/lib/modules/map/core/plan-svg.ts
// Framework-free builder for the right panel's SELECTED FLOOR plan SVG —
// straight port of legacy map-main.js `_bldpPlanSVG` (1567-1678) +
// `_bldpTint` (1529-1533) + `_bldpFacilities` (1535-1560), with the facility
// palette/hash from scripts/dash-building3d.js `_facilityTint` (4853-4871).
//
// DECOMPOSITION-2 §4 contract 7: the plan is drawn ORIENTED LIKE THE MAP —
// plan coordinates are true metres (x = east, y = north), rotated by the live
// map bearing and Y-flipped for the screen (north-up at bearing 0, v1072).
// Camera FOV cones are computed in true space with the EDITOR's rotation
// convention: degrees CLOCKWISE FROM NORTH (canvas Y already flipped).
// Pins carry `data-idx` so the Angular panel can delegate clicks.
import { BuildingModel } from './models/building.model';
import { MiniPlanElement, camPlace, floorFpRings } from './plan-mini';

/** Plan element view for the SVG builder — mini shape + camera optics. */
export interface PlanSvgElement extends MiniPlanElement {
  rotation?: number;
  fov?: number;
  range?: number;
}

/** One facility rollup across every floor (legacy `_bldpFacilities`). */
export interface FacilitySummary {
  name: string; // '(Unassigned)' bucket for rooms without one
  rooms: number;
  cams: number;
  floors: number[]; // ascending floors the facility has rooms on
}

// v495 facility palette (dash-building3d.js) — the tint is a hash of the
// name so the same facility looks the same colour EVERYWHERE (editor, panel).
const FACILITY_PALETTE: [number, number, number][] = [
  [122, 175, 255], // blue
  [180, 164, 255], // purple
  [255, 176, 120], // orange
  [89, 227, 165], // green
  [255, 138, 67], // red-orange
  [197, 183, 255], // light purple
  [255, 159, 190], // pink
  [255, 215, 100], // yellow
];

/** legacy `_facilityTint` — '' / '(Unassigned)' → neutral gray. */
export function facilityTint(name: string): [number, number, number] {
  const n = name && name !== '(Unassigned)' ? name : '';
  if (!n) return [200, 200, 200];
  let h = 0;
  for (let i = 0; i < n.length; i++) {
    h = (h << 5) - h + n.charCodeAt(i);
    h |= 0;
  }
  return FACILITY_PALETTE[Math.abs(h) % FACILITY_PALETTE.length];
}

/** facilities across every floor: rooms / cams / floors each one occupies. */
export function buildFacilities(
  plans: Record<string, PlanSvgElement[] | undefined>
): FacilitySummary[] {
  const by: Record<string, FacilitySummary> = {};
  for (const fl in plans) {
    const els = plans[fl] || [];
    for (const el of els) {
      if (el && el.type === 'room' && el.ring && el.ring.length >= 3) {
        const key = (el.facility || '').trim() || '(Unassigned)';
        const o =
          by[key] || (by[key] = { name: key, rooms: 0, cams: 0, floors: [] });
        o.rooms++;
        const f = parseInt(fl, 10);
        if (o.floors.indexOf(f) < 0) o.floors.push(f);
      }
    }
    for (const el of els) {
      if (el && el.type === 'camera') {
        const pl = camPlace(els, el);
        const key = pl ? (pl.facility || '').trim() || '(Unassigned)' : null;
        if (key && by[key]) by[key].cams++;
      }
    }
  }
  const list = Object.values(by);
  list.forEach((o) => o.floors.sort((a, b) => a - b));
  list.sort(
    (a, b) =>
      Number(a.name === '(Unassigned)') - Number(b.name === '(Unassigned)') ||
      a.name.localeCompare(b.name)
  );
  return list;
}

function esc(s: unknown): string {
  return String(s == null ? '' : s).replace(
    /[&<>"]/g,
    (c) =>
      ((
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<
          string,
          string
        >
      )[c])
  );
}

/**
 * The floor plan as an SVG markup string (legacy `_bldpPlanSVG`):
 * footprint boundary rings beneath everything (v1095), facility-tinted rooms
 * + room names when readable (≤12 rooms), rotated-rect stairs, bright walls,
 * numbered glass camera pins + FOV cones (v1083 numbering + v1096 discs),
 * the selected pin gold with a halo. Empty floor → the `.bldp-noplan` note.
 *
 * @param selIdx     selected camera = plan-element index (null/-1 = none)
 * @param bearingDeg live map bearing — the plan rotates with the map (v1072)
 * @param facSel     active facility filter — other rooms/labels dim (v1072)
 */
export function buildFloorPlanSVG(
  model: BuildingModel | null,
  planElements: PlanSvgElement[],
  floor: number,
  selIdx: number | null,
  bearingDeg: number,
  facSel?: string | null
): string {
  const els = planElements || [];
  const sel = selIdx == null ? -1 : selIdx;
  const fpRings = floorFpRings(model, floor);
  const b = ((bearingDeg || 0) * Math.PI) / 180;
  const cb = Math.cos(b),
    sb = Math.sin(b);
  // → [screen-right, screen-up] (Y-flip happens in P below)
  const T = (x: number, y: number): [number, number] => [
    x * cb - y * sb,
    x * sb + y * cb,
  ];
  const pts: [number, number][] = [];
  for (const el of els) {
    if (!el) continue;
    if (el.ring) for (const q of el.ring) pts.push(T(q[0], q[1]));
    if (el.x1 != null) {
      pts.push(T(el.x1, el.y1 as number));
      pts.push(T(el.x2 as number, el.y2 as number));
    }
    if (el.type === 'camera' && el.x != null) pts.push(T(el.x, el.y as number));
  }
  if (fpRings)
    for (const ring of fpRings) for (const q of ring) pts.push(T(q[0], q[1]));
  if (!pts.length)
    return '<div class="bldp-noplan">No plan drawn for this floor</div>';
  let minU = Infinity,
    maxU = -Infinity,
    minV = Infinity,
    maxV = -Infinity;
  for (const [u, v] of pts) {
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const fw = maxU - minU || 1,
    fh = maxV - minV || 1;
  const W = 300,
    H = 216,
    PAD = 16;
  const sc = Math.min((W - 2 * PAD) / fw, (H - 2 * PAD) / fh);
  const offX = (W - fw * sc) / 2,
    offY = (H - fh * sc) / 2;
  const P = (x: number, y: number): [number, number] => {
    const [u, v] = T(x, y);
    // Y-flip → north-up at bearing 0 (v1072)
    return [(u - minU) * sc + offX, (maxV - v) * sc + offY];
  };
  const PS = (x: number, y: number): string => {
    const [px, py] = P(x, y);
    return px.toFixed(1) + ',' + py.toFixed(1);
  };
  let svg = '';
  // v1094/v1095: footprint boundary beneath everything — a floor with sparse
  // walls (a gates-only ground floor) still reads as a bounded shape
  if (fpRings) {
    for (const ring of fpRings) {
      let d = '';
      ring.forEach((q, i) => {
        const [px, py] = P(q[0], q[1]);
        d += (i ? 'L' : 'M') + px.toFixed(1) + ',' + py.toFixed(1) + ' ';
      });
      svg +=
        '<path d="' +
        d +
        'Z" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.28)" stroke-width="1" stroke-linejoin="round"/>';
    }
  }
  for (const el of els) {
    // rooms (facility-tinted)
    if (el && el.type === 'room' && el.ring && el.ring.length >= 3) {
      const key = (el.facility || '').trim() || '(Unassigned)';
      const [r, g2, b2] = facilityTint(key);
      const on = !facSel || facSel === key;
      let d = '';
      el.ring.forEach((q, i) => {
        const [px, py] = P(q[0], q[1]);
        d += (i ? 'L' : 'M') + px.toFixed(1) + ',' + py.toFixed(1) + ' ';
      });
      svg +=
        '<path d="' +
        d +
        'Z" fill="rgba(' +
        r +
        ',' +
        g2 +
        ',' +
        b2 +
        ',' +
        (on ? (facSel ? '0.30' : '0.16') : '0.05') +
        ')" stroke="rgba(' +
        r +
        ',' +
        g2 +
        ',' +
        b2 +
        ',' +
        (on ? (facSel ? '0.9' : '0.55') : '0.15') +
        ')" stroke-width="' +
        (facSel && on ? 1.5 : 1) +
        '" stroke-linejoin="round"/>';
    }
  }
  for (const el of els) {
    // stairs (rotated rectangle — corners transformed one by one)
    if (el && el.type === 'stairs' && el.x1 != null) {
      const c4: [number, number][] = [
        [el.x1, el.y1 as number],
        [el.x2 as number, el.y1 as number],
        [el.x2 as number, el.y2 as number],
        [el.x1, el.y2 as number],
      ];
      svg +=
        '<polygon points="' +
        c4.map((q) => PS(q[0], q[1])).join(' ') +
        '" fill="none" stroke="rgba(245,158,11,0.75)" stroke-width="1" stroke-dasharray="2,2"/>';
    }
  }
  for (const el of els) {
    // walls
    if (el && el.type === 'wall' && el.x1 != null) {
      const [x1, y1] = P(el.x1, el.y1 as number),
        [x2, y2] = P(el.x2 as number, el.y2 as number);
      svg +=
        '<line x1="' +
        x1.toFixed(1) +
        '" y1="' +
        y1.toFixed(1) +
        '" x2="' +
        x2.toFixed(1) +
        '" y2="' +
        y2.toFixed(1) +
        '" stroke="rgba(255,255,255,0.85)" stroke-width="1.6" stroke-linecap="round"/>';
    }
  }
  const rooms = els.filter(
    (e) => e && e.type === 'room' && e.ring && e.ring.length >= 3
  );
  if (rooms.length && rooms.length <= 12) {
    // room labels (when readable)
    for (const el of rooms) {
      if (!el.name || !el.ring) continue;
      const pp = el.ring.map((q) => P(q[0], q[1]));
      let sx = 0,
        sy = 0,
        area = 0;
      for (let i = 0; i < pp.length; i++) {
        const j = (i + 1) % pp.length;
        sx += pp[i][0];
        sy += pp[i][1];
        area += pp[i][0] * pp[j][1] - pp[j][0] * pp[i][1];
      }
      if (Math.abs(area) / 2 < 900) continue;
      const key = (el.facility || '').trim() || '(Unassigned)';
      const on = !facSel || facSel === key;
      svg +=
        '<text x="' +
        (sx / pp.length).toFixed(1) +
        '" y="' +
        (sy / pp.length).toFixed(1) +
        '" text-anchor="middle" font-size="8" font-family="DM Sans, IBM Plex Sans Arabic, sans-serif" fill="rgba(255,255,255,' +
        (on ? '0.72' : '0.18') +
        ')" pointer-events="none">' +
        esc(el.name) +
        '</text>';
    }
  }
  let camNo = 0;
  els.forEach((el, i) => {
    // cameras + FOV cones (editor convention: degrees CW from north)
    if (!el || el.type !== 'camera' || el.x == null) return;
    const isSel = i === sel;
    const a0 = ((el.rotation || 0) * Math.PI) / 180;
    const fov = ((el.fov || 90) * Math.PI) / 180;
    const rng = el.range || 8;
    const steps = 14;
    const cone = [PS(el.x, el.y as number)];
    for (let k = 0; k <= steps; k++) {
      const a = a0 - fov / 2 + fov * (k / steps);
      cone.push(
        PS(el.x + rng * Math.sin(a), (el.y as number) + rng * Math.cos(a))
      );
    }
    const [cx, cy] = P(el.x, el.y as number);
    const col = isSel ? '255,214,10' : '37,99,235'; // gold / map-badge blue
    camNo++;
    // v1096: the number sits INSIDE a glass disc (map-badge language: blue
    // tint, white hairline), the cone is a soft wash, the selected pin gold
    // with a halo. data-idx = plan-element index for the panel's delegation.
    const r = isSel ? 6.5 : 5.2;
    svg +=
      '<g class="bldp-pin' +
      (isSel ? ' sel' : '') +
      '" data-idx="' +
      i +
      '">' +
      '<polygon points="' +
      cone.join(' ') +
      '" fill="rgba(' +
      col +
      ',' +
      (isSel ? '0.22' : '0.10') +
      ')" stroke="rgba(' +
      col +
      ',' +
      (isSel ? '0.65' : '0.35') +
      ')" stroke-width="' +
      (isSel ? 1.1 : 0.7) +
      '" stroke-linejoin="round"/>' +
      (isSel
        ? '<circle cx="' +
          cx.toFixed(1) +
          '" cy="' +
          cy.toFixed(1) +
          '" r="' +
          (r + 3.5) +
          '" fill="none" stroke="rgba(255,214,10,0.40)" stroke-width="1.6"/>'
        : '') +
      '<circle cx="' +
      cx.toFixed(1) +
      '" cy="' +
      cy.toFixed(1) +
      '" r="' +
      r +
      '" fill="' +
      (isSel ? 'rgba(255,214,10,0.92)' : 'rgba(37,99,235,0.55)') +
      '" stroke="rgba(255,255,255,' +
      (isSel ? '0.95' : '0.55') +
      ')" stroke-width="1"/>' +
      '<text x="' +
      cx.toFixed(1) +
      '" y="' +
      (cy + 2.6).toFixed(1) +
      '" text-anchor="middle" font-size="7" font-weight="700"' +
      ' font-family="DM Sans, IBM Plex Sans Arabic, sans-serif" fill="' +
      (isSel ? '#1a1405' : '#fff') +
      '" pointer-events="none">' +
      camNo +
      '</text>' +
      '</g>';
  });
  return (
    '<svg viewBox="0 0 ' +
    W +
    ' ' +
    H +
    '" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">' +
    svg +
    '</svg>'
  );
}
