// libs/micropolis/src/lib/modules/map/store/map-drawer.store.ts
// Ephemeral UI state for the cameras drawer (signals, §12). Folds map-main.js
// _ct open/closed/noDefaults/bigFleet + search mode/query + group selection
// (localStorage key microspot_ct_group v2 shape — SAME key, prefs carry over).
import { Injectable, computed, signal } from '@angular/core';
import { GROUP_LEVELS, GroupLevel } from '../core/models/map-tree.model';

const GROUP_KEY = 'microspot_ct_group';

/** Drawer shell snapshot taken when building mode takes over (v1091). */
interface DrawerSavedState {
  open: boolean;
  searchMode: boolean;
  query: string;
}

@Injectable({ providedIn: 'root' })
export class MapDrawerStore {
  // drawer shell
  readonly open = signal(false);
  readonly searchMode = signal(false);
  readonly query = signal('');

  /** Building (stage) mode — the drawer wears the transparent `.stage-bld`
   *  skin and renders the building floors/cameras instead of the geo tree
   *  (legacy `_drBldEnter`/`_drBldExit`, map-main.js v1091). */
  readonly stageMode = signal(false);
  private stagePrev: DrawerSavedState | null = null;

  // tree fold state (folder keys)
  readonly openKeys = signal<Set<string>>(new Set());
  readonly closedKeys = signal<Set<string>>(new Set());
  readonly noDefaults = signal(false);

  // group-by selection (persisted)
  readonly groupSel = signal<GroupLevel[]>(this.readGroupSel());

  // map network toggle mirror
  readonly networkOn = signal(true);

  readonly hasQuery = computed(() => this.query().trim().length > 0);

  toggleOpen(): void {
    this.open.update((v) => !v);
    if (!this.open() && this.searchMode()) this.exitSearch();
  }

  /**
   * Enter drawer building mode: snapshot the exact shell state (open /
   * searchMode / query) and auto-open on the staged building — legacy
   * `_drBldEnter` saved `{ wasOpen }` before adding `.stage-bld` + `.open`.
   * Re-entry while already in stage mode keeps the FIRST snapshot (the
   * pre-stage state is what the exit must restore).
   */
  enterStageMode(): void {
    if (this.stageMode()) return;
    this.stagePrev = {
      open: this.open(),
      searchMode: this.searchMode(),
      query: this.query(),
    };
    this.stageMode.set(true);
    this.open.set(true);
  }

  /**
   * Exit building mode and restore the EXACT prior drawer state (v1091:
   * «open stays open, closed slides back out» — content untouched).
   */
  exitStageMode(): void {
    if (!this.stageMode()) return;
    const prev = this.stagePrev;
    this.stagePrev = null;
    this.stageMode.set(false);
    if (prev) {
      this.open.set(prev.open);
      this.searchMode.set(prev.searchMode);
      this.query.set(prev.query);
    }
  }

  enterSearch(): void {
    this.searchMode.set(true);
    this.open.set(true);
  }

  exitSearch(): void {
    this.searchMode.set(false);
    this.query.set('');
  }

  setQuery(q: string): void {
    this.query.set(q);
  }

  isFolderOpen(key: string, depth: number, bigFleet: boolean): boolean {
    if (this.query().trim()) return true;
    if (this.closedKeys().has(key)) return false;
    const openDepth = bigFleet ? 1 : 2;
    return (
      this.openKeys().has(key) || (!this.noDefaults() && depth < openDepth)
    );
  }

  toggleFolder(key: string, depth: number, bigFleet: boolean): void {
    const openC = new Set(this.openKeys());
    const closedC = new Set(this.closedKeys());
    if (this.isFolderOpen(key, depth, bigFleet)) {
      closedC.add(key);
      openC.delete(key);
    } else {
      openC.add(key);
      closedC.delete(key);
    }
    this.openKeys.set(openC);
    this.closedKeys.set(closedC);
  }

  collapseAll(): void {
    this.noDefaults.set(true);
    this.openKeys.set(new Set());
    this.closedKeys.set(new Set());
  }

  setGroupSel(sel: GroupLevel[]): void {
    const ordered = GROUP_LEVELS.filter((l) => sel.indexOf(l) >= 0);
    this.groupSel.set(ordered.length ? ordered : GROUP_LEVELS.slice());
    try {
      localStorage.setItem(
        GROUP_KEY,
        JSON.stringify({ v: 2, sel: this.groupSel() })
      );
    } catch {
      /* storage unavailable */
    }
  }

  private readGroupSel(): GroupLevel[] {
    try {
      const v = JSON.parse(localStorage.getItem(GROUP_KEY) || 'null');
      if (v && !Array.isArray(v) && Array.isArray(v.sel) && v.sel.length) {
        return GROUP_LEVELS.filter((l) => v.sel.indexOf(l) >= 0);
      }
      if (Array.isArray(v) && v.length) {
        const isOldDefault =
          v.slice().sort().join(',') === 'area,building,floor,type';
        if (!isOldDefault) return GROUP_LEVELS.filter((l) => v.indexOf(l) >= 0);
      }
    } catch {
      /* ignore */
    }
    return GROUP_LEVELS.slice();
  }
}
