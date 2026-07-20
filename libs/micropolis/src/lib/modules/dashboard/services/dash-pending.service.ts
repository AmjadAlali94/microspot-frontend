// libs/micropolis/src/lib/modules/dashboard/services/dash-pending.service.ts
// Staged-save model (Amjad 2026-07-16): table mutations no longer hit the
// database immediately — they queue here as pending changes. The topbar
// Save button shows the count; the review dialog lists them, lets Amjad
// pick all or some, and replays each `apply()` against the API with a
// progress bar. Tables overlay the staged state so edits are visible
// before they are saved.
import { Injectable, computed, signal } from '@angular/core';
import { DashRecord } from './dash-data.service';

export type PendingOp = 'edit' | 'add' | 'delete';

export interface PendingChange {
  /** '<scope>:<op>:<recId>' — one staged change per record + operation */
  key: string;
  /** table scope: buildings | roads | outdoor | fake-cameras */
  scope: string;
  op: PendingOp;
  recId: string;
  /** Tabler icon class for the review row */
  icon: string;
  title: string;
  detail: string;
  /** edit: the staged field patch (drives the table overlay) */
  patch?: Partial<DashRecord>;
  /** add: the full staged record (shown on page 1 until saved) */
  rec?: DashRecord;
  /** merge: record ids this ONE change also removes when applied (the
   *  merged-away roads) — overlaid as deleted, saved atomically with it */
  alsoDeletes?: string[];
  /** replays this change against the API (the ONLY database write path) */
  apply: () => Promise<boolean>;
}

@Injectable({ providedIn: 'root' })
export class DashPendingService {
  readonly changes = signal<PendingChange[]>([]);
  readonly count = computed(() => this.changes().length);

  /** Stage a change. A repeat edit of the same record replaces the staged
   *  one (the modal always carries the full field set); a delete supersedes
   *  a staged edit; deleting a staged-but-unsaved add just drops the add.
   *  Returns false when the change resolved locally (nothing to save). */
  stage(c: PendingChange): boolean {
    const list = this.changes().filter((x) => x.key !== c.key);
    if (c.op === 'delete') {
      const addIdx = list.findIndex(
        (x) => x.scope === c.scope && x.recId === c.recId && x.op === 'add'
      );
      if (addIdx >= 0) {
        list.splice(addIdx, 1);
        this.changes.set(list);
        return false;
      }
      this.changes.set([
        ...list.filter(
          (x) =>
            !(x.scope === c.scope && x.recId === c.recId && x.op === 'edit')
        ),
        c,
      ]);
      return true;
    }
    this.changes.set([...list, c]);
    return true;
  }

  unstage(key: string): void {
    this.changes.set(this.changes().filter((x) => x.key !== key));
  }

  /** staged edit patch for a record — pre-fills a re-opened modal. */
  editPatch(scope: string, recId: string): Partial<DashRecord> | undefined {
    return this.changes().find(
      (x) => x.scope === scope && x.recId === recId && x.op === 'edit'
    )?.patch;
  }

  // ── table overlays ─────────────────────────────────────────────────────────
  deletedIds(scope: string): Set<string> {
    const s = new Set<string>();
    for (const c of this.changes()) {
      if (c.scope === scope && c.op === 'delete') s.add(c.recId);
      if (c.scope === scope && c.alsoDeletes)
        for (const id of c.alsoDeletes) s.add(id);
    }
    return s;
  }

  edits(scope: string): Map<string, Partial<DashRecord>> {
    const m = new Map<string, Partial<DashRecord>>();
    for (const c of this.changes())
      if (c.scope === scope && c.op === 'edit' && c.patch)
        m.set(c.recId, c.patch);
    return m;
  }

  adds(scope: string): DashRecord[] {
    return this.changes()
      .filter((c) => c.scope === scope && c.op === 'add' && c.rec)
      .map((c) => c.rec as DashRecord);
  }
}
