// libs/micropolis/src/lib/base/base-table.component.ts
import { Component, Injector, OnDestroy, OnInit } from '@angular/core';
import { BaseComponent } from './base.component';
import {
  GroupingState, IFilterView, IGroupingView, ISearchView, ISortView,
  PaginatorState, SortState,
} from '../modules/shared-module/models/crud-table-model';
import { FormControl, FormGroup } from '@angular/forms';
import { TableModel } from '../modules/shared-module/models/table.model';
import { FilterModel } from '../modules/shared-module/models/filter.model';
import { Subscription } from 'rxjs';
import { PopUpActionEnum } from '../modules/shared-module/enums/pop-up-action.enum';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { SplashScreenService } from '../_metronic/partials';
import { ConfigArrayModel } from '../modules/shared-module/models/config-array.model';
import { ConfigKey, ConfigService, ConfigType } from '../modules/shared-module/services/http-services/config.service';

@Component({ standalone: false, template: '' })
export class BaseTableComponent extends BaseComponent
  implements OnDestroy, OnInit, ISortView, IFilterView, IGroupingView, ISearchView {

  paginator: PaginatorState;
  sorting: SortState;
  grouping: GroupingState;
  isLoading: boolean;
  filterGroup: FormGroup;
  searchGroup: FormGroup;
  total = 0;
  eventAction: any;
  configTable: TableModel;
  fieldFilterForm: FilterModel[] = [];
  globalIndex = -1;
  zoom = 10;
  center: any = null;
  id: any;

  protected subscriptions: Subscription[] = [];
  configArray: ConfigArrayModel[] = [];
  public splashService: SplashScreenService;
  public configService: ConfigService;
  filterForTable: { [key: string]: any } = {};

  constructor(public injector: Injector) {
    super(injector);
    this.configService = injector.get(ConfigService);
    this.splashService = injector.get(SplashScreenService);
  }

  ngOnInit() {
    super.ngOnInit();
    this.getId();
    this.checkConfigArray();
    if (this.configTable?.haveSearchTerm) this.searchForm();
    if (this.fieldFilterForm.length !== 0) this.filterForm();
  }

  getId() {
    this.id = this.route.snapshot.paramMap.get('id');
  }

  btnActionClick(event: any) {
    this.eventAction = event;
    switch (event.action) {
      case PopUpActionEnum.EDIT:   this.edit();    break;
      case PopUpActionEnum.DELETE: this.delete();  break;
      case PopUpActionEnum.DETAILS:this.details(); break;
    }
  }
  edit() {} delete() {} details() {}

  searchForm(debounce = 150) {
    this.searchGroup = this.fb.group({ searchTerm: [''] });
    const sub = this.searchGroup.controls.searchTerm.valueChanges.pipe(
      debounceTime(debounce),
      distinctUntilChanged(),
    ).subscribe(val => this.search(val));
    this.subscriptions.push(sub);
  }

  filterForm() {
    this.filterGroup = this.fb.group(this.toFormGroup());
    Object.keys(this.filterGroup.controls).forEach((key) => {
      const control = this.filterGroup.controls[key] as FormControl;
      if (control instanceof FormControl) {
        this.subscriptions.push(control.valueChanges.subscribe(() => this.filter()));
      }
    });
  }

  filter() {
    const filter: { [key: string]: any } = {};
    Object.keys(this.filterGroup.controls).forEach((key) => {
      const value = this.filterGroup.get(key)?.value;
      if (value !== '-1') {
        const isExit = this.fieldFilterForm.some(f => f.formControlName === key);
        if (value && isExit) filter[key] = value;
      }
    });
    this.pushFilterToService(filter);
  }

  pushFilterToService(filter: any) {}

  toFormGroup() {
    const group: any = {};
    this.fieldFilterForm.forEach((field) => {
      group[field.formControlName] = new FormControl(field.value ? field.value : '');
    });
    return group;
  }

  search(searchTerm: string): void {}
  getStatus(i: any) { return i === this.globalIndex; }

  checkConfigArray() {
    if (this.configArray.length === 0) return;
    for (const cfg of this.configArray) {
      if (cfg.name === 'zoom')   this.zoom   = this.configService.getValueFromKey(cfg.configKey, cfg.configType);
      if (cfg.name === 'center') this.center = this.configService.getValueFromKey(cfg.configKey, cfg.configType);
    }
  }

  sort(column: string): void {}

  protected readonly ConfigKey = ConfigKey;
  protected readonly ConfigType = ConfigType;
}
