// libs/micropolis/src/lib/modules/map/core/fx-values.ts
// The dashboard viewer's saved EFFECTS settings, resolved for the building
// stage. VERBATIM port of legacy `FX_DEFAULTS` (scripts/dash-building3d.js
// 9810-9819) + `window._bldFxValues` (2574-2582). Contract (DECOMPOSITION-2
// §4.2): the storage key is `microspot_fx_settings_v699` VERBATIM and the
// defaults are the fallback — Amjad's tuned look carries over automatically.

/** localStorage key the dashboard FX sliders persist to — DO NOT change. */
export const FX_STORE_KEY = 'microspot_fx_settings_v699';

/** Verbatim legacy defaults (his screenshots' values ARE these defaults). */
export const FX_DEFAULTS = {
  hue: 46,
  sat: 100,
  body: 38,
  rim: 35,
  overhead: 60,
  edge: 0,
  fog: 3900,
  round: 74,
  bevel: 25,
  slabhue: 246,
  slabsat: 100,
  slabl: 69,
  slabglow: 50,
  slabedge: 0,
  slabbevel: 61,
  surrhue: 215,
  surrsat: 23,
  surr: 47,
  surrl: 17,
  surrh: 0,
  surredge: 0,
  surrround: 25,
  surrbevel: 20,
  groundhue: 218,
  groundsat: 24,
  groundl: 5,
  maphue: 0,
  mapsat: 39,
  mapl: 0,
} as const;

export type FxKey = keyof typeof FX_DEFAULTS;
export type FxValues = Record<FxKey, number>;

/**
 * Resolve the effective FX values: saved value per key when it is a NUMBER,
 * otherwise the default — exactly legacy `_bldFxValues` semantics (a corrupt
 * or partial saved blob degrades per-key, never wholesale).
 */
export function resolveFxValues(): FxValues {
  let saved: Record<string, unknown> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(FX_STORE_KEY) || 'null');
  } catch {
    saved = null;
  }
  const out = {} as FxValues;
  for (const k of Object.keys(FX_DEFAULTS) as FxKey[]) {
    const v = saved ? saved[k] : undefined;
    out[k] = typeof v === 'number' ? v : FX_DEFAULTS[k];
  }
  return out;
}
