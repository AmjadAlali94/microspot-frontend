import {
  Component,
  EventEmitter,
  Injector,
  Input,
  Output,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import { SearchRow, SearchSection } from '../../core/models/map-tree.model';

// Dumb source-grouped search results (legacy _ctRenderSearch): Areas /
// Buildings / Cameras / Roads / Map results, each row carrying its action.
@Component({
  selector: 'app-drawer-search-results',
  templateUrl: './drawer-search-results.component.html',
  styleUrls: ['./drawer-search-results.component.scss'],
  standalone: false,
})
export class DrawerSearchResultsComponent extends BaseComponent {
  @Input() sections: SearchSection[] = [];
  @Input() query = '';
  @Output() rowPick = new EventEmitter<SearchRow>();

  constructor(injector: Injector) {
    super(injector);
  }
}
