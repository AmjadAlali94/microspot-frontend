// libs/micropolis/src/lib/modules/shared-module/models/crud-table-model/table.model.ts
import { PaginatorState } from './paginator.model';
import { SortState } from './sort.model';
import { GroupingState } from './grouping.model';

export interface ITableState {
  filter: any;
  paginator: PaginatorState;
  sorting: SortState;
  searchTerm: string;
  grouping: GroupingState;
}
export interface TableResponseModel<T> {
  items: T[];
  total: number;
}
