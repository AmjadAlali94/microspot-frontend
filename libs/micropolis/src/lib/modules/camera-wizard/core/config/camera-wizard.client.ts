import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const CAMERA_WIZARD_CLIENT = {
  cameraWizard: () => formUrl(SLUGS.CAMERA_WIZARD),
};
