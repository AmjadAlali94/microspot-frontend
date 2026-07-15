// Floating glass global navigation — present on every screen except the
// boot/sign-in experience. Round menu button pinned bottom-start directly
// above the global language toggle; opens a compact glass panel listing
// every migrated screen plus sign out.
import {
  Component,
  HostListener,
  Injector,
  OnDestroy,
  ViewEncapsulation,
} from '@angular/core';
import { NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { BaseComponent } from '../../../../base/base.component';
import { Client } from '../../../../config/client';
import { clearSignedIn } from '../../../auth/services/auth.guard';

interface NavItem {
  icon: string;
  labelKey: string;
  url: string;
}

@Component({
  selector: 'lib-nav-menu',
  standalone: false,
  templateUrl: './nav-menu.component.html',
  styleUrls: ['./nav-menu.component.scss'],
  // panel + button are position:fixed overlays — styles are screen-global by
  // design and scoped under the .nav-root class (same pattern as detection-log)
  encapsulation: ViewEncapsulation.None,
})
export class NavMenuComponent extends BaseComponent implements OnDestroy {
  /** Hidden while the auth boot/sign-in screen owns the viewport. */
  hidden = true;
  /** Panel open/closed. */
  open = false;

  readonly items: NavItem[] = [
    // no Dashboard entry — the admin dashboard is a separate standalone app
    // (Amjad 2026-07-13); the two systems share only the backend/database
    { icon: 'ti-map-2', labelKey: 'NAV.HOME', url: Client.map() },
    { icon: 'ti-robot', labelKey: 'NAV.ROBOTS', url: Client.robots() },
    {
      icon: 'ti-camera-plus',
      labelKey: 'NAV.ADD_CAMERA',
      url: Client.cameraWizard(),
    },
  ];

  private currentUrl = '/';
  private navSub: Subscription;

  constructor(injector: Injector) {
    super(injector);
    this.applyUrl(this.router.url);
    this.navSub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) {
        this.applyUrl(e.urlAfterRedirects || e.url);
      }
    });
  }

  override ngOnDestroy(): void {
    this.navSub.unsubscribe();
    super.ngOnDestroy();
  }

  toggle(): void {
    this.open = !this.open;
  }

  isActive(item: NavItem): boolean {
    const path = this.currentUrl.split('?')[0];
    return path === item.url || path.startsWith(item.url + '/');
  }

  go(item: NavItem): void {
    this.open = false;
    this.router.navigateByUrl(item.url);
  }

  signOut(): void {
    this.open = false;
    // clears the shared localStorage flag — other tabs bounce to sign-in on
    // their next guarded navigation (accepted cross-tab behaviour)
    clearSignedIn();
    this.router.navigateByUrl('/');
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open = false;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(ev: MouseEvent): void {
    if (!this.open) return;
    const target = ev.target as HTMLElement | null;
    if (target && target.closest && target.closest('.nav-root')) return;
    this.open = false;
  }

  private applyUrl(url: string): void {
    this.currentUrl = url || '/';
    const path = this.currentUrl;
    // the boot/sign-in screen owns '/' (optionally with ?returnUrl=…) and /auth
    this.hidden =
      path === '/' || path.startsWith('/?') || path.startsWith('/auth');
    if (this.hidden) this.open = false;
  }
}
