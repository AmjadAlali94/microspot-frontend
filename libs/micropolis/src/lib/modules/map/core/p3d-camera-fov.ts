// libs/micropolis/src/lib/modules/map/core/p3d-camera-fov.ts
// Camera view-cone geometry — VERBATIM port of dash-building3d.js 11718–12133
// (_ptzVisibilityPolygon / _buildCamFovHelper / _buildFloorCoverageDecal /
// _buildCamFovFrustum3D). Editor state removed: callers pass the blocking
// segments (solid walls after door subtraction + footprint outer rings).
import * as THREE from 'three';

export type Seg = [number, number, number, number];

/** 180-ray FOV polygon clipped to segs; result = [apex, hitPoints…] (v601/v619). */
export function ptzVisibilityPolygon(
  camX: number,
  camY: number,
  rotDeg: number,
  fovDeg: number,
  range: number,
  segs: Seg[]
): number[][] | null {
  const N = 180;
  const halfA = (fovDeg * Math.PI) / 180 / 2;
  const fwdRad = ((90 - rotDeg) * Math.PI) / 180;
  const pts: number[][] = [];
  pts.push([0, 0]);
  for (let n = 0; n <= N; n++) {
    const t = -halfA + 2 * halfA * (n / N);
    const a = fwdRad + t;
    const dx = Math.cos(a),
      dy = Math.sin(a);
    let bestT = range;
    for (const s of segs) {
      const x1 = s[0],
        y1 = s[1],
        x2 = s[2],
        y2 = s[3];
      const sx = x2 - x1,
        sy = y2 - y1;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-9) continue;
      const ox = x1 - camX,
        oy = y1 - camY;
      const tHit = (ox * sy - oy * sx) / denom;
      const u = (ox * dy - oy * dx) / denom;
      // v619 STRICT bounds: real interior crossing + meaningful distance
      if (tHit > 1e-3 && tHit < bestT && u > 0 && u < 1) bestT = tHit;
    }
    pts.push([camX + dx * bestT, camY + dy * bestT]);
  }
  pts[0] = [camX, camY];
  return pts;
}

const FOV_VS =
  'attribute float aAlpha;' +
  'varying float vAlpha;' +
  'void main() {' +
  '  vAlpha = aAlpha;' +
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);' +
  '}';
const FOV_FS =
  'uniform vec3 uColor;' +
  'uniform float uBaseOpacity;' +
  'varying float vAlpha;' +
  'void main() {' +
  '  gl_FragColor = vec4(uColor, vAlpha * uBaseOpacity);' +
  '}';

/** v622/v625: clean rectangular view-frustum gizmo, apex-opaque fade. */
export function buildCamFovHelper(
  camX: number,
  camY: number,
  rotDeg: number,
  fovDeg: number,
  rng: number,
  tiltDeg: number,
  fovVDeg: number,
  apexY: number
): THREE.Group {
  const halfH = (fovDeg * Math.PI) / 180 / 2;
  const halfV = (fovVDeg * Math.PI) / 180 / 2;
  const tH = Math.tan(halfH),
    tV = Math.tan(halfV);
  const norm = Math.sqrt(1 + tH * tH + tV * tV);
  const D = Math.max(0.3, rng / norm);
  const W = D * tH;
  const H = D * tV;
  const verts = new Float32Array([
    0,
    0,
    0,
    +W,
    +H,
    D,
    -W,
    +H,
    D,
    -W,
    -H,
    D,
    +W,
    -H,
    D,
  ]);
  const fillAlphas = new Float32Array([1, 0, 0, 0, 0]);
  const idx = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 2, 3, 1, 3, 4];
  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  fillGeo.setAttribute('aAlpha', new THREE.BufferAttribute(fillAlphas, 1));
  fillGeo.setIndex(idx);
  const fillMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd60a) },
      uBaseOpacity: { value: 0.4 },
    },
    vertexShader: FOV_VS,
    fragmentShader: FOV_FS,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  const v = (i: number) =>
    new THREE.Vector3(verts[3 * i], verts[3 * i + 1], verts[3 * i + 2]);
  const linePts = [
    v(0),
    v(1),
    v(0),
    v(2),
    v(0),
    v(3),
    v(0),
    v(4),
    v(1),
    v(2),
    v(2),
    v(3),
    v(3),
    v(4),
    v(4),
    v(1),
  ];
  const lineAlphas = new Float32Array([
    1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  lineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(lineAlphas, 1));
  const lineMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd60a) },
      uBaseOpacity: { value: 0.9 },
    },
    vertexShader: FOV_VS,
    fragmentShader: FOV_FS,
    transparent: true,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  const group = new THREE.Group();
  group.position.set(camX, apexY, -camY);
  group.rotation.order = 'YXZ';
  group.rotation.y = ((180 - rotDeg) * Math.PI) / 180;
  group.rotation.x = (-tiltDeg * Math.PI) / 180;
  group.add(fill);
  group.add(lines);
  return group;
}

