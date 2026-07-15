import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Injector,
  Input,
  Output,
  ViewChild,
} from '@angular/core';
import { BaseTablePeopleComponent } from '../../core/base/base-table-people.component';

@Component({
  selector: 'lib-ppl-upload-modal',
  standalone: false,
  templateUrl: './upload-modal.component.html',
  styleUrls: ['./upload-modal.component.scss'],
})
export class UploadModalComponent
  extends BaseTablePeopleComponent
  implements AfterViewInit
{
  /** non-null = Add photos mode (name locked) */
  @Input() fixedName: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<string>(); // opens the person's detail
  name = '';
  files: FileList | null = null;
  busy = false;

  constructor(injector: Injector) {
    super(injector);
  }

  @ViewChild('nameField') nameField?: ElementRef<HTMLInputElement>;

  override ngOnInit(): void {
    super.ngOnInit();
    if (this.fixedName) this.name = this.fixedName;
  }

  ngAfterViewInit(): void {
    if (!this.fixedName) this.nameField?.nativeElement.focus(); // legacy: focus only in Add-person mode
  }

  get countLabel(): string {
    const n = this.files ? this.files.length : 0;
    if (!n) return this.getWordTranslate('PEOPLE.KNOWN.NO_PHOTOS_SELECTED');
    const key =
      n === 1
        ? 'PEOPLE.KNOWN.PHOTOS_SELECTED_ONE'
        : 'PEOPLE.KNOWN.PHOTOS_SELECTED_MANY';
    return this.getWordTranslate(key).split('{{n}}').join(String(n));
  }

  onPick(input: HTMLInputElement) {
    this.files = input.files;
  }
  onBackdrop(ev: MouseEvent) {
    if (ev.target === ev.currentTarget) this.closed.emit();
  }

  save() {
    if (this.busy) return;
    const name = this.name.trim();
    if (!name) {
      alert("Enter the person's name first.");
      return;
    }
    if (!this.files || !this.files.length) {
      alert('Choose at least one photo.');
      return;
    }
    this.busy = true;
    this.datasetService.upload(name, this.files).subscribe((j) => {
      this.busy = false;
      if (j && (j as any).legacy) {
        alert(
          'The running engine predates uploads — restart the Microspot engine, then try again.'
        );
      } else if (j && j.ok) {
        this.saved.emit(j.person || name);
      } else if (j) {
        alert('Upload failed: ' + (j.error || 'unknown error'));
      } else {
        alert('Upload failed — engine unreachable.');
      }
    });
  }
}
