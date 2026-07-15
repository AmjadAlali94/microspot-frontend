import * as SLUGS from '../../../../config/slugs';
import { formUrl } from '../../../../utils/helper';

export const RECORDINGS_CLIENT = {
  recordings: () => formUrl(SLUGS.RECORDINGS),
};