/** v620: flat floor-coverage decal (height/tilt/vFOV-aware donut sector). */
export function buildFloorCoverageDecal(
  camX: number,
  camY: number,
  rotDeg: number,
  fovDeg: number,
  rng: number,
  tiltDeg: number,
  fovVDeg: number,
  apexY: number,
  segs: Seg[]
): THREE.Mesh | null {
  const halfV = (fovVDeg * Math.PI) / 180 / 2;
  const tilt = (tiltDeg * Math.PI) / 180;
  const upperV = tilt + halfV;
  const lowerV = tilt - halfV;
  if (lowerV >= 0) return null;
  const dClose = apexY / Math.tan(-lowerV);
  let dFar = rng;
  if (upperV < 0) dFar = Math.min(rng, apexY / Math.tan(-upperV));
  if (dClose >= dFar - 0.05) return null;
  const polyPts = ptzVisibilityPolygon(camX, camY, rotDeg, fovDeg, rng, segs);
  if (!polyPts || polyPts.length < 3) return null;
  const N = polyPts.length - 1;
  const outerRing: number[][] = [];
  const innerRing: number[][] = [];
  const drawInner = dClose > 0.1;
  let hasArea = false;
  for (let k = 0; k < N; k++) {
    const dx = polyPts[k + 1][0] - camX;
    const dy = polyPts[k + 1][1] - camY;
    const dWall = Math.hypot(dx, dy);
    if (dWall < 0.01) continue;
    const ndx = dx / dWall,
      ndy = dy / dWall;
    const dOuter = Math.max(dClose, Math.min(dWall, dFar));
    outerRing.push([camX + ndx * dOuter, camY + ndy * dOuter]);
    if (dOuter > dClose + 0.05) hasArea = true;
    if (drawInner) innerRing.push([camX + ndx * dClose, camY + ndy * dClose]);
  }
  if (!hasArea || outerRing.length < 3) return null;
  const shape = new THREE.Shape();
  if (drawInner) {
    shape.moveTo(outerRing[0][0], outerRing[0][1]);
    for (let i = 1; i < outerRing.length; i++)
      shape.lineTo(outerRing[i][0], outerRing[i][1]);
    const hole = new THREE.Path();
    const rev = innerRing.slice().reverse();
    hole.moveTo(rev[0][0], rev[0][1]);
    for (let i = 1; i < rev.length; i++) hole.lineTo(rev[i][0], rev[i][1]);
    shape.holes.push(hole);
  } else {
    shape.moveTo(camX, camY);
    for (let i = 0; i < outerRing.length; i++)
      shape.lineTo(outerRing[i][0], outerRing[i][1]);
  }
  const geo = new THREE.ShapeGeometry(shape);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd60a,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  return mesh;
}

