// libs/micropolis/src/lib/config/constant-vars.ts
import { Injectable } from '@angular/core';

/** Endpoint suffix strings for the backend contract (§8.1). */
@Injectable()
export class ConstantVars {
  API_URL_PATH = {
    CREATE: 'create',
    UPDATE: 'update',
    CHANGESTATUS: 'change-status',
    DELETEITEMS: 'delete-items',
    PUBLISH: 'publish',
    UPDATESTATUS: 'update-status',
  };
}
