import {
  Component,
  EventEmitter,
  Injector,
  Input,
  Output,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import {
  GROUP_LEVELS,
  GROUP_LEVEL_META,
  GroupLevel,
} from '../../core/models/map-tree.model';

// Dumb group-by dropdown — the dashboard camera-table control, drawer edition
// (legacy _ctGroupMenuPaint, cam-group-menu classes verbatim).
@Component({
  selector: 'app-group-by-menu',
  templateUrl: './group-by-menu.component.html',
  styleUrls: ['./group-by-menu.component.scss'],
  standalone: false,
})
export class GroupByMenuComponent extends BaseComponent {
  @Input() sel: GroupLevel[] = [];
  @Input() open = false;
  @Output() levelToggle = new EventEmitter<GroupLevel>();

  readonly levels = GROUP_LEVELS;
  readonly meta = GROUP_LEVEL_META;

  constructor(injector: Injector) {
    super(injector);
  }

  isOn(l: GroupLevel): boolean {
    return this.sel.indexOf(l) >= 0;
  }

  /** Translated display label for a group-by level (GroupLevel → MAP.GROUP.*). */
  label(l: GroupLevel): string {
    return this.getWordTranslate('MAP.GROUP.' + l.toUpperCase());
  }
}
