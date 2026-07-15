import { AfterViewInit, Component, ElementRef, EventEmitter, Injector, Input, OnInit, Output, ViewChild } from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';

@Component({
  selector: 'lib-ppl-name-modal',
  standalone: false,
  templateUrl: './name-modal.component.html',
  styleUrls: ['./name-modal.component.scss'],
})
export class NameModalComponent extends BaseTablePeopleComponent implements OnInit, AfterViewInit {
  @Input() gid!: string;
  @Output() closed = new EventEmitter<void>();
  @Output() assigned = new EventEmitter<void>();
  name = '';
  names: string[] = [];
  busy = false;
  thumbFailed = false;

  constructor(injector: Injector) {
    super(injector);
  }

  @ViewChild('nameInput') nameInput?: ElementRef<HTMLInputElement>;

  override ngOnInit(): void {
    super.ngOnInit();
    this.datasetService.names().subscribe((n) => { this.names = n; });
  }

  ngAfterViewInit(): void {
    this.nameInput?.nativeElement.focus();       // legacy focused on open
  }

  onBackdrop(ev: MouseEvent) { if (ev.target === ev.currentTarget) this.closed.emit(); }

  save() {
    if (this.busy) return;                        // Enter must not double-POST
    const name = this.name.trim();
    if (!name) return;
    this.busy = true;
    this.identitiesService.assignName(this.gid, name).subscribe((j) => {
      this.busy = false;
      if (j && j.global_id) {
        this.identitiesService.closeDetail();
        this.assigned.emit();
      } else {
        alert(j ? ('Could not assign the name: ' + (j.error || 'unknown')) : 'Engine unreachable.');
      }
      this.identitiesService.fetch();
    });
  }
}
