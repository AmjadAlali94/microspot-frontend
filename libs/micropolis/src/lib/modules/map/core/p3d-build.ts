// libs/micropolis/src/lib/modules/map/core/p3d-build.ts
// The true-3D floor ASSEMBLER — faithful port of dash-building3d.js
// _p3dSignature/_p3dBuild/_buildGhostFloor (12135–12641). Editor module state
// replaced by an explicit input contract; geometry helpers (wallToPolyline,
// subtractDoorsFromWall, closestOnSeg, signedArea, floor polygons, perimeter
// walls) are injected — they land in core/plan-geometry.ts (blocks 4793–4847,
// 5726–5871, 5967–6060). Badge sprite textures injected (gate-2 stage recipe).
import * as THREE from 'three';
import {
  WALL_HEIGHT_M,
  p3dBox,
  p3dCap,
  p3dDoorArc,
  p3dFurniture,
  p3dGlassPanel,
  p3dGlassWall,
  p3dHiddenWall,
  p3dRailWall,
} from './p3d-primitives';
import { footprintMinusCuts, p3dStairs } from './p3d-stairs';
import { p3dRoomHatch, p3dRoomLabel } from './p3d-rooms';
import { buildCamFovHelper } from './p3d-camera-fov';
import { SceneSettings } from './p3d.controller';

type Ring = number[][];

/** Plan element (plans doc) — superset of the fields the builder reads. */
export interface PlanEl {
  type?: string;
  x1?: number | null;
  y1?: number;
  x2?: number | null;
  y2?: number;
  x?: number | null;
  y?: number;
  c1x?: number | null;
  c1y?: number;
  c2x?: number | null;
  c2y?: number;
  ring?: Ring;
  color?: string;
  labelColor?: string;
  rotation?: number;
  k?: string;
  rk?: string;
  sw?: number;
  ang?: number;
  sub?: string;
  rot?: number;
  opacity?: number;
  name?: string;
  fov?: number;
  fovV?: number;
  range?: number;
  tilt?: number;
  height?: number;
  width?: number;
  steps?: number;
  rise?: number;
  kind?: string;
  railKind?: string;
  railSplit?: boolean;
  railSides?: Record<string, string>;
  flip?: boolean;
  rail?: boolean;
}

export interface DraftCam extends PlanEl {
  editIdx?: number | null;
}

export interface P3dGeomHelpers {
  wallToPolyline(e: PlanEl): Ring;
  subtractDoorsFromWall(
    e: PlanEl,
    doors: PlanEl[]
  ): Array<{ x1: number; y1: number; x2: number; y2: number }>;
  closestOnSeg(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): [number, number, number] | null;
  signedArea(r: Ring): number;
}

export interface GhostFloorInput {
  yOffset: number;
  els: PlanEl[];
  polys: Array<{ ring?: Ring }>;
}

export interface P3dBuildInput {
  els: PlanEl[];
  selectedIdx: number | null;
  draft?: DraftCam | null;
  floorPolys: Array<{ ring?: Ring }>;
  cutRings: Ring[]; // voids + stairs (floorCutRings from p3d-stairs)
  perimeterWalls: PlanEl[];
  ghosts: GhostFloorInput[];
  helpers: P3dGeomHelpers;
  badgeTexNorm: THREE.Texture | null;
  badgeTexSel: THREE.Texture | null;
}

export interface P3dBuildEnv {
  scene_: SceneSettings;
  grainTex(intensity: number): THREE.Texture;
  floorTexture(baseHex: string, ox: number, oy: number): THREE.Texture;
  setFootprint(cx: number, cy: number, span: number): void;
}

