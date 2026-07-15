// libs/micropolis/src/lib/base/base-form.component.ts
import { BaseComponent } from './base.component';
import { Component, EventEmitter, Injector, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { FormGroup } from '@angular/forms';
import { Subscription } from 'rxjs';

@Component({ standalone: false, template: '' })
export class BaseFormComponent extends BaseComponent implements OnInit, OnDestroy {
  public modal: NgbActiveModal;
  @Output() submitClick = new EventEmitter<any>();
  @Output() cancelClick = new EventEmitter<any>();
  @Input() typeDeclare: 'MODAL' | 'DRAWER';
  @Input() id: number = 0;

  isLoading = false;
  formGroup: FormGroup;
  showPassword = false;
  public subscriptions: Subscription[] = [];
  formData: any;

  constructor(injector: Injector) {
    super(injector);
    this.modal = injector.get(NgbActiveModal);
  }

  ngOnInit() { this.loadForm(); }
  loadForm() {}

  ngOnDestroy(): void {
    this.subscriptions.forEach(s => s.unsubscribe());
  }

  isControlValid(name: string): boolean {
    const c = this.formGroup.controls[name];
    return c.valid && (c.dirty || c.touched);
  }
  isControlInvalid(name: string): boolean {
    const c = this.formGroup.controls[name];
    return c.invalid && (c.dirty || c.touched);
  }
  controlHasError(validation: string, name: string): boolean {
    const c = this.formGroup.controls[name];
    return c.hasError(validation) && (c.dirty || c.touched);
  }
  isControlTouched(name: string): boolean {
    const c = this.formGroup.controls[name];
    return c.dirty || c.touched;
  }
}
