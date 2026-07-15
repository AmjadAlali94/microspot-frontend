// libs/micropolis/src/lib/modules/map/store/building-stage.store.ts
// Signals store for the building stage (DECOMPOSITION-2 §2) — folds legacy
// `_bldpState {g, floor, sel}` (map-main.js) + the stage open/close phases.
// One `sync()` fan-out replaces legacy `_bldpSync`: every surface (right
// panel, drawer building mode, stage floor elements) reacts to `syncTick`
// after any floor/selection/model change — a single change moves them all
// in lockstep (v1091 "one shared state" rule).
import { Injectable, computed, signal } from '@angular/core';
import { BuildingModel } from '../core/models/building.model';

/**
 * closed  — map view, no stage.
 * opening — badge glide + model query in flight (panel stays INVISIBLE:
 *           v1110 `.open:not(.stage-on)` timing rule).
 * open    — stage landed (`.stage-on`): panel + drawer building mode show.
 */
export type BuildingStagePhase = 'closed' | 'opening' | 'open';

@Injectable({ providedIn: 'root' })
export class BuildingStageStore {
  readonly stage = signal<BuildingStagePhase>('closed');
  /** gId of the staged building (null when closed). */
  readonly gId = signal<string | null>(null);
  /** Active floor, 1-based (1 = Ground; legacy `_bldpState.floor`). */
  readonly floor = signal(1);
  /** Selected camera = plan-element index on the active floor (legacy sel). */
  readonly selIdx = signal<number | null>(null);
  /** Resolved footprint model (null until the loader lands). */
  readonly model = signal<BuildingModel | null>(null);

  /** legacy `_bldpSync` fan-out — bump to make every surface re-sync. */
  readonly syncTick = signal(0);

  readonly isOpen = computed(() => this.stage() !== 'closed');
  readonly stageOn = computed(() => this.stage() === 'open');

  sync(): void {
    this.syncTick.update((n) => n + 1);
  }

  /** Badge/building click — enter the opening phase for a building. */
  openFor(gId: string): void {
    this.gId.set(String(gId));
    this.floor.set(1);
    this.selIdx.set(null);
    this.model.set(null);
    this.stage.set('opening');
    this.sync();
  }

  /** Model loader landed (may be null — stage still opens, panel degrades). */
  setModel(model: BuildingModel | null): void {
    this.model.set(model);
    this.sync();
  }

  /** Stage dissolve finished — `.stage-on` (panel + drawer mode visible). */
  markOpen(): void {
    this.stage.set('open');
    this.sync();
  }

  /** Floor switch clears the camera selection (cameras are per-floor —
   *  legacy floor switch also closes the inline live card). */
  setFloor(floor: number): void {
    if (this.floor() === floor) return;
    this.floor.set(floor);
    this.selIdx.set(null);
    this.sync();
  }

  /** Select a camera plan-element (gold everywhere) or clear with null. */
  select(idx: number | null): void {
    this.selIdx.set(idx);
    this.sync();
  }

  /** Stage closed (after the 0.32s dissolve; dispose is the controller's
   *  deferred-450ms concern, not the store's). */
  reset(): void {
    this.stage.set('closed');
    this.gId.set(null);
    this.floor.set(1);
    this.selIdx.set(null);
    this.model.set(null);
    this.sync();
  }
}