/** legacy _p3dSignature — cheap change signature (selection + geometry). */
export function p3dSignature(
  els: PlanEl[],
  selectedFloor: number,
  selectedIdx: number | null,
  draft?: DraftCam | null
): string {
  let s = selectedFloor + '|' + selectedIdx + '|';
  for (const e of els) {
    s +=
      (e.type || '?')[0] +
      (e.x1 != null
        ? e.x1.toFixed(2) +
          ',' +
          e.y1!.toFixed(2) +
          ',' +
          e.x2!.toFixed(2) +
          ',' +
          e.y2!.toFixed(2)
        : '') +
      (e.x != null ? e.x.toFixed(2) + ',' + e.y!.toFixed(2) : '') +
      (e.c1x != null ? 'a' + e.c1x.toFixed(1) + ',' + e.c1y!.toFixed(1) : '') +
      (e.c2x != null ? 'b' + e.c2x.toFixed(1) + ',' + e.c2y!.toFixed(1) : '') +
      (e.ring ? 'r' + e.ring.length : '') +
      (e.color || '') +
      (e.rotation || '') +
      (e.k || '') +
      (e.rk || '') +
      (e.sw || '') +
      (e.ang || '') +
      (e.sub || '') +
      (e.rot != null ? e.rot : '') +
      (e.opacity != null ? e.opacity : '') +
      (e.name || '') +
      (e.fov != null ? 'f' + e.fov : '') +
      (e.fovV != null ? 'V' + e.fovV : '') +
      (e.range != null ? 'R' + e.range : '') +
      (e.tilt != null ? 't' + e.tilt : '') +
      ';';
  }
  if (draft && draft.type === 'camera' && draft.x != null) {
    s +=
      '|D' +
      draft.x.toFixed(2) +
      ',' +
      draft.y!.toFixed(2) +
      'r' +
      (draft.rotation || 0) +
      'f' +
      (draft.fov || 90) +
      'V' +
      (draft.fovV || 60) +
      'R' +
      (draft.range || 5) +
      't' +
      (draft.tilt || 0);
  }
  return s;
}

function buildCameraHolder(
  e: PlanEl,
  isSel: boolean,
  badgeTexNorm: THREE.Texture | null,
  badgeTexSel: THREE.Texture | null
): THREE.Group {
  const yawRad = -(((e.rotation || 0) * Math.PI) / 180);
  const BADGE_ALT_M = WALL_HEIGHT_M + 0.5; // v685
  const BADGE_W = 0.8;
  const STEM_W_TOP = 0.06;
  const STEM_W_BOT = 0.012;
  const STEM_ALPHA_TOP = 0.5;
  const STEM_ALPHA_BOT = 0.04;
  const camHolder = new THREE.Group();
  camHolder.position.set(e.x!, 0, -e.y!);
  camHolder.rotation.y = yawRad;
  // STEM — crossed planes with baked alpha gradient (v596/v170 look)
  const sg = new THREE.BufferGeometry();
  const stemTop = BADGE_ALT_M - BADGE_W * 0.4;
  const halfTop = STEM_W_TOP / 2,
    halfBot = STEM_W_BOT / 2;
  const verts = new Float32Array([
    -halfTop,
    stemTop,
    0,
    halfTop,
    stemTop,
    0,
    -halfBot,
    0,
    0,
    halfBot,
    0,
    0,
  ]);
  const idx = new Uint16Array([0, 2, 1, 1, 2, 3]);
  const dim = STEM_ALPHA_BOT / STEM_ALPHA_TOP;
  const cols = new Float32Array([
    1,
    1,
    1,
    1,
    1,
    1,
    dim,
    dim,
    dim,
    dim,
    dim,
    dim,
  ]);
  sg.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  sg.setIndex(new THREE.BufferAttribute(idx, 1));
  sg.computeVertexNormals();
  const stemMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: STEM_ALPHA_TOP,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const stem = new THREE.Mesh(sg, stemMat);
  camHolder.add(stem);
  const stem2 = new THREE.Mesh(sg, stemMat);
  stem2.rotation.y = Math.PI / 2;
  camHolder.add(stem2);
  // BADGE sprite
  const badgeTex = badgeTexSel && isSel ? badgeTexSel : badgeTexNorm;
  if (badgeTex) {
    const badge = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        depthWrite: false,
      })
    );
    badge.scale.set(BADGE_W, BADGE_W, 1);
    badge.position.set(0, BADGE_ALT_M, 0);
    camHolder.add(badge);
  }
  // v686: direction arrow (cone tips toward local -Z = camera facing)
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.3, 4),
    new THREE.MeshBasicMaterial({
      color: isSel ? 0xffd60a : 0xf20f66,
      transparent: true,
      opacity: 0.95,
    })
  );
  arrow.rotation.x = -Math.PI / 2;
  arrow.position.set(0, BADGE_ALT_M, -(BADGE_W * 0.5 + 0.2));
  camHolder.add(arrow);
  return camHolder;
}

