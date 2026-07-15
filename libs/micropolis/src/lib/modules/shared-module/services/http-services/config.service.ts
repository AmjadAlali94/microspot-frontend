// libs/micropolis/src/lib/modules/shared-module/services/http-services/config.service.ts
import { Injectable } from '@angular/core';

// Empty enums are invalid TS — seeded with a NONE member until real keys exist.
export enum ConfigKey {
  NONE = 'NONE',
}

export enum ConfigType {
  NONE = 'NONE',
}

@Injectable({ providedIn: 'root' })
export class ConfigService {
  getValueFromKey(key: any, type: any): any {
    return null;
  }
}
