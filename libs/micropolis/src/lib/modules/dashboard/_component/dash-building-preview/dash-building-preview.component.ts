// Small 3D viewer inside the building record modal (Amjad 2026-07-16): shows
// the building's stored model — the yellow halo envelope (footprint +3 m per
// side) extruded to its heights — slowly orbiting. Download/re-upload of the
// model are declared-coming actions (disabled buttons, "coming soon") — the future
// flow replaces the map rendering with the uploaded model.
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import * as THREE from 'three';
import { BaseComponent } from '../../../../base/base.component';
import { BuildingModelDoc } from '../../core/dash-backdrop.controller';

@Component({
  selector: 'lib-dash-building-preview',
  standalone: false,
  templateUrl: './dash-building-preview.component.html',
  styleUrls: ['./dash-building-preview.component.scss'],
  encapsulation: ViewEncapsulation.Emulated,
})
export class DashBuildingPreviewComponent
  extends BaseComponent
  implements AfterViewInit, OnDestroy
{
  @ViewChild('stage') stageRef?: ElementRef<HTMLDivElement>;

  @Input() loading = false;
  /** no source publishes this building's height — rendering a 3 m slab and
   *  calling it the model is the lie Amjad caught (2026-07-17) */
  @Input() heightUnknown = false;
  /** the building's gId — names the downloaded model file */
  @Input() gid: string | null = null;
  /** "Refresh from Mapbox" — the host re-extracts the model from the tiles */
  @Output() refresh = new EventEmitter<void>();
  /** a VALIDATED user-designed model the host should persist (source=upload) */
  @Output() imported = new EventEmitter<BuildingModelDoc>();

  @ViewChild('fileInput') fileInputRef?: ElementRef<HTMLInputElement>;

  private modelDoc: BuildingModelDoc | null = null;
  @Input() set model(m: BuildingModelDoc | null) {
    this.modelDoc = m;
    if (!this.previewDoc) this.rebuild();
  }
  get model(): BuildingModelDoc | null {
    return this.modelDoc;
  }

  // ── import preview (Amjad 2026-07-17): a picked file is parsed + validated
  //    and rendered here for review; NOTHING is saved until Save is pressed ──
  /** the parsed upload being reviewed — overrides the stored model in the
   *  viewer while set. null = not importing. */
  previewDoc: BuildingModelDoc | null = null;
  /** blocking problems — Save is disabled while any exist */
  importErrors: string[] = [];
  /** non-blocking notes (auto-fixed things, sanity flags) */
  importWarnings: string[] = [];
  importFileName = '';
  importSaving = false;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private group: THREE.Group | null = null;
  private raf: number | null = null;

  constructor(injector: Injector) {
    super(injector);
  }

  ngAfterViewInit(): void {
    this.initStage();
    this.rebuild();
  }

  override ngOnDestroy(): void {
    if (this.raf != null) cancelAnimationFrame(this.raf);
    this.disposeGroup();
    try {
      this.renderer?.dispose();
    } catch {
      /* already gone */
    }
    this.renderer = null;
    super.ngOnDestroy();
  }

  private initStage(): void {
    const host = this.stageRef?.nativeElement;
    if (!host || this.renderer) return;
    const w = host.clientWidth || 320;
    const h = host.clientHeight || 180;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(60, 120, 80);
    scene.add(key);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 5000);

    const tick = () => {
      this.raf = requestAnimationFrame(tick);
      if (this.group) this.group.rotation.y += 0.006;
      if (this.renderer && this.scene && this.camera)
        this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  /** metres-per-degree local projection around the model centroid, then one
   *  extruded THREE shape per footprint part (heights from the part props). */
  private rebuild(): void {
    if (!this.scene) return;
    this.disposeGroup();
    // the import preview wins over the stored model while a file is under review
    const doc = this.previewDoc ?? this.modelDoc;
    if (!doc || !doc.geometry?.features?.length) return;

    let cx = 0;
    let cy = 0;
    let n = 0;
    const eachRing = (
      f: GeoJSON.Feature,
      cb: (outer: number[][], holes: number[][][]) => void
    ) => {
      const g = f.geometry;
      if (g.type === 'Polygon')
        cb(
          g.coordinates[0] as number[][],
          g.coordinates.slice(1) as number[][][]
        );
      else if (g.type === 'MultiPolygon')
        for (const p of g.coordinates)
          cb(p[0] as number[][], p.slice(1) as number[][][]);
    };
    for (const f of doc.geometry.features)
      eachRing(f, (outer) => {
        for (const c of outer) {
          cx += c[0];
          cy += c[1];
          n++;
        }
      });
    if (!n) return;
    cx /= n;
    cy /= n;
    const mLat = 111320;
    const mLng = 111320 * Math.cos((cy * Math.PI) / 180);
    const toLocal = (c: number[]): [number, number] => [
      (c[0] - cx) * mLng,
      (c[1] - cy) * mLat,
    ];

    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffe000,
      emissive: 0xffe000,
      emissiveIntensity: 0.22,
      roughness: 0.55,
      metalness: 0,
    });
    let radius = 1;
    let maxH = 1;
    for (const f of doc.geometry.features) {
      const p = (f.properties || {}) as {
        topHeight?: number;
        baseHeight?: number;
      };
      const top = p.topHeight ?? doc.topHeight ?? 0;
      const base = p.baseHeight ?? doc.baseHeight ?? 0;
      const depth = Math.max(top - base, 1.5);
      maxH = Math.max(maxH, base + depth);
      eachRing(f, (outer, holes) => {
        const shape = new THREE.Shape(
          outer.map((c) => {
            const [x, y] = toLocal(c);
            radius = Math.max(radius, Math.hypot(x, y));
            return new THREE.Vector2(x, y);
          })
        );
        for (const hole of holes)
          shape.holes.push(
            new THREE.Path(hole.map((c) => new THREE.Vector2(...toLocal(c))))
          );
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        // extrusion grows along +Z — stand it up (Z-up → Y-up)
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = base;
        group.add(mesh);
      });
    }
    this.scene.add(group);
    this.group = group;

    if (this.camera) {
      const d = Math.max(radius * 2.6, maxH * 2.2, 18);
      this.camera.position.set(d, d * 0.72, d);
      this.camera.lookAt(0, Math.min(maxH / 2, d * 0.2), 0);
    }
  }

  /** download the model document as a GeoJSON file (the upload/import side
   *  stays "coming soon" — Amjad 2026-07-16). */
  download(): void {
    const doc = this.modelDoc;
    if (!doc) return;
    const body = JSON.stringify(
      {
        gId: this.gid,
        topHeight: doc.topHeight,
        baseHeight: doc.baseHeight,
        geometry: doc.geometry,
      },
      null,
      2
    );
    const blob = new Blob([body], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'building-' + (this.gid || 'model') + '-3d.geojson';
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── import: pick → parse → validate → PREVIEW → Save/Discard ──────────────

  /** open the file picker (the real <input> is hidden). */
  pickFile(): void {
    this.fileInputRef?.nativeElement.click();
  }

  /** a file was chosen — read it, validate, and stage the preview. */
  onFile(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // let the same file be re-picked after a fix
    if (!file) return;
    this.importFileName = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      this.ngZone.run(() => this.stagePreview(String(reader.result || '')));
    };
    reader.onerror = () => {
      this.ngZone.run(() => this.failImport(['MODEL3D_IMP_READ']));
    };
    reader.readAsText(file);
  }

  /** validate the text and, if clean, render it in the viewer for review. */
  private stagePreview(text: string): void {
    const { doc, errors, warnings } = validateModelFile(text);
    this.importErrors = errors;
    this.importWarnings = warnings;
    this.previewDoc = errors.length ? null : doc;
    // show the picked model (or fall back to the stored one when invalid)
    this.rebuild();
    this.cdRef.detectChanges();
  }

  private failImport(errors: string[]): void {
    this.importErrors = errors;
    this.importWarnings = [];
    this.previewDoc = null;
    this.cdRef.detectChanges();
  }

  /**
   * Editing the height field (Amjad 2026-07-17): treat it as re-importing the
   * current model at a new overall height — rescale every part proportionally
   * so a stepped tower stays stepped, stage it as a preview, and let the same
   * Save bar persist it as an upload. Height 0 / no model → nothing to do.
   */
  previewAtHeight(newTop: number): void {
    if (!isFinite(newTop) || newTop <= 0) return;
    const base = this.modelDoc;
    if (!base || !base.geometry?.features?.length) return;
    const oldTop = base.topHeight || 0;
    const factor = oldTop > 0 ? newTop / oldTop : 0;
    const features = base.geometry.features.map((f) => {
      const p = (f.properties || {}) as {
        topHeight?: number;
        baseHeight?: number;
      };
      const pt = factor > 0 ? (p.topHeight ?? oldTop) * factor : newTop; // flat when no old height
      const pb = factor > 0 ? (p.baseHeight ?? 0) * factor : 0;
      return { ...f, properties: { ...p, topHeight: pt, baseHeight: pb } };
    });
    this.previewDoc = {
      geometry: { type: 'FeatureCollection', features },
      topHeight: newTop,
      baseHeight: (base.baseHeight || 0) * (factor > 0 ? factor : 0),
    };
    this.importErrors = [];
    this.importWarnings = newTop > 1200 ? ['MODEL3D_IMP_TALL'] : [];
    this.importFileName = '';
    this.rebuild();
    this.cdRef.detectChanges();
  }

  /** commit the reviewed model — the host persists it (source=upload). */
  saveImport(): void {
    if (!this.previewDoc || this.importErrors.length || this.importSaving)
      return;
    this.importSaving = true;
    this.imported.emit(this.previewDoc);
  }

  /** the host reports the save is done (or failed) — leave review mode. */
  importDone(ok: boolean): void {
    this.importSaving = false;
    if (ok) this.discardImport();
    else this.importErrors = ['MODEL3D_IMP_SAVE_FAIL'];
    this.cdRef.detectChanges();
  }

  /** drop the preview and return to the stored model. */
  discardImport(): void {
    this.previewDoc = null;
    this.importErrors = [];
    this.importWarnings = [];
    this.importFileName = '';
    this.importSaving = false;
    this.rebuild();
    this.cdRef.detectChanges();
  }

  private disposeGroup(): void {
    if (!this.group || !this.scene) return;
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.group = null;
  }
}

