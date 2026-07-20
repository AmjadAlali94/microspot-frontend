// TEMPORARY theme tuner (Amjad 2026-07-16): a header-opened panel that
// live-adjusts the dashboard's tunable surfaces (opacity ratios + blurs +
// popover radius) through the --tune-* CSS variables the stylesheets read.
// Values persist in localStorage so a reload keeps the experiment; the
// "Copy values" button copies the current numbers for baking into the tokens.
// DELETE the whole component once Amjad settles on final values — labels are
// hardcoded (dev-only tool, outside the i18n system).
import {
  Component,
  EventEmitter,
  Injector,
  Output,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';

interface TuneRow {
  key: string;
  label: string;
  cssVar: string;
  unit: '%' | 'px' | '' | 'deg';
  min: number;
  max: number;
  def: number;
  val: number;
}

const TUNE_KEY = 'ms_theme_tune';

interface ColorRow {
  key: string;
  label: string;
  cssVar: string;
  /** the token's own alpha (glass) — the hex is recomposed over it */
  alpha?: number;
  def: string;
  val: string;
}

const COLOR_ROWS: Omit<ColorRow, 'val'>[] = [
  {
    key: 'cPrimary',
    label: 'Primary color (buttons/selection)',
    cssVar: '--ms-primary',
    def: '#2a6afe',
  },
  {
    key: 'cGlass',
    label: 'Chrome glass color',
    cssVar: '--ms-glass',
    alpha: 0.88,
    def: '#0d0e12',
  },
  {
    key: 'cHead',
    label: 'Table header and filter color',
    cssVar: '--ms-surface-table-head',
    def: '#0e1216',
  },
  {
    key: 'cField',
    label: 'Input field color',
    cssVar: '--ms-surface-input',
    def: '#101419',
  },
  {
    key: 'cSolid',
    label: 'Menu and card color',
    cssVar: '--ms-solid',
    def: '#15191e',
  },
  { key: 'cHover', label: 'Hover color', cssVar: '--ms-hover', def: '#1d2329' },
];

/** #rrggbb → rgba(r,g,b,a) — keeps a token's own alpha under a new hue. */
function hexRgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return (
    'rgba(' +
    ((n >> 16) & 255) +
    ',' +
    ((n >> 8) & 255) +
    ',' +
    (n & 255) +
    ',' +
    a +
    ')'
  );
}

function colorCss(r: { alpha?: number }, hex: string): string {
  return r.alpha != null ? hexRgba(hex, r.alpha) : hex;
}

