// libs/micropolis/src/lib/config/engine-constants.ts
// Mirrors of engine-side vocabularies. Backend matching semantics depend on
// these exact strings (COLOR_TABLE in tools/rtsp-proxy/rtsp_proxy.py) — SQL
// LIKE matching is case-insensitive, dot rendering matches case-insensitively.
export const ENGINE_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['Black', '#111111'], ['White', '#D9D9D9'], ['Gray', '#808080'],
  ['Red', '#C81E1E'],   ['Green', '#28A03C'], ['Blue', '#2850C8'],
  ['Yellow', '#E6DC32'],['Orange', '#E68C28'],['Purple', '#823CAA'],
  ['Pink', '#E682B4'],  ['Brown', '#785032'], ['Beige', '#D2BE96'],
];

export function engineColorHex(name: string | null | undefined): string | null {
  if (!name) return null;
  const low = String(name).toLowerCase();
  const hit = ENGINE_COLORS.find((c) => c[0].toLowerCase() === low);
  return hit ? hit[1] : null;
}
