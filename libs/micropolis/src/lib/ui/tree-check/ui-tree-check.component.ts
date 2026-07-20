import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
} from '@angular/core';

/** Recursive tree node — folders have `children`, leaves carry `value`.
 *  Structurally identical to the canonical AreaTreeNode (geo.model.ts). */
export interface UiTreeNode {
  label: string;
  value?: string;
  children?: UiTreeNode[];
}

/**
 * Tree-check — shared multi-select dropdown over a RECURSIVE tree (Amjad
 * 2026-07-16: the areas hierarchy is up to three levels — sector → district
 * group → community — and the canonical tree ALWAYS comes from its source
 * (GeoIndexService.areaTree()); this component renders whatever structure it
 * is given, never reshapes it). Standard popover surface; folder checkboxes
 * are tri-state over their descendant leaves; type-to-filter keeps branches
 * with matches.
 */
@Component({
  selector: 'lib-ui-tree-check',
  standalone: false,
  templateUrl: './ui-tree-check.component.html',
  styleUrls: ['./ui-tree-check.component.scss'],
})
export class UiTreeCheckComponent {
  @Input() nodes: UiTreeNode[] = [];
  @Input() values: string[] = [];
  /** trigger label when nothing is selected */
  @Input() allLabel = '';
  /** sm = the compact table-filter sizing */
  @Input() size: 'md' | 'sm' = 'md';
  @Output() valuesChange = new EventEmitter<string[]>();

  open = false;
  query = '';
  private expanded = new Set<UiTreeNode>();

  constructor(
    private host: ElementRef<HTMLElement>,
    private cdRef: ChangeDetectorRef
  ) {}

  get triggerLabel(): string {
    return this.values.length ? this.values.length + ' ✓' : this.allLabel;
  }

  /** descendant leaf values of a node (a leaf returns itself). */
  leaves(n: UiTreeNode): string[] {
    if (!n.children?.length) return n.value != null ? [n.value] : [];
    const out: string[] = [];
    for (const c of n.children) out.push(...this.leaves(c));
    return out;
  }

  /** folder tri-state over its descendant leaves. */
  state(n: UiTreeNode): 'all' | 'some' | 'none' {
    const vals = this.leaves(n);
    let k = 0;
    for (const v of vals) if (this.values.includes(v)) k++;
    return k === 0 ? 'none' : k === vals.length ? 'all' : 'some';
  }

  isChecked(v: string | undefined): boolean {
    return v != null && this.values.includes(v);
  }

  /** query match: a node stays if its label or any descendant matches. */
  matches(n: UiTreeNode, q: string): boolean {
    if (n.label.toLowerCase().includes(q)) return true;
    return (n.children || []).some((c) => this.matches(c, q));
  }

  roots(): UiTreeNode[] {
    const q = this.query.trim().toLowerCase();
    return q ? this.nodes.filter((n) => this.matches(n, q)) : this.nodes;
  }

  /** children filtered by the query — node identity preserved. */
  kids(n: UiTreeNode): UiTreeNode[] {
    const q = this.query.trim().toLowerCase();
    const list = n.children || [];
    return q ? list.filter((c) => this.matches(c, q)) : list;
  }

  isExpanded(n: UiTreeNode): boolean {
    return this.query.trim() !== '' || this.expanded.has(n);
  }

  toggleExpand(n: UiTreeNode, ev: Event): void {
    ev.stopPropagation();
    if (this.expanded.has(n)) this.expanded.delete(n);
    else this.expanded.add(n);
  }

  toggleLeaf(v: string | undefined, ev: Event): void {
    ev.stopPropagation();
    if (v == null) return;
    const next = this.isChecked(v)
      ? this.values.filter((x) => x !== v)
      : [...this.values, v];
    this.valuesChange.emit(next);
  }

  toggleNode(n: UiTreeNode, ev: Event): void {
    ev.stopPropagation();
    const vals = this.leaves(n);
    const next =
      this.state(n) === 'all'
        ? this.values.filter((x) => !vals.includes(x))
        : [...new Set([...this.values, ...vals])];
    this.valuesChange.emit(next);
  }

  clear(ev: Event): void {
    ev.stopPropagation();
    if (this.values.length) this.valuesChange.emit([]);
  }

  toggle(ev: Event): void {
    ev.stopPropagation();
    this.open = !this.open;
    this.query = '';
  }

  @HostListener('document:click', ['$event'])
  onDocClick(ev: Event): void {
    if (!this.open) return;
    if (this.host.nativeElement.contains(ev.target as Node)) return;
    this.open = false;
    this.cdRef.detectChanges();
  }
}