/** legacy _buildGhostFloor — translucent context floor (v615/v617). */
export function buildGhostFloor(g: GhostFloorInput): THREE.Group {
  const group = new THREE.Group();
  group.position.y = g.yOffset;
  group.userData['isGhost'] = true;
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x8090a0,
    transparent: true,
    opacity: 0.18,
    roughness: 1.0,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const camMat = new THREE.MeshStandardMaterial({
    color: 0xf20f66,
    transparent: true,
    opacity: 0.55,
    roughness: 0.5,
    metalness: 0.0,
    depthWrite: false,
  });
  for (const el of g.els) {
    if (el.type !== 'wall' || el.x1 == null) continue;
    const m = p3dBox(el.x1, el.y1!, el.x2!, el.y2!, 0, WALL_HEIGHT_M, wallMat);
    if (m) {
      m.castShadow = false;
      m.receiveShadow = false;
      group.add(m);
    }
  }
  for (const el of g.els) {
    if (el.type !== 'stairs' || el.x1 == null) continue;
    const dx = el.x2! - el.x1,
      dy = el.y2! - el.y1!;
    const L = Math.hypot(dx, dy);
    if (L < 0.1) continue;
    const w = el.width || 1.2;
    const SLAB_H = 0.5;
    const slabMat = new THREE.MeshStandardMaterial({
      color: 0x9aa6b8,
      transparent: true,
      opacity: 0.55,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, SLAB_H, w), slabMat);
    m.position.set(
      (el.x1 + el.x2!) / 2,
      SLAB_H / 2 + 0.02,
      -(el.y1! + el.y2!) / 2
    );
    m.rotation.y = Math.atan2(dy, dx);
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }
  const camGeo = new THREE.SphereGeometry(0.32, 12, 8);
  for (const el of g.els) {
    if (el.type !== 'camera' || el.x == null) continue;
    const m = new THREE.Mesh(camGeo, camMat);
    m.position.set(el.x, WALL_HEIGHT_M * 0.6, -el.y!);
    group.add(m);
  }
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xaabbcc,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  });
  for (const p of g.polys) {
    const r = p.ring;
    if (!r || r.length < 2) continue;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= r.length; i++) {
      const a = r[i % r.length];
      if (!a) continue;
      pts.push(new THREE.Vector3(a[0], 0.01, -a[1]));
    }
    const lg = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Line(lg, lineMat));
  }
  return group;
}

