// libs/micropolis/src/lib/modules/map/core/p3d-primitives.ts
// Wall-library mesh builders — VERBATIM port of dash-building3d.js 10561–10782
// (_p3dBox/_p3dCap/_p3dEdges/_p3dGlassPanel/_p3dGlassWall/_p3dRailWall/
// _p3dHiddenWall/_p3dDoorArc/_p3dFurniture + _furnDims 7986). Pure functions —
// consumed by P3dController's build (walls slice) for the editor AND Look inside.
import * as THREE from 'three';

export const WALL_THICKNESS_M = 0.3; // v495: 30 cm — substantial
export const WALL_HEIGHT_M = 3;
export const RAIL_HEIGHT_M = 1.3;

type Mat = THREE.Material;

/** door plan element subset the arc needs */
export interface DoorLike {
  x1?: number | null;
  y1?: number;
  x2?: number | null;
  y2?: number;
  sw?: number;
  ang?: number;
}

export interface FurnitureLike {
  x?: number | null;
  y?: number;
  rot?: number;
  sub?: string;
}

export function furnDims(sub?: string): { w: number; d: number } {
  switch (sub) {
    case 'sofa1':
      return { w: 0.9, d: 0.85 };
    case 'sofa2':
      return { w: 1.6, d: 0.85 };
    case 'sofa3':
      return { w: 2.2, d: 0.85 };
    case 'desk':
    default:
      return { w: 1.4, d: 0.7 };
  }
}

/** One extruded box for a wall/lintel segment; optional orange top face. */
export function p3dBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  baseZ: number,
  topZ: number,
  mat: Mat,
  topMat?: Mat
): THREE.Mesh | null {
  const dx = x2 - x1,
    dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  const h = topZ - baseZ;
  if (L < 0.05 || h <= 0.001) return null;
  const useMat = topMat ? [mat, mat, topMat, mat, mat, mat] : mat; // +X,-X,+Y,-Y,+Z,-Z
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(L, h, WALL_THICKNESS_M),
    useMat
  );
  m.position.set((x1 + x2) / 2, baseZ + h / 2, -(y1 + y2) / 2);
  m.rotation.y = Math.atan2(dy, dx);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Rounded joint cap at a wall endpoint (3D stadium corner). */
export function p3dCap(
  x: number,
  y: number,
  mat: Mat,
  topMat?: Mat
): THREE.Mesh {
  const r = WALL_THICKNESS_M / 2;
  const useMat = topMat ? [mat, topMat, mat] : mat; // side, top, bottom
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, WALL_HEIGHT_M, 16),
    useMat
  );
  m.position.set(x, WALL_HEIGHT_M / 2, -y);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** White outline linework for a wall box. */
export function p3dEdges(
  mesh: THREE.Mesh,
  mat: THREE.LineBasicMaterial
): THREE.LineSegments {
  const ls = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry, 1),
    mat
  );
  ls.position.copy(mesh.position);
  ls.rotation.copy(mesh.rotation);
  return ls;
}

/** Framed glass panel between z0..z1 (glass + rails + mullions every ~1m). */
export function p3dGlassPanel(
  group: THREE.Group,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  z0: number,
  z1: number,
  glassMat: Mat,
  frameMat: Mat
): void {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 0.05 || z1 - z0 <= 0.02) return;
  const ux = (x2 - x1) / L,
    uy = (y2 - y1) / L,
    ang = Math.atan2(y2 - y1, x2 - x1);
  const mx = (x1 + x2) / 2,
    my = (y1 + y2) / 2;
  const rail = Math.min(0.08, (z1 - z0) * 0.4);
  const DEPTH = 0.08;
  const gh = z1 - rail - (z0 + rail);
  if (gh > 0.01) {
    const gp = new THREE.Mesh(new THREE.BoxGeometry(L, gh, DEPTH), glassMat);
    gp.position.set(mx, (z0 + z1) / 2, -my);
    gp.rotation.y = ang;
    gp.castShadow = false;
    gp.receiveShadow = true;
    group.add(gp);
  }
  for (const cz of [z0 + rail / 2, z1 - rail / 2]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(L, rail, DEPTH), frameMat);
    r.position.set(mx, cz, -my);
    r.rotation.y = ang;
    r.castShadow = true;
    r.receiveShadow = true;
    group.add(r);
  }
  const n = Math.max(1, Math.round(L));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * L,
      px = x1 + ux * t,
      py = y1 + uy * t;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, z1 - z0, DEPTH),
      frameMat
    );
    post.position.set(px, (z0 + z1) / 2, -py);
    post.rotation.y = ang;
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
  }
}