const TUNE_ROWS: Omit<TuneRow, 'val'>[] = [
  {
    key: 'chrome',
    label: 'Chrome opacity (header/card/sidebar)',
    cssVar: '--tune-chrome',
    unit: '%',
    min: 0,
    max: 100,
    def: 90,
  },
  {
    key: 'chromeBlur',
    label: 'Chrome blur',
    cssVar: '--tune-chrome-blur',
    unit: 'px',
    min: 0,
    max: 40,
    def: 20,
  },
  // ── Glass style (Amjad's request 2026-07-17: saturation/sheen/edges like Control Center) ──
  {
    key: 'chromeSat',
    label: 'Glass saturation (color vibrancy)',
    cssVar: '--tune-chrome-sat',
    unit: '%',
    min: 100,
    max: 250,
    def: 100,
  },
  {
    key: 'lightAngle',
    label: 'Light angle',
    cssVar: '--tune-light-angle',
    unit: 'deg',
    min: -180,
    max: 180,
    def: -45,
  },
  {
    key: 'sheen',
    label: 'Light strength (sheen)',
    cssVar: '--tune-sheen',
    unit: '%',
    min: 0,
    max: 100,
    def: 0,
  },
  {
    key: 'edgeHi',
    label: 'Top edge highlight',
    cssVar: '--tune-edge-hi',
    unit: '%',
    min: 0,
    max: 80,
    def: 0,
  },
  {
    key: 'edgeLo',
    label: 'Bottom edge shading',
    cssVar: '--tune-edge-lo',
    unit: '%',
    min: 0,
    max: 60,
    def: 0,
  },
  {
    key: 'refract',
    label: 'Refraction',
    cssVar: '--tune-edge-refract',
    unit: '',
    min: 0,
    max: 100,
    def: 0,
  },
  {
    key: 'glassDepth',
    label: 'Glass depth',
    cssVar: '--tune-glass-depth',
    unit: 'px',
    min: 4,
    max: 100,
    def: 16,
  },
  {
    key: 'dispersion',
    label: 'Chromatic dispersion',
    cssVar: '--tune-glass-dispersion',
    unit: '%',
    min: 0,
    max: 100,
    def: 0,
  },
  {
    key: 'splay',
    label: 'Splay',
    cssVar: '--tune-glass-splay',
    unit: '%',
    min: 0,
    max: 100,
    def: 0,
  },
  {
    key: 'head',
    label: 'Header row opacity',
    cssVar: '--tune-head',
    unit: '%',
    min: 0,
    max: 100,
    def: 40,
  },
  {
    key: 'cf',
    label: 'Filter row opacity',
    cssVar: '--tune-cf',
    unit: '%',
    min: 0,
    max: 100,
    def: 40,
  },
  {
    key: 'field',
    label: 'Filter field opacity',
    cssVar: '--tune-field',
    unit: '%',
    min: 0,
    max: 100,
    def: 39,
  },
  {
    key: 'pop',
    label: 'Dropdown opacity',
    cssVar: '--tune-pop',
    unit: '%',
    min: 0,
    max: 100,
    def: 50,
  },
  {
    key: 'popBlur',
    label: 'Dropdown blur',
    cssVar: '--tune-pop-blur',
    unit: 'px',
    min: 0,
    max: 40,
    def: 10,
  },
  {
    key: 'popRadius',
    label: 'Dropdown corner radius',
    cssVar: '--tune-pop-radius',
    unit: 'px',
    min: 0,
    max: 20,
    def: 13,
  },
  {
    key: 'btn2',
    label: 'Secondary button opacity',
    cssVar: '--tune-btn2',
    unit: '%',
    min: 0,
    max: 100,
    def: 64,
  },
  {
    key: 'pgfoot',
    label: 'Pagination footer opacity',
    cssVar: '--tune-pgfoot',
    unit: '%',
    min: 0,
    max: 100,
    def: 40,
  },
];

@Component({
  selector: 'lib-dash-theme-tuner',
  standalone: false,
  templateUrl: './dash-theme-tuner.component.html',
  styleUrls: ['./dash-theme-tuner.component.scss'],
  encapsulation: ViewEncapsulation.Emulated,
})
export class DashThemeTunerComponent extends BaseComponent {
  @Output() closed = new EventEmitter<void>();

  rows: TuneRow[] = TUNE_ROWS.map((r) => ({ ...r, val: r.def }));
  colorRows: ColorRow[] = COLOR_ROWS.map((r) => ({ ...r, val: r.def }));
  copied = false;

  constructor(injector: Injector) {
    super(injector);
    try {
      const j = JSON.parse(localStorage.getItem(TUNE_KEY) || '{}') as Record<
        string,
        number | string
      >;
      for (const r of this.rows)
        if (typeof j[r.key] === 'number') r.val = j[r.key] as number;
      for (const c of this.colorRows)
        if (typeof j[c.key] === 'string') c.val = j[c.key] as string;
    } catch {
      /* corrupt store — defaults stand */
    }
  }