/** v612: visibility-polygon frustum with wall slices + per-vertex alpha. */
export function buildCamFovFrustum3D(
  camX: number,
  camY: number,
  rotDeg: number,
  fovDeg: number,
  rng: number,
  tiltDeg: number,
  apexY: number,
  fovVDeg: number | null,
  segs: Seg[]
): THREE.Group | null {
  const RANGE_MAX = 5;
  rng = Math.min(rng || RANGE_MAX, RANGE_MAX);
  const polyPts = ptzVisibilityPolygon(camX, camY, rotDeg, fovDeg, rng, segs);
  if (!polyPts || polyPts.length < 3) return null;
  const N = polyPts.length - 1;
  const halfH = (fovDeg * Math.PI) / 180 / 2;
  const halfV =
    ((fovVDeg != null ? fovVDeg : fovDeg * (2 / 3)) * Math.PI) / 180 / 2;
  const HIT_EPS = 0.05;
  const wallTopH = 3.0 - apexY;
  const wallBotH = 0.02 - apexY;
  const verts = [0, 0, 0];
  const tops: number[] = [],
    bots: number[] = [];
  const hits: boolean[] = [];
  for (let k = 0; k < N; k++) {
    const t = -halfH + 2 * halfH * (k / Math.max(1, N - 1));
    const dx = polyPts[k + 1][0] - camX;
    const dy = polyPts[k + 1][1] - camY;
    const d = Math.hypot(dx, dy);
    const lx = d * Math.sin(t);
    const lz = d * Math.cos(t);
    const isHit = d < rng - HIT_EPS;
    hits.push(isHit);
    let hTop: number, hBot: number;
    if (isHit) {
      hTop = wallTopH;
      hBot = wallBotH;
    } else {
      const h = d * Math.tan(halfV);
      hTop = h;
      hBot = -h;
    }
    const ti = verts.length / 3;
    verts.push(lx, hTop, lz);
    tops.push(ti);
    const bi = verts.length / 3;
    verts.push(lx, hBot, lz);
    bots.push(bi);
  }
  const idx: number[] = [];
  for (let k = 0; k < N - 1; k++) {
    idx.push(0, tops[k], tops[k + 1]);
    idx.push(0, bots[k + 1], bots[k]);
    idx.push(tops[k], bots[k], bots[k + 1]);
    idx.push(tops[k], bots[k + 1], tops[k + 1]);
  }
  if (N >= 2) {
    idx.push(0, bots[0], tops[0]);
    idx.push(0, tops[N - 1], bots[N - 1]);
  }
  const alphas = new Float32Array(verts.length / 3);
  alphas[0] = 1.0;
  for (let k = 0; k < N; k++) {
    const a = hits[k] ? 0.3 : 0.0;
    alphas[tops[k]] = a;
    alphas[bots[k]] = a;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const floorY = 0.02,
    ceilY = 3.0;
  const clip = [
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), ceilY),
  ];
  const VS = `
    attribute float aAlpha;
    varying float vAlpha;
    #include <clipping_planes_pars_vertex>
    void main(){
      vAlpha = aAlpha;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
    }
  `;
  const FS = `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying float vAlpha;
    #include <clipping_planes_pars_fragment>
    void main(){
      #include <clipping_planes_fragment>
      gl_FragColor = vec4(uColor, vAlpha * uOpacity);
    }
  `;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd60a) },
      uOpacity: { value: 0.35 },
    },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    clipping: true,
    clippingPlanes: clip,
  });
  const mesh = new THREE.Mesh(geom, mat);
  const ep: THREE.Vector3[] = [];
  const aE: number[] = [];
  const pushE = (i: number) => {
    ep.push(
      new THREE.Vector3(verts[3 * i], verts[3 * i + 1], verts[3 * i + 2])
    );
    aE.push(alphas[i]);
  };
  pushE(0);
  pushE(tops[0]);
  pushE(0);
  pushE(bots[0]);
  pushE(0);
  pushE(tops[N - 1]);
  pushE(0);
  pushE(bots[N - 1]);
  for (let k = 0; k < N - 1; k++) {
    pushE(tops[k]);
    pushE(tops[k + 1]);
    pushE(bots[k]);
    pushE(bots[k + 1]);
  }
  const eGeom = new THREE.BufferGeometry().setFromPoints(ep);
  eGeom.setAttribute('aAlpha', new THREE.Float32BufferAttribute(aE, 1));
  const eMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xffd60a) },
      uOpacity: { value: 0.85 },
    },
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    depthWrite: false,
    clipping: true,
    clippingPlanes: clip,
  });
  const edges = new THREE.LineSegments(eGeom, eMat);
  const group = new THREE.Group();
  group.position.set(camX, apexY, -camY);
  group.rotation.order = 'YXZ';
  group.rotation.y = ((180 - rotDeg) * Math.PI) / 180;
  group.rotation.x = (-tiltDeg * Math.PI) / 180;
  group.add(mesh);
  group.add(edges);
  return group;
}