/** GLASS wall: solid jambs at ends (skipped at door cuts) + framed panel. */
export function p3dGlassWall(
  group: THREE.Group,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  glassMat: Mat,
  frameMat: Mat,
  solidMat: Mat,
  jamb1 = true,
  jamb2 = true
): void {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 0.05) return;
  const ux = (x2 - x1) / L,
    uy = (y2 - y1) / L;
  const endLen = Math.min(0.25, L * 0.45);
  let gx1 = x1,
    gy1 = y1,
    gx2 = x2,
    gy2 = y2;
  if (jamb1 && endLen > 0.02) {
    const e1 = p3dBox(
      x1,
      y1,
      x1 + ux * endLen,
      y1 + uy * endLen,
      0,
      WALL_HEIGHT_M,
      solidMat
    );
    if (e1) group.add(e1);
    gx1 = x1 + ux * endLen;
    gy1 = y1 + uy * endLen;
  }
  if (jamb2 && endLen > 0.02) {
    const e2 = p3dBox(
      x2 - ux * endLen,
      y2 - uy * endLen,
      x2,
      y2,
      0,
      WALL_HEIGHT_M,
      solidMat
    );
    if (e2) group.add(e2);
    gx2 = x2 - ux * endLen;
    gy2 = y2 - uy * endLen;
  }
  if (Math.hypot(gx2 - gx1, gy2 - gy1) >= 0.05)
    p3dGlassPanel(
      group,
      gx1,
      gy1,
      gx2,
      gy2,
      0,
      WALL_HEIGHT_M,
      glassMat,
      frameMat
    );
}

/** RAILING wall: posts every ~1m + handrail + 4 thin bars. */
export function p3dRailWall(
  group: THREE.Group,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  railMat: Mat
): void {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 0.05) return;
  const ux = (x2 - x1) / L,
    uy = (y2 - y1) / L,
    ang = Math.atan2(y2 - y1, x2 - x1);
  const mx = (x1 + x2) / 2,
    my = (y1 + y2) / 2;
  const RH = RAIL_HEIGHT_M;
  const n = Math.max(1, Math.round(L / 1.0));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * L,
      px = x1 + ux * t,
      py = y1 + uy * t;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, RH, 0.05), railMat);
    post.position.set(px, RH / 2, -py);
    post.rotation.y = ang;
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(L, 0.06, 0.06), railMat);
  top.position.set(mx, RH, -my);
  top.rotation.y = ang;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);
  const bars = 4;
  for (let j = 0; j < bars; j++) {
    const cz = 0.22 + (RH - 0.34) * (j / (bars - 1));
    const bar = new THREE.Mesh(new THREE.BoxGeometry(L, 0.025, 0.025), railMat);
    bar.position.set(mx, cz, -my);
    bar.rotation.y = ang;
    bar.castShadow = true;
    bar.receiveShadow = true;
    group.add(bar);
  }
}

/** HIDDEN wall: invisible; faint floor strip only while selected (v514). */
export function p3dHiddenWall(
  group: THREE.Group,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  mat: Mat,
  sel: boolean
): void {
  if (!sel) return;
  const m = p3dBox(x1, y1, x2, y2, 0, 0.02, mat);
  if (m) {
    m.castShadow = false;
    m.receiveShadow = false;
    group.add(m);
  }
}

/** Door swing arc + leaf flat on the floor (sw bit0 hinge end, bit1 side). */
export function p3dDoorArc(
  group: THREE.Group,
  d: DoorLike,
  mat: THREE.LineBasicMaterial
): void {
  if (d.x1 == null || d.x2 == null) return;
  const sw = d.sw || 0;
  const hingeX1 = (sw & 1) === 0;
  const side = (sw & 2) === 0 ? 1 : -1;
  const hx = hingeX1 ? d.x1 : d.x2,
    hy = hingeX1 ? d.y1! : d.y2!;
  const fx = hingeX1 ? d.x2 : d.x1,
    fy = hingeX1 ? d.y2! : d.y1!;
  const w = Math.hypot(fx - hx, fy - hy);
  if (w < 0.05) return;
  const a0 = Math.atan2(fy - hy, fx - hx);
  const deg = d.ang === 180 ? 180 : 90;
  const Y = 0.03,
    SEG = deg === 180 ? 28 : 16,
    sweep = side * ((deg * Math.PI) / 180);
  const arc: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const a = a0 + sweep * (i / SEG);
    arc.push(hx + Math.cos(a) * w, Y, -(hy + Math.sin(a) * w));
  }
  const aL = a0 + sweep;
  const leaf = [hx, Y, -hy, hx + Math.cos(aL) * w, Y, -(hy + Math.sin(aL) * w)];
  const ga = new THREE.BufferGeometry();
  ga.setAttribute('position', new THREE.Float32BufferAttribute(arc, 3));
  group.add(new THREE.Line(ga, mat));
  const gl = new THREE.BufferGeometry();
  gl.setAttribute('position', new THREE.Float32BufferAttribute(leaf, 3));
  group.add(new THREE.Line(gl, mat));
}

