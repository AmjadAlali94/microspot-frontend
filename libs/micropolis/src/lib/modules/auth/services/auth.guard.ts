// libs/micropolis/src/lib/modules/auth/services/auth.guard.ts
// Session gate for every feature route (legacy parity: nothing shows before
// sign-in). Client-side cosmetic gate exactly like the legacy shell — the
// local engine has no auth endpoints.
import { Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivate,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { AUTH_CLIENT } from '../core/config/auth.client';

/** localStorage flag — set on successful sign-in, SHARED ACROSS TABS (the
 *  operator launches several tabs at once; one sign-in unlocks them all). */
export const AUTH_SESSION_KEY = 'ms_signed_in';

export function isSignedIn(): boolean {
  try {
    return localStorage.getItem(AUTH_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSignedIn(): void {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, '1');
  } catch {
    /* storage unavailable — the guard will simply gate again */
  }
}

export function clearSignedIn(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate {
  constructor(private router: Router) {}

  canActivate(
    _route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot
  ): boolean | UrlTree {
    if (isSignedIn()) return true;
    // Not signed in → boot screen, carrying the attempted URL so sign-in
    // returns the operator exactly where they were headed.
    return this.router.createUrlTree([AUTH_CLIENT.authBoot()], {
      queryParams: { returnUrl: state.url },
    });
  }
}
