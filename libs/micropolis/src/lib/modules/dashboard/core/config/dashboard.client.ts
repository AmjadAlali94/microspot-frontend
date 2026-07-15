// libs/micropolis/src/lib/modules/dashboard/core/config/dashboard.client.ts
import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const DASHBOARD_CLIENT = {
  dashboard: () => formUrl(SLUGS.DASHBOARD),
  dashboardCameras: () => formUrl(SLUGS.DASHBOARD, SLUGS.CAMERAS),
  dashboardDetectionLog: () => formUrl(SLUGS.DASHBOARD, SLUGS.DETECTION_LOG),
  dashboardRecordings: () => formUrl(SLUGS.DASHBOARD, SLUGS.RECORDINGS),
  dashboardPeople: () => formUrl(SLUGS.DASHBOARD, SLUGS.PEOPLE),
};
