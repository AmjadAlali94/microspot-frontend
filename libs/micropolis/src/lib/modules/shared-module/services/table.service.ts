// libs/micropolis/src/lib/modules/shared-module/services/table.service.ts
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of, Subscription } from 'rxjs';
import { catchError, finalize, tap } from 'rxjs/operators';
import {
  BaseModel, GroupingState, ITableState, PaginatorState, SortState, TableResponseModel,
} from '../models/crud-table-model';
import { AuthModel } from '../models/auth.model';
import { TableHTTPService } from './http-services/table-http.service';
import { API_SERVICE_CONFIG, ApiService } from './http-services/api-service.service';
import { Inject, Injector } from '@angular/core';
import { IApiServiceConfig } from '../models/interfaces/i-api-service-config.interface';

// Deviation from §8.2 (documented in MIGRATION-STATUS.md): the blueprint's
// module-level DEFAULT_STATE object is shared and mutated in place by every
// TableService instance — a factory gives each service its own state.
const DEFAULT_STATE = (): ITableState => ({
  filter: {},
  paginator: new PaginatorState(),
  sorting: new SortState(),
  searchTerm: '',
  grouping: new GroupingState(),
});

export abstract class TableService<T> extends ApiService {
  private _items$        = new BehaviorSubject<T[]>([]);
  private _isLoading$    = new BehaviorSubject<boolean>(false);
  private _isFirstLoading$= new BehaviorSubject<boolean>(true);
  public  _tableState$   = new BehaviorSubject<ITableState>(DEFAULT_STATE());
  protected _errorMessage= new BehaviorSubject<string>('');
  private _subscriptions: Subscription[] = [];
  private authLocalStorageToken = `${this.config.appVersion}-${this.config.USERDATA_KEY}`;
  protected tableHttpService: TableHTTPService<T>;

  get items$()          { return this._items$.asObservable(); }
  get items()           { return this._items$.getValue(); }
  setItems(data: T[])   { this._items$.next(data); }
  get isLoading$()      { return this._isLoading$.asObservable(); }
  get isFirstLoading$() { return this._isFirstLoading$.asObservable(); }
  get errorMessage$()   { return this._errorMessage.asObservable(); }
  get paginator()       { return this._tableState$.value.paginator; }
  get filter()          { return this._tableState$.value.filter; }
  get sorting()         { return this._tableState$.value.sorting; }
  get searchTerm()      { return this._tableState$.value.searchTerm; }
  get grouping()        { return this._tableState$.value.grouping; }
  setFilter(f: any)     { this._tableState$.value.filter = f; }
  setSearchTerm(s: string) { this._tableState$.value.searchTerm = s; }

  API_URL = `${this.config.apiUrl}/endpoint`; // MUST be overridden per feature

  http: HttpClient;

  protected constructor(
    http: HttpClient,
    tableHttpService: TableHTTPService<T>,
    injector: Injector,
    @Inject(API_SERVICE_CONFIG) config: IApiServiceConfig,
  ) {
    super(injector, config);
    this.http = http;
    this.tableHttpService = tableHttpService;
    this.setDefaults();
  }

  create(formData: any): Observable<BaseModel | undefined> {
    this._isLoading$.next(true);
    this._errorMessage.next('');
    return this.tableHttpService.create(this.API_URL, formData).pipe(
      catchError((err) => { this._errorMessage.next(err); return of(undefined); }),
      finalize(() => this._isLoading$.next(false)),
    );
  }

  find(tableState: ITableState): Observable<TableResponseModel<T>> {
    this._errorMessage.next('');
    return this.tableHttpService.findByPost(this.API_URL, tableState).pipe(
      catchError(err => { this._errorMessage.next(err); return of({ items: [], total: 0 }); }),
    );
  }

  getItemById(id: number): Observable<undefined | T> {
    this._isLoading$.next(true);
    return this.tableHttpService.getItemById(this.API_URL, id).pipe(
      catchError((err) => { this._errorMessage.next(err); return of(undefined); }),
      finalize(() => this._isLoading$.next(false)),
    );
  }

  update(formData: FormData): Observable<any> {
    const itemId = formData.get('id');
    this._isLoading$.next(true);
    return this.tableHttpService.update(this.API_URL, formData, itemId).pipe(
      catchError((err) => { this._errorMessage.next(err); return of(undefined); }),
      finalize(() => this._isLoading$.next(false)),
    );
  }

  delete(id: any): Observable<any> {
    this._isLoading$.next(true);
    return this.tableHttpService.delete(this.API_URL, id).pipe(
      catchError((err) => { this._errorMessage.next(err); return of({}); }),
      finalize(() => this._isLoading$.next(false)),
    );
  }

  public fetch(append = false) {
    this._isLoading$.next(true);
    this._errorMessage.next('');
    const sub = this.find(this._tableState$.value).pipe(
      tap((res: TableResponseModel<T>) => {
        let total: number;
        if (res.items) {
          this._items$.next(append ? [...this._items$.value, ...res.items] : [...res.items]);
          total = res.total;
        } else {
          this._items$.next([]);
          total = 0;
        }
        this.patchStateWithoutFetch({
          paginator: this._tableState$.value.paginator.recalculatePaginator(total),
          filter: this._tableState$.value.filter,
          searchTerm: this._tableState$.value.searchTerm,
        });
      }),
      catchError(err => { this._errorMessage.next(err); return of({ items: [], total: 0 }); }),
      finalize(() => {
        this._isLoading$.next(false);
        const itemIds = this._items$.value.map((el: T) => (el as unknown as BaseModel).id);
        this.patchStateWithoutFetch({
          grouping: this._tableState$.value.grouping.clearRows(itemIds),
        });
      }),
    ).subscribe();
    this._subscriptions.push(sub);
  }

  public setDefaults() {
    this.patchStateWithoutFetch({ filter: {} });
    this.patchStateWithoutFetch({ sorting: new SortState() });
    this.patchStateWithoutFetch({ grouping: new GroupingState() });
    this.patchStateWithoutFetch({ searchTerm: '' });
    this.patchStateWithoutFetch({ paginator: new PaginatorState() });
    this._items$.next([]);
    this._isFirstLoading$.next(true);
    this._isLoading$.next(true);
    this._tableState$.next(DEFAULT_STATE());
    this._errorMessage.next('');
  }

  public patchState(patch: Partial<ITableState>, withFetch = true) {
    this.patchStateWithoutFetch(patch);
    if (withFetch) this.fetch();
  }

  public patchStateWithoutFetch(patch: Partial<ITableState>) {
    const newState = Object.assign(this._tableState$.value, patch);
    this._tableState$.next(newState);
  }

  getAuthToken(): AuthModel | undefined {
    try {
      const authData = JSON.parse(localStorage.getItem(this.authLocalStorageToken) as string);
      return authData ? authData.token : undefined;
    } catch { return undefined; }
  }
}
