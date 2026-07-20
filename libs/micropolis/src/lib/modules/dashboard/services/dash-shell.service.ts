// libs/micropolis/src/lib/modules/dashboard/services/dash-shell.service.ts
// Shared shell state: the categories sidebar collapse (legacy
// toggleDashSidebar + 'microspot_dash_sidebar_hidden', same key) — the
// category filter bars host the collapsed-mode expand strip, so the state
// lives here where both the shell and the panes can reach it.
import { Injectable, signal } from '@angular/core';
import { DashBackdropService } from './dash-backdrop.service';

const KEY = 'microspot_dash_sidebar_hidden';

/** A fullscreen work surface (e.g. the 3D building viewer) announcing itself
 *  in the FIXED topbar breadcrumb: «{category} › {label}» (Amjad 2026-07-18 —
 *  the dashboard header is one constant chrome, screens never bring their own).
 *  `close` is invoked by the breadcrumb's root crumb to leave the surface. */
export interface DashCrumb {
  label: string;
  close: () => void;
}

@Injectable({ providedIn: 'root' })
export class DashShellService {
  readonly sbHidden = signal(false);

  /** current drill-in crumb shown by the shell topbar (null = plain category). */
  readonly crumb = signal<DashCrumb | null>(null);

  constructor(private backdrop: DashBackdropService) {
    try {
      this.sbHidden.set(localStorage.getItem(KEY) === '1');
    } catch {
      /* storage unavailable — default expanded */
    }
  }

  toggle(): void {
    const v = !this.sbHidden();
    this.sbHidden.set(v);
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    // legacy: re-pad the map after the 220ms panel transition settles
    this.backdrop.updatePadding(true);
  }
}
