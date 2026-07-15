import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class AuthService {
  // The engine exposes no auth endpoints — resolve immediately so the
  // APP_INITIALIZER contract from the blueprint (§7.1) holds.
  getUserByToken(): Observable<boolean> { return of(true); }
}

export function appInitializer(authService: AuthService) {
  return () => new Promise<void>((resolve) => {
    authService.getUserByToken().subscribe(() => resolve());
  });
}