/** legacy _p3dBuild body — assembles the full floor group. */
export function p3dBuildGroup(
  input: P3dBuildInput,
  env: P3dBuildEnv
): THREE.Group {
  const { els, selectedIdx, draft, helpers } = input;
  const group = new THREE.Group();
  const doors = els.filter(
    (e) => e.type === 'door' && e.x1 != null && e.x2 != null
  );
  const wc = new THREE.Color(env.scene_.wallColor);
  const wallMat = new THREE.MeshStandardMaterial({
    color: wc,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: env.scene_.wall,
    emissive: wc,
    emissiveIntensity: env.scene_.wall * 0.5,
    side: THREE.DoubleSide,
  });
  if (env.scene_.tex > 0.001) {
    wallMat.map = env.grainTex(env.scene_.tex);
    wallMat.needsUpdate = true;
  }
  const selMat = new THREE.MeshStandardMaterial({
    color: 0xffd60a,
    roughness: 0.5,
    metalness: 0.0,
    envMapIntensity: 0.6,
    side: THREE.DoubleSide,
  });
  const stairMat = new THREE.MeshStandardMaterial({
    color: 0x9aa6b8,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.6,
    side: THREE.DoubleSide,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xbfe6f0,
    roughness: 0.08,
    metalness: 0.0,
    envMapIntensity: 1.0,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(env.scene_.frameColor),
    roughness: 0.5,
    metalness: 0.2,
    envMapIntensity: 0.7,
    side: THREE.DoubleSide,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(env.scene_.railColor),
    roughness: 0.4,
    metalness: 0.55,
    envMapIntensity: 0.85,
  });
  const hiddenMat = new THREE.MeshStandardMaterial({
    color: 0x7a8290,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.4,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
  });
  const hiddenSelMat = new THREE.MeshStandardMaterial({
    color: 0xffd60a,
    roughness: 0.6,
    metalness: 0.0,
    envMapIntensity: 0.5,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const doorArcMat = new THREE.LineBasicMaterial({
    color: 0xbfc6d2,
    transparent: true,
    opacity: 0.55,
  });
  const doorArcSelMat = new THREE.LineBasicMaterial({
    color: 0xffd60a,
    transparent: true,
    opacity: 0.95,
  });
  const furnMat = new THREE.LineBasicMaterial({
    color: 0x96b9ff,
    transparent: true,
    opacity: 0.95,
  });
  const furnSelMat = new THREE.LineBasicMaterial({
    color: 0xffd60a,
    transparent: true,
    opacity: 0.98,
  });

  // floor slab = footprint minus cuts, extruded 0.2m (v504), UV-remapped
  let mnx = Infinity,
    mny = Infinity,
    mxx = -Infinity,
    mxy = -Infinity,
    has = false;
  for (const poly of input.floorPolys) {
    if (!poly.ring) continue;
    for (const p of poly.ring) {
      has = true;
      if (p[0] < mnx) mnx = p[0];
      if (p[0] > mxx) mxx = p[0];
      if (p[1] < mny) mny = p[1];
      if (p[1] > mxy) mxy = p[1];
    }
  }
  if (has) {
    const cx = (mnx + mxx) / 2,
      cy = (mny + mxy) / 2;
    const span = Math.max(mxx - mnx, mxy - mny);
    const spanX = Math.max(mxx - mnx, 0.001),
      spanY = Math.max(mxy - mny, 0.001);
    env.setFootprint(cx, cy, span);
    const az = (env.scene_.az * Math.PI) / 180;
    const gox = 0.5 + 0.42 * Math.cos(az),
      goy = 0.5 - 0.42 * Math.sin(az);
    const floorTex = env.floorTexture(env.scene_.floorColor, gox, goy);
    for (const poly of input.floorPolys) {
      if (!poly.ring || poly.ring.length < 3) continue;
      try {
        const cut = footprintMinusCuts(poly.ring, input.cutRings);
        const shape = new THREE.Shape();
        shape.moveTo(cut.outer[0][0], cut.outer[0][1]);
        for (let k = 1; k < cut.outer.length; k++)
          shape.lineTo(cut.outer[k][0], cut.outer[k][1]);
        shape.closePath();
        const outerCW = helpers.signedArea(cut.outer) < 0;
        for (const rg of cut.holes) {
          const hr = rg.slice();
          if (helpers.signedArea(hr) < 0 === outerCW) hr.reverse();
          const h = new THREE.Path();
          h.moveTo(hr[0][0], hr[0][1]);
          for (let k = 1; k < hr.length; k++) h.lineTo(hr[k][0], hr[k][1]);
          h.closePath();
          shape.holes.push(h);
        }
        const FLOOR_THICK = 0.2;
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: FLOOR_THICK,
          bevelEnabled: false,
          curveSegments: 1,
        });
        const posA = geo.attributes['position'] as THREE.BufferAttribute;
        const uvA = geo.attributes['uv'] as THREE.BufferAttribute | undefined;
        if (uvA) {
          for (let i = 0; i < posA.count; i++)
            uvA.setXY(
              i,
              (posA.getX(i) - mnx) / spanX,
              (posA.getY(i) - mny) / spanY
            );
          uvA.needsUpdate = true;
        }
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, -FLOOR_THICK, 0);
        geo.computeVertexNormals();
        const fm = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: floorTex,
          roughness: 0.95,
          metalness: 0.0,
          envMapIntensity: 0.3,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, fm);
        mesh.position.y = 0;
        mesh.receiveShadow = true;
        group.add(mesh);
      } catch {
        /* bad floor poly — skip */
      }
    }
  }

  // walls (perimeter + drawn), per kind, doors subtracted, caps at true ends
  const wallEls: Array<{ el: PlanEl; idx: number }> = [];
  for (const w of input.perimeterWalls) wallEls.push({ el: w, idx: -1 });
  for (let i = 0; i < els.length; i++)
    if (els[i].type === 'wall') wallEls.push({ el: els[i], idx: i });
  for (const w of wallEls) {
    const sel = w.idx === selectedIdx && w.idx >= 0;
    const mat = sel ? selMat : wallMat;
    const kind = w.el.k || 'solid';
    const piece = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      jamb1 = true,
      jamb2 = true
    ) => {
      if (kind === 'hidden') {
        p3dHiddenWall(
          group,
          x1,
          y1,
          x2,
          y2,
          sel ? hiddenSelMat : hiddenMat,
          sel
        );
      } else if (kind === 'glass') {
        p3dGlassWall(
          group,
          x1,
          y1,
          x2,
          y2,
          glassMat,
          sel ? selMat : frameMat,
          mat,
          jamb1,
          jamb2
        );
      } else if (kind === 'rail') {
        p3dRailWall(group, x1, y1, x2, y2, sel ? selMat : railMat);
      } else {
        const m = p3dBox(x1, y1, x2, y2, 0, WALL_HEIGHT_M, mat);
        if (m) group.add(m);
      }
    };
    if (w.el.c1x != null || w.el.c2x != null) {
      const pts = helpers.wallToPolyline(w.el);
      for (let i = 0; i < pts.length - 1; i++)
        piece(
          pts[i][0],
          pts[i][1],
          pts[i + 1][0],
          pts[i + 1][1],
          i === 0,
          i === pts.length - 2
        );
      if (kind === 'solid' || kind === 'glass')
        for (const p of pts) group.add(p3dCap(p[0], p[1], mat));
    } else if (w.el.x1 != null) {
      const isEndpt = (px: number, py: number) =>
        Math.hypot(px - w.el.x1!, py - w.el.y1!) < 0.02 ||
        Math.hypot(px - w.el.x2!, py - w.el.y2!) < 0.02;
      for (const pc of helpers.subtractDoorsFromWall(w.el, doors))
        piece(
          pc.x1,
          pc.y1,
          pc.x2,
          pc.y2,
          isEndpt(pc.x1, pc.y1),
          isEndpt(pc.x2, pc.y2)
        );
      if (kind === 'solid' || kind === 'glass') {
        group.add(p3dCap(w.el.x1, w.el.y1!, mat));
        group.add(p3dCap(w.el.x2!, w.el.y2!, mat));
      }
    }
  }

  // doors: lintel by wall-kind + swing arc
  const doorKind = (d: PlanEl): string => {
    const mx = (d.x1! + d.x2!) / 2,
      my = (d.y1! + d.y2!) / 2;
    for (const w of wallEls) {
      if (w.el.c1x != null || w.el.c2x != null) continue;
      if (w.el.x1 == null) continue;
      const r = helpers.closestOnSeg(
        mx,
        my,
        w.el.x1,
        w.el.y1!,
        w.el.x2!,
        w.el.y2!
      );
      if (r && r[2] < 0.35) return w.el.k || 'solid';
    }
    return 'solid';
  };
  for (let di = 0; di < els.length; di++) {
    const d = els[di];
    if (d.type !== 'door' || d.x1 == null || d.x2 == null) continue;
    const dsel = di === selectedIdx;
    const base = d.height != null ? d.height : 2;
    const dk = doorKind(d);
    if (dk === 'glass') {
      p3dGlassPanel(
        group,
        d.x1,
        d.y1!,
        d.x2,
        d.y2!,
        base,
        WALL_HEIGHT_M,
        glassMat,
        dsel ? selMat : frameMat
      );
    } else if (dk === 'rail') {
      /* railing opening stays open */
    } else {
      const m = p3dBox(
        d.x1,
        d.y1!,
        d.x2,
        d.y2!,
        base,
        WALL_HEIGHT_M,
        dsel ? selMat : wallMat
      );
      if (m) group.add(m);
    }
    p3dDoorArc(group, d, dsel ? doorArcSelMat : doorArcMat);
  }

  // rooms (hatch + label), stairs, cameras, furniture
  for (let i = 0; i < els.length; i++) {
    const e = els[i];
    if (e.type === 'room' && e.rk === 'void') continue; // v497: hole only
    if (e.type === 'room' && e.ring && e.ring.length >= 3) {
      const rsel = i === selectedIdx;
      try {
        const col = rsel
          ? new THREE.Color(0xffd60a)
          : e.color
          ? new THREE.Color(e.color)
          : new THREE.Color(0x6f6f6f);
        const op = rsel
          ? 0.9
          : e.opacity != null
          ? e.opacity
          : e.color
          ? 0.7
          : 0.5;
        const hatch = p3dRoomHatch(
          e.ring,
          col,
          op,
          e.rot || 0,
          env.scene_.hatchW,
          0.3
        );
        if (hatch) group.add(hatch);
        let cx = 0,
          cy = 0;
        const N = e.ring.length;
        for (const p of e.ring) {
          cx += p[0];
          cy += p[1];
        }
        p3dRoomLabel(
          group,
          e.name || '',
          cx / N,
          cy / N,
          rsel,
          e.rot || 0,
          e.labelColor || '#383b43'
        );
      } catch {
        /* bad ring */
      }
    } else if (e.type === 'stairs' && e.x1 != null) {
      p3dStairs(
        group,
        e,
        stairMat,
        railMat,
        selMat,
        i === selectedIdx,
        glassMat,
        frameMat,
        env.scene_.floorColor
      );
    } else if (e.type === 'camera' && e.x != null) {
      // draft overlay while editing (v600): live slider values for this pass
      let eR = e;
      if (draft && draft.editIdx === i) {
        eR = {
          ...e,
          rotation: draft.rotation,
          fov: draft.fov,
          fovV: draft.fovV,
          range: draft.range,
          tilt: draft.tilt,
        };
      }
      const isSel = i === selectedIdx || !!(draft && draft.editIdx === i);
      group.add(
        buildCameraHolder(eR, isSel, input.badgeTexNorm, input.badgeTexSel)
      );
      if (isSel) {
        const BADGE_ALT_M = WALL_HEIGHT_M + 0.5,
          BADGE_W = 0.8;
        const decal = buildCamFovHelper(
          e.x,
          e.y!,
          eR.rotation || 0,
          Math.max(1, eR.fov || 90),
          Math.max(0.5, eR.range || 5),
          eR.tilt || 0,
          Math.max(1, eR.fovV || 60),
          BADGE_ALT_M - BADGE_W * 0.45
        );
        if (decal) group.add(decal);
      }
    } else if (e.type === 'furniture' && e.x != null) {
      p3dFurniture(group, e, i === selectedIdx ? furnSelMat : furnMat);
    }
  }

  // draft camera being PLACED (not edited) — live badge + frustum (v599)
  if (
    draft &&
    draft.type === 'camera' &&
    draft.x != null &&
    draft.editIdx == null
  ) {
    const holder = buildCameraHolder(
      draft,
      true,
      input.badgeTexNorm,
      input.badgeTexSel
    );
    group.add(holder);
    const BADGE_ALT_M = WALL_HEIGHT_M + 0.5,
      BADGE_W = 0.8;
    const decal = buildCamFovHelper(
      draft.x,
      draft.y!,
      draft.rotation || 0,
      Math.max(1, draft.fov || 90),
      Math.max(0.5, draft.range || 5),
      draft.tilt || 0,
      Math.max(1, draft.fovV || 60),
      BADGE_ALT_M - BADGE_W * 0.45
    );
    if (decal) group.add(decal);
  }

  // ghost floors above/below (v615/v617 — caller filters hidden ones)
  for (const g of input.ghosts) group.add(buildGhostFloor(g));

  return group;
}
