import { Component, Injector } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';
import { MatchProposalModel, MatchSide } from '../../core/models/identity.model';

@Component({
  selector: 'lib-ppl-merge-review',
  standalone: false,
  templateUrl: './merge-review.component.html',
  styleUrls: ['./merge-review.component.scss'],
})
export class MergeReviewComponent extends BaseTablePeopleComponent {
  readonly SHOW = 8;
  thumbFailed = new Set<string>();

  constructor(injector: Injector) {
    super(injector);
  }

  get svc() { return this.identitiesService; }
  get items(): MatchProposalModel[] { return this.svc.review.slice(0, this.SHOW); }

  pct(m: MatchProposalModel): number { return Math.round((m.confidence || 0) * 100); }
  side(m: MatchProposalModel, s: 'a' | 'b'): MatchSide { return m[s] || ({} as MatchSide); }

  resolve(m: MatchProposalModel, decision: 'merge' | 'reject') {
    this.svc.resolveMatch(m.match_id, decision).subscribe((j) => {
      if (!(j && j.ok)) alert(j ? 'Could not apply the decision.' : 'Engine unreachable.');
      this.svc.fetch();
    });
  }
}
