// libs/micropolis/src/lib/modules/map/core/synthetic-plans.ts
// Synthetic floor plans for DUMMY towers (legacy map-main.js _dmSyntheticPlans
// + the _dmEnsurePlansWrap merge, 5899-5945). Runtime-only, NEVER stored:
// gives the home surfaces (panel / stage / «Look inside») floors + ring-placed
// cameras for a tower that has no drawn plan. Cameras carry a YouTube stream so
// the inline players stay ENGINE-BLIND (YouTube → iframe, no /start).
import {
  BuildingPlans,
  PlanElement,
} from '../../camera-wizard/core/models/camera.model';

/**
 * legacy _dmSyntheticPlans: one camera ring per floor from the tower's
 * per-floor camera counts. Deterministic layout (angle 137·k + 53·f, radius
 * 9 + (7k+f)%5) — verbatim so the same tower always looks identical.
 */
export function syntheticTowerPlans(
  counts: number[],
  stream: string
): BuildingPlans {
  const plans: BuildingPlans = {};
  for (let f = 0; f < counts.length; f++) {
    const els: PlanElement[] = [];
    for (let k = 0; k < counts[f]; k++) {
      const a = (k * 137 + f * 53) % 360;
      const r = 9 + ((k * 7 + f) % 5);
      els.push({
        type: 'camera',
        x: Math.round(Math.cos((a * Math.PI) / 180) * r * 10) / 10,
        y: Math.round(Math.sin((a * Math.PI) / 180) * r * 10) / 10,
        name: 'Cam ' + (f + 1) + '-' + (k + 1),
        rotation: (a + 180) % 360,
        fov: 84,
        range: 12,
        rtsp: stream,
      });
    }
    if (els.length) plans[String(f + 1)] = els;
  }
  return plans;
}

/**
 * legacy _dmEnsurePlansWrap merge (v1108): real plans always win. Pure demo
 * tower → synthetic only; a fleet tower with a real stub plan → every
 * synthetic floor plus the drawn elements overlaid on their floors.
 */
export function mergeHomePlans(
  real: BuildingPlans,
  syn: BuildingPlans | null
): BuildingPlans {
  if (!syn) return real;
  if (!Object.keys(real).length) return syn;
  const merged: BuildingPlans = {};
  for (const f in syn) merged[f] = syn[f];
  for (const f in real) merged[f] = (real[f] || []).concat(syn[f] || []);
  return merged;
}
