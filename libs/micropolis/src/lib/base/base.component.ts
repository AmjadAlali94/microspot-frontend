// libs/micropolis/src/lib/base/base.component.ts
import { ActivatedRoute, Router } from '@angular/router';
import { ChangeDetectorRef, Component, Injector, NgZone, OnDestroy, OnInit, Renderer2 } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { UIState } from './ui-state.model';
import { AbstractBaseComponent } from './abstract-base.component';
import { DatePipe } from '@angular/common';
import { Client } from '../config/client';
import { FormBuilder } from '@angular/forms';
import { TranslationKey } from '../modules/i18n/translation-keys';

@Component({ standalone: false, template: '' })
export class BaseComponent<U extends UIState = UIState>
  extends AbstractBaseComponent
  implements OnInit, OnDestroy {

  constructor(protected injector: Injector) {
    super();
    this.route = this.injector.get(ActivatedRoute);
    this.router = this.injector.get(Router);
    this.renderer2 = this.injector.get(Renderer2);
    this.cdRef = this.injector.get(ChangeDetectorRef);
    this.http = injector.get(HttpClient);
    this.math = Math;
    this.of = of;
    this.object = Object;
    this.state = new UIState();
    this.translateService = this.injector.get(TranslateService);
    this.datePipe = this.injector.get(DatePipe);
    this.ngZone = this.injector.get(NgZone);
    this.fb = this.injector.get(FormBuilder);
  }

  ngOnInit(): void {}

  /** Type-safe synchronous translation helper. */
  getWordTranslate(key: TranslationKey): string {
    return this.translateService.instant(key as string);
  }

  ngOnDestroy(): void {
    if (this.subscription) this.subscription.unsubscribe();
  }

  getStringDateWithFormat(date: Date, format: string) {
    return this.datePipe.transform(date, format) ?? '';
  }

  protected readonly Client = Client;
}