  /** re-applies persisted tuning at app start (called by the shell). */
  static applySaved(): void {
    try {
      const j = JSON.parse(localStorage.getItem(TUNE_KEY) || '{}') as Record<
        string,
        number | string
      >;
      for (const r of TUNE_ROWS)
        if (typeof j[r.key] === 'number')
          document.documentElement.style.setProperty(
            r.cssVar,
            String(j[r.key]) + r.unit
          );
      if (typeof j['refract'] === 'number')
        DashThemeTunerComponent.applyRefract(
          j['refract'] as number,
          typeof j['dispersion'] === 'number' ? (j['dispersion'] as number) : 0
        );
      for (const c of COLOR_ROWS)
        if (typeof j[c.key] === 'string')
          document.documentElement.style.setProperty(
            c.cssVar,
            colorCss(c, j[c.key] as string)
          );
    } catch {
      /* storage unavailable */
    }
  }

  onVal(r: TuneRow, v: string): void {
    const n = Math.min(r.max, Math.max(r.min, Number(v)));
    if (isNaN(n)) return;
    r.val = n;
    document.documentElement.style.setProperty(r.cssVar, n + r.unit);
    if (r.key === 'refract' || r.key === 'dispersion')
      DashThemeTunerComponent.applyRefract(
        this.rowVal('refract'),
        this.rowVal('dispersion')
      );
    if (r.key === 'glassDepth' || r.key === 'splay') this.queueRebuild();
    this.persist();
  }

  private rowVal(key: string): number {
    return this.rows.find((r) => r.key === key)?.val ?? 0;
  }

  /** depth/splay live in the generated maps — ask the shell to rebuild
   *  them (debounced: generation costs ~100ms per surface). */
  private rebuildT: ReturnType<typeof setTimeout> | null = null;
  private queueRebuild(): void {
    if (this.rebuildT) clearTimeout(this.rebuildT);
    this.rebuildT = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('ms-liquid-rebuild'));
    }, 250);
  }

  /** liquid-glass refraction: the SVG displacement scale + the :root
   *  opt-in class (the css var alone can't drive a filter attribute). */
  static applyRefract(n: number, dispersion = 0): void {
    document.documentElement.classList.toggle('ms-refract', n > 0);
    const dd = (Math.min(Math.max(dispersion, 0), 100) / 100) * 0.35;
    const scales: [string, number][] = [
      ['r', n * (1 + dd)],
      ['g', n],
      ['b', n * (1 - dd)],
    ];
    let found = false;
    for (const sfx of ['tb', 'sb', 'card'])
      for (const [ch, sc] of scales) {
        const disp = document.getElementById(
          'ms-liquid-disp-' + sfx + '-' + ch
        );
        if (disp) {
          disp.setAttribute('scale', String(sc));
          found = true;
        }
      }
    if (found) {
      return;
    }
    // applySaved can run before the shell renders the filter defs
    if (n > 0)
      setTimeout(
        () => DashThemeTunerComponent.applyRefract(n, dispersion),
        800
      );
  }

  onColor(c: ColorRow, hex: string): void {
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
    c.val = hex;
    document.documentElement.style.setProperty(c.cssVar, colorCss(c, hex));
    this.persist();
  }

  reset(): void {
    for (const r of this.rows) {
      r.val = r.def;
      document.documentElement.style.removeProperty(r.cssVar);
    }
    DashThemeTunerComponent.applyRefract(0, 0);
    window.dispatchEvent(new CustomEvent('ms-liquid-rebuild'));
    for (const c of this.colorRows) {
      c.val = c.def;
      document.documentElement.style.removeProperty(c.cssVar);
    }
    try {
      localStorage.removeItem(TUNE_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  copySpec(): void {
    const lines = [
      ...this.rows.map((r) => r.label + ': ' + r.val + r.unit),
      ...this.colorRows.map((c) => c.label + ': ' + c.val),
    ];
    void navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      this.copied = true;
      this.cdRef.detectChanges();
      setTimeout(() => {
        this.copied = false;
        this.cdRef.detectChanges();
      }, 1500);
    });
  }

  private persist(): void {
    try {
      const j: Record<string, number | string> = {};
      for (const r of this.rows) j[r.key] = r.val;
      for (const c of this.colorRows) j[c.key] = c.val;
      localStorage.setItem(TUNE_KEY, JSON.stringify(j));
    } catch {
      /* storage unavailable */
    }
  }
}
