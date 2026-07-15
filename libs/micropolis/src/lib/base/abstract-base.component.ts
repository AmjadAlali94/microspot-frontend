// libs/micropolis/src/lib/base/abstract-base.component.ts
import { ActivatedRoute, Router } from '@angular/router';
import { ChangeDetectorRef, Component, NgZone, Renderer2 } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { of as observableOf, Subscription } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { DatePipe } from '@angular/common';
import { FormBuilder } from '@angular/forms';
import { UIState } from './ui-state.model';

/**
 * Thin holder for common Angular tools (§6.1).
 * `BaseComponent` fills these fields in from `injector.get(...)`.
 */
@Component({ standalone: false, template: '' })
export class AbstractBaseComponent {
  route!: ActivatedRoute;
  router!: Router;
  renderer2!: Renderer2;
  cdRef!: ChangeDetectorRef;
  http!: HttpClient;
  math!: Math;
  of!: typeof observableOf;
  object!: ObjectConstructor;
  state!: UIState;
  translateService!: TranslateService;
  datePipe!: DatePipe;
  ngZone!: NgZone;
  fb!: FormBuilder;
  subscription?: Subscription;
}
