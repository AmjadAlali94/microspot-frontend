// Pending-changes review dialog (Amjad 2026-07-16): the topbar Save button
// opens this list of staged table changes. Amjad picks all or some, Save
// replays them one by one against the API with a progress bar; failures
// stay listed, successes clear from the queue.
import {
  Component,
  EventEmitter,
  HostListener,
  Injector,
  Output,
  ViewEncapsulation,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { DashDataService } from '../../services/dash-data.service';
import {
  DashPendingService,
  PendingChange,
} from '../../services/dash-pending.service';

interface ReviewRow {
  chg: PendingChange;
  selected: boolean;
  state: '' | 'saving' | 'done' | 'failed';
}

@Component({
  selector: 'lib-dash-save-review',
  standalone: false,
  templateUrl: './dash-save-review.component.html',
  styleUrls: ['./dash-save-review.component.scss'],
  encapsulation: ViewEncapsulation.Emulated,
})
export class DashSaveReviewComponent extends BaseComponent {
  @Output() closed = new EventEmitter<void>();

  rows: ReviewRow[] = [];
  saving = false;
  done = 0;
  total = 0;

  pending: DashPendingService;
  private dash: DashDataService;

  constructor(injector: Injector) {
    super(injector);
    this.pending = injector.get(DashPendingService);
    this.dash = injector.get(DashDataService);
    this.rows = this.pending
      .changes()
      .map((chg) => ({ chg, selected: true, state: '' as const }));
  }

  get selCount(): number {
    return this.rows.filter((r) => r.selected && r.state !== 'done').length;
  }

  get allSelected(): boolean {
    const open = this.rows.filter((r) => r.state !== 'done');
    return open.length > 0 && open.every((r) => r.selected);
  }

  get pct(): number {
    return this.total ? Math.round((this.done / this.total) * 100) : 0;
  }

  get saveLabel(): string {
    return (
      this.translateService.instant('DASHBOARD.REVIEW_SAVE_N') as string
    ).replace('{{n}}', String(this.selCount));
  }

  toggleAll(ev: Event): void {
    const on = (ev.target as HTMLInputElement).checked;
    for (const r of this.rows) if (r.state !== 'done') r.selected = on;
  }

  toggleRow(r: ReviewRow, ev: Event): void {
    r.selected = (ev.target as HTMLInputElement).checked;
  }

  discard(r: ReviewRow, ev: Event): void {
    ev.stopPropagation();
    this.pending.unstage(r.chg.key);
    this.rows = this.rows.filter((x) => x !== r);
  }

  /** anchored card: any click outside the card (and outside its Save
   *  button anchor) closes it — the account-menu pattern. */
  @HostListener('document:click', ['$event'])
  onDocClick(ev: Event): void {
    if (this.saving) return;
    const t = ev.target as HTMLElement | null;
    if (t?.closest('lib-dash-save-review') || t?.closest('.dash-save')) return;
    this.closed.emit();
  }

  close(): void {
    if (this.saving) return;
    this.closed.emit();
  }

  async save(): Promise<void> {
    if (this.saving) return;
    const targets = this.rows.filter((r) => r.selected && r.state !== 'done');
    if (!targets.length) return;
    this.saving = true;
    this.done = 0;
    this.total = targets.length;
    for (const r of targets) {
      r.state = 'saving';
      this.cdRef.detectChanges();
      let ok = false;
      try {
        ok = await r.chg.apply();
      } catch {
        ok = false;
      }
      r.state = ok ? 'done' : 'failed';
      if (ok) this.pending.unstage(r.chg.key);
      this.done++;
      this.cdRef.detectChanges();
    }
    this.saving = false;
    // fresh counts + tick → the tables refetch their pages from the DB
    this.dash.refreshDbCounts();
    if (this.rows.every((r) => r.state === 'done'))
      setTimeout(() => this.closed.emit(), 700);
    this.cdRef.detectChanges();
  }
}
