// libs/micropolis/src/lib/utils/helper.ts
export function formUrl(...segments: (string | number)[]): string {
  return '/' + segments.filter(s => s !== null && s !== undefined && s !== '').join('/');
}
