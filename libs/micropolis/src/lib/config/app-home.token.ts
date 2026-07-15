// libs/micropolis/src/lib/config/app-home.token.ts
// Post-sign-in home URL. The frontend is split into two standalone apps over
// the one shared backend (Amjad 2026-07-13): the map product defaults here;
// the dashboard app overrides the token with Client.dashboard().
import { InjectionToken } from '@angular/core';
import { Client } from './client';

export const APP_HOME_URL = new InjectionToken<string>('APP_HOME_URL', {
  providedIn: 'root',
  factory: () => Client.map(),
});
