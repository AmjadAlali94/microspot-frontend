// libs/micropolis/src/lib/config/client.ts
// Merged URL-builder registry (§9.4). Feature CLIENT objects are spread in
// as features are migrated.
import { DETECTION_LOG_CLIENT } from '../modules/detection-log/core/config/detection-log.client';
import { RECORDINGS_CLIENT } from '../modules/recordings/core/config/recordings.client';
import { PEOPLE_CLIENT } from '../modules/people/core/config/people.client';
import { ROBOTS_CLIENT } from '../modules/robots/core/config/robots.client';
import { CAMERA_WIZARD_CLIENT } from '../modules/camera-wizard/core/config/camera-wizard.client';
import { MAP_CLIENT } from '../modules/map/core/config/map.client';
import { AUTH_CLIENT } from '../modules/auth/core/config/auth.client';
import { DASHBOARD_CLIENT } from '../modules/dashboard/core/config/dashboard.client';

export const Client = {
  ...AUTH_CLIENT,
  ...DASHBOARD_CLIENT,
  ...DETECTION_LOG_CLIENT,
  ...RECORDINGS_CLIENT,
  ...PEOPLE_CLIENT,
  ...ROBOTS_CLIENT,
  ...CAMERA_WIZARD_CLIENT,
  ...MAP_CLIENT,
};
