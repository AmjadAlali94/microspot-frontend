// libs/micropolis/src/lib/modules/shared-module/models/crud-table-model/grouping.model.ts
export class GroupingState {
  selectedRowIds: Set<number> = new Set();

  clearRows(ids: any[]): GroupingState {
    this.selectedRowIds = new Set();
    return this;
  }
}
