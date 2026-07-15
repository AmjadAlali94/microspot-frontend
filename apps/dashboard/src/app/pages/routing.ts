import { Routes } from '@angular/router';
import * as SLUGS from '../../../../../libs/micropolis/src/lib/config/slugs';
import { AuthGuard } from '../../../../../libs/micropolis/src/lib/modules/auth/services/auth.guard';

// The dashboard app is a standalone system (Amjad 2026-07-13): it administers
// Microspot over the SAME backend/database as the map app, with NO navigation
// between the two. Home after sign-in = /dashboard (APP_HOME_URL).
const Routing: Routes = [
  // Home = the boot + sign-in experience (legacy shell parity).
  {
    path: '',
    pathMatch: 'full',
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/auth/auth.module'
      ).then((m) => m.AuthModule),
  },
  // Unified dashboard surface: its own left sidebar hosting Cameras /
  // Detection Log / Recordings / People as child routes.
  {
    path: SLUGS.DASHBOARD,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/dashboard/dashboard.module'
      ).then((m) => m.DashboardModule),
  },
  // The cameras table's «Add camera» flow lives in this system too.
  {
    path: SLUGS.CAMERA_WIZARD,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/camera-wizard/camera-wizard.module'
      ).then((m) => m.CameraWizardModule),
  },
  // Legacy muscle-memory paths — these features live under /dashboard;
  // redirects preserve old bookmarks.
  {
    path: SLUGS.DETECTION_LOG,
    redirectTo: `/${SLUGS.DASHBOARD}/${SLUGS.DETECTION_LOG}`,
    pathMatch: 'full',
  },
  {
    path: SLUGS.RECORDINGS,
    redirectTo: `/${SLUGS.DASHBOARD}/${SLUGS.RECORDINGS}`,
    pathMatch: 'full',
  },
  {
    path: SLUGS.PEOPLE,
    redirectTo: `/${SLUGS.DASHBOARD}/${SLUGS.PEOPLE}`,
    pathMatch: 'full',
  },
  { path: '**', redirectTo: 'error/404' },
];

export { Routing };