/**
 * Validate a downloaded-then-edited model file before it may be saved. Errors
 * BLOCK the save; warnings are shown but allow it (and describe auto-fixes).
 * Returned strings are vocab KEYS under DASHBOARD.* so the panel can translate.
 *
 * A valid file is the download shape: { topHeight, baseHeight, geometry } where
 * geometry is a GeoJSON FeatureCollection of Polygon/MultiPolygon parts with
 * real [lng, lat] rings. Heights may live on the doc and/or per part.
 */
export function validateModelFile(text: string): {
  doc: BuildingModelDoc | null;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = () => ({ doc: null, errors, warnings });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    errors.push('MODEL3D_IMP_JSON');
    return fail();
  }
  const o = raw as Record<string, unknown>;
  // accept either the download wrapper {geometry:FC} or a bare FeatureCollection
  const fc = (
    o && (o as { type?: string }).type === 'FeatureCollection'
      ? o
      : o?.['geometry']
  ) as GeoJSON.FeatureCollection | undefined;
  if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
    errors.push('MODEL3D_IMP_SHAPE');
    return fail();
  }
  if (!fc.features.length) {
    errors.push('MODEL3D_IMP_EMPTY');
    return fail();
  }

  const docTop = num(o?.['topHeight']);
  const docBase = num(o?.['baseHeight']);
  let anyHeight = docTop != null;
  let maxTop = docTop ?? 0;

  const features: GeoJSON.Feature[] = [];
  let partIdx = 0;
  for (const f of fc.features) {
    partIdx++;
    const g = f?.geometry as GeoJSON.Geometry | undefined;
    if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) {
      errors.push('MODEL3D_IMP_GEOM'); // part N is not a polygon
      continue;
    }
    const polys =
      g.type === 'Polygon'
        ? [(g as GeoJSON.Polygon).coordinates]
        : (g as GeoJSON.MultiPolygon).coordinates;
    for (const poly of polys) {
      const ring = poly?.[0];
      if (!Array.isArray(ring) || ring.length < 3) {
        errors.push('MODEL3D_IMP_RING'); // a ring has fewer than 3 points
        continue;
      }
      for (const pt of ring) {
        if (
          !Array.isArray(pt) ||
          typeof pt[0] !== 'number' ||
          typeof pt[1] !== 'number' ||
          Math.abs(pt[0]) > 180 ||
          Math.abs(pt[1]) > 90
        ) {
          errors.push('MODEL3D_IMP_COORD'); // a point is not a valid lng/lat
          break;
        }
      }
    }
    const p = (f.properties || {}) as Record<string, unknown>;
    const pt = num(p['topHeight']);
    if (pt != null) {
      anyHeight = true;
      maxTop = Math.max(maxTop, pt);
    }
    features.push(f);
  }
  if (errors.length) return fail();

  if (!anyHeight) {
    errors.push('MODEL3D_IMP_NOHEIGHT'); // nothing carries a top height
    return fail();
  }
  const top = docTop ?? maxTop;
  const base = docBase ?? 0;
  if (top <= base) {
    errors.push('MODEL3D_IMP_FLAT'); // top ≤ base — nothing to extrude
    return fail();
  }
  if (top > 1200) warnings.push('MODEL3D_IMP_TALL'); // taller than Burj Khalifa

  return {
    doc: { geometry: fc, topHeight: top, baseHeight: base },
    errors,
    warnings,
  };
}

function num(v: unknown): number | null {
  return typeof v === 'number' && isFinite(v) ? v : null;
}
