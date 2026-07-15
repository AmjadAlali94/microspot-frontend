import { Routes } from '@angular/router';
import * as SLUGS from '../../../../../libs/micropolis/src/lib/config/slugs';
import { AuthGuard } from '../../../../../libs/micropolis/src/lib/modules/auth/services/auth.guard';

const Routing: Routes = [
  // Home = the boot + sign-in experience (legacy shell parity): the FIRST
  // thing an operator sees is the ignition screen, then sign-in, then the map.
  {
    path: '',
    pathMatch: 'full',
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/auth/auth.module'
      ).then((m) => m.AuthModule),
  },
  // The admin dashboard is a SEPARATE app now (apps/dashboard — Amjad
  // 2026-07-13): no /dashboard route here and no navigation between the two
  // systems; they share only the backend/database.
  // The detection log stays a map-system surface (legacy parity: the map's
  // Detection Engine HUD card opens the detections view).
  {
    path: SLUGS.DETECTION_LOG,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/detection-log/detection-log.module'
      ).then((m) => m.DetectionLogModule),
  },
  {
    path: SLUGS.ROBOTS,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/robots/robots.module'
      ).then((m) => m.RobotsModule),
  },
  {
    path: SLUGS.CAMERA_WIZARD,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/camera-wizard/camera-wizard.module'
      ).then((m) => m.CameraWizardModule),
  },
  {
    path: SLUGS.MAP,
    canActivate: [AuthGuard],
    loadChildren: () =>
      import(
        '../../../../../libs/micropolis/src/lib/modules/map/map.module'
      ).then((m) => m.MapModule),
  },
  // ... one entry per feature (added in STEP B of each §16 run)
  { path: '**', redirectTo: 'error/404' },
];

export { Routing };