/** Furniture as flat line-art on the floor (desk / sofa1..3), oriented by rot. */
export function p3dFurniture(
  group: THREE.Group,
  f: FurnitureLike,
  mat: THREE.LineBasicMaterial
): void {
  if (f.x == null) return;
  const dm = furnDims(f.sub);
  const rot = ((f.rot || 0) * Math.PI) / 180;
  const c = Math.cos(rot),
    s = Math.sin(rot);
  const hw = dm.w / 2,
    hd = dm.d / 2,
    Y = 0.04;
  const addLoop = (pts: number[][], closed: boolean) => {
    const arr: number[] = [];
    const push = (lx: number, ly: number) => {
      const mx = f.x! + lx * c - ly * s,
        my = f.y! + lx * s + ly * c;
      arr.push(mx, Y, -my);
    };
    for (const p of pts) push(p[0], p[1]);
    if (closed && pts.length) push(pts[0][0], pts[0][1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    group.add(new THREE.Line(g, mat));
  };
  const rr = (cx: number, cy: number, hx: number, hy: number, r: number) => {
    r = Math.max(0, Math.min(r, hx, hy));
    const K = 4,
      pts: number[][] = [];
    const corners: [number, number, number][] = [
      [cx + hx - r, cy + hy - r, 0],
      [cx - hx + r, cy + hy - r, Math.PI / 2],
      [cx - hx + r, cy - hy + r, Math.PI],
      [cx + hx - r, cy - hy + r, -Math.PI / 2],
    ];
    for (const [ox, oy, a0] of corners)
      for (let i = 0; i <= K; i++) {
        const a = a0 + (Math.PI / 2) * (i / K);
        pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
      }
    return pts;
  };
  if (f.sub === 'desk' || !f.sub) {
    addLoop(rr(0, 0, hw, hd, 0.05), true);
    addLoop(
      [
        [-0.3, -hd + 0.05],
        [0.3, -hd + 0.05],
        [0.3, -hd + 0.14],
        [-0.3, -hd + 0.14],
      ],
      true
    );
    addLoop(
      [
        [-0.24, -hd + 0.26],
        [0.24, -hd + 0.26],
        [0.24, -hd + 0.4],
        [-0.24, -hd + 0.4],
      ],
      true
    );
    addLoop(rr(0, hd + 0.34, 0.26, 0.26, 0.1), true);
    addLoop(rr(0, hd + 0.16, 0.24, 0.07, 0.05), true);
  } else {
    const arm = 0.16,
      backD = 0.22,
      gap = 0.045;
    addLoop(rr(0, 0, hw, hd, 0.12), true);
    const sL = -hw + arm,
      sR = hw - arm;
    const seatBack = -hd + backD,
      seatFront = hd - 0.05;
    addLoop(
      [
        [sL, -hd + 0.05],
        [sL, seatFront],
      ],
      false
    );
    addLoop(
      [
        [sR, -hd + 0.05],
        [sR, seatFront],
      ],
      false
    );
    addLoop(
      [
        [sL, seatBack],
        [sR, seatBack],
      ],
      false
    );
    const n = f.sub === 'sofa1' ? 1 : f.sub === 'sofa2' ? 2 : 3;
    const cw = (sR - sL) / n;
    for (let k = 0; k < n; k++) {
      const x0 = sL + cw * k + gap,
        x1 = sL + cw * (k + 1) - gap;
      const ccx = (x0 + x1) / 2,
        chw = (x1 - x0) / 2;
      const scy = (seatBack + seatFront) / 2,
        sch = (seatFront - seatBack) / 2 - gap;
      if (sch > 0.04) addLoop(rr(ccx, scy, chw, sch, 0.05), true);
      const bcy = (-hd + seatBack) / 2,
        bch = (seatBack + hd) / 2 - 0.03;
      if (bch > 0.04) addLoop(rr(ccx, bcy, chw * 0.96, bch, 0.04), true);
    }
  }
}
