// libs/micropolis/src/lib/modules/map/core/badge-assets.ts
// Camera-badge visual constants + builder — ported verbatim from
// scripts/map-main.js (CAM_GLYPH_PATH 845, buildBadgeImage 860, loadHitIcon 892,
// BADGE_PX/BADGE_ALT/stem constants from setupStems2D 907). Colours: online
// #2563EB, offline #F5C518, selected #FFD60A.

export const CAM_GLYPH_PATH =
  'M4.30907 9.30843L5.26711 5.40065C5.27666 5.36152 5.29391 5.32464 5.31786 5.29213C5.34182 5.25961 5.37202 5.2321 5.40672 5.21116C5.44143 5.19022 5.47997 5.17628 5.52012 5.17011C5.56028 5.16395 5.60127 5.16569 5.64074 5.17525L13.226 7.0022C13.2655 7.01166 13.3027 7.02875 13.3356 7.05248C13.3684 7.07621 13.3962 7.10613 13.4173 7.14051C13.4384 7.17489 13.4525 7.21306 13.4587 7.25285C13.4649 7.29263 13.4632 7.33323 13.4535 7.37234L13.2787 8.08414L14.3637 8.34513L15.1181 7.9489C15.2005 7.903 15.2947 7.88226 15.3889 7.88927C15.4831 7.89628 15.5731 7.93074 15.6476 7.98831C15.7221 8.04588 15.7778 8.12399 15.8076 8.21281C15.8374 8.30163 15.84 8.3972 15.8151 8.48749L15.1086 11.3584C15.0886 11.4499 15.0417 11.5336 14.9739 11.5988C14.906 11.6639 14.8202 11.7078 14.7273 11.7248C14.6343 11.7418 14.5384 11.7312 14.4515 11.6943C14.3647 11.6574 14.2908 11.5958 14.2391 11.5174L13.7601 10.8222L12.6751 10.5612L12.5003 11.273C12.4907 11.3121 12.4735 11.349 12.4495 11.3815C12.4256 11.414 12.3954 11.4416 12.3607 11.4625C12.326 11.4834 12.2874 11.4974 12.2473 11.5035C12.2071 11.5097 12.1661 11.508 12.1267 11.4984L8.98669 10.7415L7.91848 10.4829L4.5366 9.6762C4.45735 9.65707 4.38896 9.60766 4.34633 9.53877C4.30371 9.46987 4.29031 9.38708 4.30907 9.30843ZM6.11258 6.447C6.1769 6.4639 6.24485 6.46145 6.30777 6.43997C6.3707 6.4185 6.42574 6.37895 6.4659 6.32639C6.50607 6.27382 6.52953 6.2106 6.53331 6.14477C6.53708 6.07895 6.521 6.01351 6.48711 5.95677C6.45322 5.90003 6.40305 5.85456 6.34299 5.82616C6.28294 5.79775 6.2157 5.7877 6.14986 5.79727C6.08401 5.80684 6.02253 5.8356 5.97324 5.8799C5.92395 5.9242 5.88908 5.98202 5.87307 6.04602C5.8519 6.13062 5.86515 6.22007 5.90996 6.29508C5.95476 6.37009 6.02753 6.42465 6.11258 6.447ZM4.16537 12.3146V14.3005C4.16537 14.3534 4.18656 14.4041 4.22429 14.4415C4.26202 14.4788 4.3132 14.4998 4.36655 14.4998C4.55755 14.5004 4.74591 14.4556 4.9159 14.3694C5.08589 14.2831 5.23259 14.1578 5.34375 14.0039H8.45738C8.53932 14.0039 8.61791 13.9717 8.67585 13.9143C8.73379 13.8569 8.76634 13.779 8.76634 13.6979V11.0191L7.69813 10.7605V12.6183H5.33178C5.2947 12.5643 5.25303 12.5135 5.20723 12.4665C5.09573 12.3556 4.9632 12.2678 4.81727 12.2079C4.67135 12.1481 4.51491 12.1174 4.35697 12.1177C4.3057 12.1201 4.25731 12.1418 4.22169 12.1784C4.18607 12.2151 4.16592 12.2638 4.16537 12.3146Z';

export const BADGE_COLOR_ONLINE = '#2563EB';
export const BADGE_COLOR_OFFLINE = '#F5C518';
export const BADGE_COLOR_SELECTED = '#FFD60A';

export const BADGE_PX = 15; // on-screen badge radius (fixed, zoom-independent)
export const BADGE_ALT = 15; // metres above ground for badge + top of stem
export const STEM_W_TOP = 1.0;
export const STEM_W_BOT = 0.2;
export const STEM_ALPHA_TOP = 0.5;
export const STEM_ALPHA_BOT = 0.04;
export const OCCLUDED_ALPHA = 0.2;

/** Pre-render the glassmorphic badge into an <img> for the canvas overlay. */
export function buildBadgeImage(color: string): Promise<HTMLImageElement | null> {
  const svg = `<svg width="160" height="160" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg">
    <circle cx="40" cy="43" r="32" fill="rgba(0,0,0,0.28)"/>
    <circle cx="40" cy="40" r="32" fill="${color}" opacity="0.22"/>
    <circle cx="40" cy="40" r="32" fill="white" fill-opacity="0.10"/>
    <circle cx="40" cy="40" r="32" fill="none" stroke="white" stroke-opacity="0.28" stroke-width="1.2"/>
    <svg x="26" y="26" width="28" height="28" viewBox="4 4 12 12">
      <path d="${CAM_GLYPH_PATH}" fill="white"/>
    </svg>
  </svg>`;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

/** Transparent 1×1 hit-test icon registered as the Mapbox symbol 'pin-hit'. */
export function loadHitIcon(map: {
  hasImage(n: string): boolean;
  addImage(n: string, i: HTMLImageElement): void;
}): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image(32, 32);
    img.onload = () => {
      if (!map.hasImage('pin-hit')) map.addImage('pin-hit', img);
      resolve();
    };
    img.onerror = () => resolve();
    img.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="rgba(0,0,0,0)"/></svg>'
      );
  });
}
