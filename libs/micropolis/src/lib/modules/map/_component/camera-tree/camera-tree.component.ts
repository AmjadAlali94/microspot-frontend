import {
  Component,
  EventEmitter,
  Injector,
  Input,
  Output,
} from '@angular/core';
import { BaseComponent } from '../../../../base/base.component';
import {
  TreeCamRecord,
  TreeNode,
  TreeRowAction,
} from '../../core/models/map-tree.model';

// Dumb tree renderer: a FLAT list of visible rows (folders + camera leaves)
// prepared by DrawerTreeService. The ROW performs its map action (draw area /
// fly building / select road — the v244 contract); the CHEVRON alone folds.
@Component({
  selector: 'app-camera-tree',
  templateUrl: './camera-tree.component.html',
  styleUrls: ['./camera-tree.component.scss'],
  standalone: false,
})
export class CameraTreeComponent extends BaseComponent {
  @Input() rows: TreeNode[] = [];
  @Output() toggleRow = new EventEmitter<{ key: string; depth: number }>();
  @Output() rowAction = new EventEmitter<TreeRowAction>();
  @Output() camPlay = new EventEmitter<TreeCamRecord>();

  constructor(injector: Injector) {
    super(injector);
  }

  pad(depth: number): string {
    return 12 + depth * 16 + 'px';
  }

  onRowClick(n: TreeNode): void {
    if (n.kind === 'cam') {
      if (n.cam) this.camPlay.emit(n.cam);
      return;
    }
    if (n.action) this.rowAction.emit(n.action);
    else this.toggleRow.emit({ key: n.key, depth: n.depth });
  }

  onChevron(ev: MouseEvent, n: TreeNode): void {
    ev.stopPropagation();
    this.toggleRow.emit({ key: n.key, depth: n.depth });
  }
}
