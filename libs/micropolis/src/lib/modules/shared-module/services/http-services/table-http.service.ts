// libs/micropolis/src/lib/modules/shared-module/services/http-services/table-http.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BaseModel } from '../../models/base.model';
import { TableResponseModel } from '../../models/crud-table-model/table.model';
import { ConstantVars } from '../../../../config/constant-vars';

@Injectable({ providedIn: 'root' })
export class TableHTTPService<T> {
  private constants = new ConstantVars();
  private httpHeaders = new HttpHeaders();

  constructor(private http: HttpClient) {}

  create(url: string, formData: any): Observable<BaseModel | undefined> {
    return this.http.post<BaseModel>(`${url}/${this.constants.API_URL_PATH.CREATE}`, formData);
  }
  find(url: string, params: any): Observable<TableResponseModel<T>> {
    return this.http.get<TableResponseModel<T>>(url, { params });
  }
  findByPost(url: string, tableState: any): Observable<TableResponseModel<T>> {
    return this.http.post<TableResponseModel<T>>(url, tableState);
  }
  getItemById(url: string, id: number): Observable<T> {
    return this.http.get<T>(`${url}/${id}`);
  }
  update(url: string, formData: any, itemId: any): Observable<any> {
    return this.http.put(`${url}/${this.constants.API_URL_PATH.UPDATE}/${itemId}`, formData);
  }
  updateStatusForItems(url: string, body: any): Observable<any> {
    return this.http.put(`${url}/${this.constants.API_URL_PATH.UPDATESTATUS}`, body);
  }
  updateStatusForItem(url: string, body: any): Observable<any> {
    return this.http.post(`${url}/${this.constants.API_URL_PATH.CHANGESTATUS}`, body);
  }
  delete(url: string, id: any): Observable<any> {
    return this.http.delete(`${url}/${id}`);
  }
  deleteItems(url: string, ids: number[] = []): Observable<any> {
    return this.http.put(`${url}/${this.constants.API_URL_PATH.DELETEITEMS}`, { ids });
  }
  publish(url: string, id: any, publish: boolean): Observable<any> {
    return this.http.post(`${url}/${this.constants.API_URL_PATH.PUBLISH}/${id}`, { publish });
  }
  active(url: string, id: any): Observable<any> {
    return this.http.get(`${url}/${this.constants.API_URL_PATH.CHANGESTATUS}/${id}`);
  }
}
