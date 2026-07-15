// libs/micropolis/src/lib/modules/detection-log/core/config/detection-log.client.ts
import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const DETECTION_LOG_CLIENT = {
  detectionLog: () => formUrl(SLUGS.DETECTION_LOG),
};
