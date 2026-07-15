// libs/micropolis/src/lib/modules/shared-module/services/http-services/api-service.service.ts
import { HttpClient } from '@angular/common/http';
import { InjectionToken, Injector } from '@angular/core';
import { IApiServiceConfig } from '../../models/interfaces/i-api-service-config.interface';

export const API_SERVICE_CONFIG = new InjectionToken<IApiServiceConfig>('api.service.config');

export abstract class ApiService {
  protected http: HttpClient;
  protected constructor(injector: Injector, protected config: IApiServiceConfig) {
    this.http = injector.get(HttpClient);
  }
}
