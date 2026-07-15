// libs/micropolis/src/lib/modules/shared-module/models/crud-table-model/index.ts
import { FormGroup } from '@angular/forms';
import { SortState } from './sort.model';
import { GroupingState } from './grouping.model';

export * from './table.model';
export * from './paginator.model';
export * from './sort.model';
export * from './grouping.model';
export * from './search.model';
// Re-exported here because TableService (§8.2) imports BaseModel from this barrel.
export * from '../base.model';

// View interfaces implemented by BaseTableComponent (§6.3).
export interface ISortView {
  sorting: SortState;
  sort(column: string): void;
}

export interface IFilterView {
  filterGroup: FormGroup;
  filterForm(): void;
  filter(): void;
}

export interface IGroupingView {
  grouping: GroupingState;
}

export interface ISearchView {
  searchGroup: FormGroup;
  searchForm(delay?: number): void;
  search(term: string): void;
}
